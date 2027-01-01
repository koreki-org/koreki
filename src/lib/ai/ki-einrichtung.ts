import { hasTauriRuntime } from '@/lib/env-context';
import type { AppSettings } from '@/types';
import { normalizeOllamaUrl, pingOllama } from './ollama-logic';
import { performOCRRequest } from './ocr-orchestrator';
import { toErrorMessage } from '@/lib/error-message';

/**
 * Die KI beim ersten Start einrichten (Koreki Desktop, 01.01.2027).
 * 🧰
 *
 * Hier stehen die einzelnen Schritte; die Reihenfolge haelt `useEinrichtungStore`.
 * Was am Rechner selbst passiert (Grafikkarte, Installationsprogramm), macht Rust:
 * `src-tauri/src/ki_einrichtung.rs`.
 */
export const DIESER_RECHNER = 'http://127.0.0.1:11434';

/** Groesse des Installationsprogramms und was Ollama danach selbst belegt. */
export const OLLAMA_DOWNLOAD_BYTES = 2.1e9;
const OLLAMA_PLATZ_BYTES = 8e9;
/** So viel soll nach dem Einrichten mindestens frei bleiben. */
const RESERVE_BYTES = 2e9;

/**
 * Ab so viel Grafikspeicher laeuft Qwen 3.8 ganz auf der Karte. Gemessen am 01.01.2027:
 * 17,3 GiB bei 32k Kontext, 18,0 GiB bei 64k; dazu kommen Windows und die Bilder.
 * Karten mit 24 GB melden sich mit knapp darunter, deshalb nicht 24. 20 GB ist ungeprueft.
 */
const GRAFIK_GENUEGT_GIB = 22;

export interface RechnerBefund {
    plattform: string;
    /** 0: keine geeignete Karte. `null`: nicht feststellbar. */
    grafikGib: number | null;
    freiBytes: number | null;
    ollamaInstalliert: boolean;
}

export type GrafikUrteil = 'genuegt' | 'zu-klein' | 'unbekannt';

export function beurteileGrafik(befund: RechnerBefund): GrafikUrteil {
    if (befund.grafikGib === null) return 'unbekannt';
    return befund.grafikGib >= GRAFIK_GENUEGT_GIB ? 'genuegt' : 'zu-klein';
}

/** Wie viel Platz fehlt; 0, wenn es reicht oder sich nicht feststellen laesst. */
export function fehlenderPlatz(befund: RechnerBefund, modellBytes: number): number {
    if (befund.freiBytes === null) return 0;
    const gebraucht = modellBytes + RESERVE_BYTES + (befund.ollamaInstalliert ? 0 : OLLAMA_PLATZ_BYTES);
    return Math.max(0, gebraucht - befund.freiBytes);
}

async function rufe<T>(befehl: string, angaben?: Record<string, unknown>): Promise<T> {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(befehl, angaben);
}

export async function pruefeRechner(): Promise<RechnerBefund> {
    const unbekannt: RechnerBefund = { plattform: 'unbekannt', grafikGib: null, freiBytes: null, ollamaInstalliert: false };
    if (!hasTauriRuntime()) return unbekannt;
    try {
        const b = await rufe<{ plattform: string; grafik_gib: number | null; frei_bytes: number | null; ollama_installiert: boolean }>('rechner_befund_command');
        return { plattform: b.plattform, grafikGib: b.grafik_gib, freiBytes: b.frei_bytes, ollamaInstalliert: b.ollama_installiert };
    } catch {
        return unbekannt;
    }
}

/** Ein Fehler, den die Lehrkraft lesen soll — mit Ueberschrift. */
export class EinrichtungFehler extends Error {
    constructor(readonly titel: string, text: string) {
        super(text);
        this.name = 'EinrichtungFehler';
    }
}

/** Holt das Installationsprogramm. Endet auch beim Anhalten; das prueft der Aufrufer am Signal. */
export async function holeOllama(aufStand: (geladen: number, gesamt: number) => void, signal: AbortSignal): Promise<void> {
    const { listen } = await import('@tauri-apps/api/event');
    const abmelden = await listen<{ geladen: number; gesamt: number }>('ollama-holen', e => aufStand(e.payload.geladen, e.payload.gesamt));
    const halteAn = () => { void rufe('ollama_holen_anhalten_command'); };
    signal.addEventListener('abort', halteAn, { once: true });
    try {
        await rufe('ollama_holen_command');
    } catch (err) {
        const voll = /no space|speicherplatz|os error 112/i.test(toErrorMessage(err));
        throw new EinrichtungFehler('Ollama wurde nicht geladen', voll
            ? 'Auf der Festplatte ist nicht genug Platz frei.'
            // PROMPT-AUSNAHME: Fehlermeldung fuer die Lehrkraft, kein Text an das Modell.
            : 'Prüfe die Internetverbindung. Was schon geladen ist, bleibt erhalten.');
    } finally {
        signal.removeEventListener('abort', halteAn);
        abmelden();
    }
}

/** Oeffnet das Fenster von Ollama und wartet, bis es zu ist. */
export async function installiereOllama(): Promise<void> {
    try {
        await rufe('ollama_installieren_command');
    } catch (err) {
        if (toErrorMessage(err).includes('signatur')) {
            throw new EinrichtungFehler('Die Datei war beschädigt', 'Koreki hat sie gelöscht und nicht ausgeführt. Versuche es noch einmal.');
        }
        throw new EinrichtungFehler('Ollama wurde nicht installiert', 'Das Fenster von Ollama wurde geschlossen, oder dein Rechner erlaubt keine Installation. An Schulrechnern hilft die IT.');
    }
}

const warte = (ms: number): Promise<void> => new Promise(weiter => setTimeout(weiter, ms));

/** Startet Ollama, falls noetig, und wartet, bis es antwortet. */
export async function starteOllama(signal: AbortSignal, versuche = 30): Promise<void> {
    if ((await pingOllama(DIESER_RECHNER)).success) return;
    await rufe('ollama_starten_command').catch(() => undefined);
    for (let i = 0; i < versuche; i++) {
        signal.throwIfAborted();
        await warte(1000);
        if ((await pingOllama(DIESER_RECHNER)).success) return;
    }
    throw new EinrichtungFehler('Ollama antwortet nicht', 'Öffne Ollama über das Startmenü und versuche es noch einmal.');
}

export interface Testergebnis {
    /** Die Beispielzeile kam richtig an. */
    gelesen: boolean;
    /** Das Modell liegt ganz auf der Grafikkarte. `null`: nicht feststellbar. */
    passt: boolean | null;
}

/** Woerter der Beispielzeile, die nur sieht, wer sie wirklich gelesen hat. */
const BEISPIEL_WOERTER = ['solaranlage', 'lohnt', 'strom'];
export const istBeispielGelesen = (text: string): boolean => BEISPIEL_WOERTER.every(wort => text.toLowerCase().includes(wort));

/** Ein Aufruf ueber denselben Weg wie spaeter die Bilderkennung. */
export async function testeLesen(adresse: string, modell: string, signal: AbortSignal): Promise<Testergebnis> {
    const bytes = new Uint8Array(await (await fetch('/demo/beispielzeile.jpg')).arrayBuffer());
    const bild = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
    const einstellungen: AppSettings = { provider: 'ollama', ollamaUrl: adresse, ollamaModel: modell };
    let text: string;
    try {
        text = await performOCRRequest(bild, 'image/jpeg', false, 'PURE', einstellungen, true, 1, true, signal);
    } catch (err) {
        signal.throwIfAborted();
        const zuKlein = /memory|speicher/i.test(toErrorMessage(err));
        throw new EinrichtungFehler('Der Test hat nicht geklappt', zuKlein
            ? 'Für dieses Modell hat der Rechner zu wenig Speicher. Nimm einen Anbieter in der EU oder einen anderen Rechner.'
            : 'Die KI ist geladen, hat aber nicht geantwortet. Versuche es noch einmal.');
    }
    const passt = await rufe<boolean | null>('ollama_passt_command', { url: normalizeOllamaUrl(adresse), model: modell }).catch(() => null);
    return { gelesen: istBeispielGelesen(text), passt };
}

/** Geschaetzte Restzeit in Minuten; `null`, solange noch nichts Brauchbares gemessen ist. */
export function restMinuten(beginn: { zeit: number; geladen: number }, jetzt: { zeit: number; geladen: number }, gesamt: number): number | null {
    const sekunden = (jetzt.zeit - beginn.zeit) / 1000;
    const bytes = jetzt.geladen - beginn.geladen;
    if (sekunden < 5 || bytes <= 0) return null;
    return Math.max(1, Math.round((gesamt - jetzt.geladen) / (bytes / sekunden) / 60));
}
