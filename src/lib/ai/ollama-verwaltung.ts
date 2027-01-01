import { apiClient } from '@/lib/api-client';
import { hasTauriRuntime, isDesktopTarget, isLocalInstance } from '@/lib/env-context';
import { fetchOllamaModels, normalizeOllamaUrl, pingOllama } from './ollama-logic';
import { LADEN_ABGEBROCHEN, leseLadeZeile, zaehleDownload, zeilenAus, type LadeStand } from './ollama-laden';

/**
 * Ollama aus den Einstellungen heraus pruefen und Modelle laden.
 * 🔌
 *
 * In der Community-Version fragt der KOREKI-SERVER, nicht der Browser: Er schickt auch
 * die Korrekturen an Ollama. Bis zum 01.01.2027 pruefte der Browser — steht Ollama auf
 * einem eigenen KI-Rechner, lehnt es eine fremde Webseite ab (CORS), und eine Adresse
 * wie `host.docker.internal` kennt nur der Server. Die Einstellungen meldeten dann
 * „nicht erreichbar“, obwohl die Korrektur lief — und umgekehrt.
 */
export interface OllamaBefund {
    erreichbar: boolean;
    modelle: string[];
    version: string;
    selbstsigniert: boolean;
    /** Warum nicht — nur, wenn der Server es weiss. */
    grund?: string;
}

const ROUTE = '/api/admin/ollama';
const fragtServer = (): boolean => !hasTauriRuntime() && !isDesktopTarget() && isLocalInstance();

export async function pruefeOllama(adresse: string): Promise<OllamaBefund> {
    if (fragtServer()) {
        const antwort = await apiClient.post(ROUTE, { aktion: 'pruefen', url: normalizeOllamaUrl(adresse) });
        const befund: Partial<OllamaBefund> = antwort.ok ? await antwort.json() : {};
        return { erreichbar: false, modelle: [], version: '', selbstsigniert: false, ...befund };
    }
    const { success, isSelfSigned, version } = await pingOllama(adresse);
    const modelle = success ? (await fetchOllamaModels(adresse)).models : [];
    return { erreichbar: success, modelle, version, selbstsigniert: isSelfSigned };
}

interface LadeAuftrag {
    adresse: string;
    modell: string;
    /** Bekannte Groesse in Bytes, damit der Balken von Anfang an stimmt. */
    erwartet?: number;
    aufStand: (stand: LadeStand) => void;
    signal: AbortSignal;
}

/** Laedt ein Modell dorthin, wo Ollama laeuft. Endet erst, wenn es vollstaendig da ist. */
export async function ladeOllamaModell({ adresse, modell, erwartet, aufStand, signal }: LadeAuftrag): Promise<void> {
    const url = normalizeOllamaUrl(adresse);
    const zaehler = zaehleDownload(erwartet);
    const nimmZeile = (roh: string): void => {
        const zeile = leseLadeZeile(roh);
        if (zeile) aufStand(zaehler.nimm(zeile));
    };

    if (hasTauriRuntime()) {
        await ladeUeberDesktop(url, modell, nimmZeile, signal);
    } else {
        const antwort = await apiClient.post(ROUTE, { aktion: 'laden', url, modell }, { signal });
        if (!antwort.ok || !antwort.body) {
            const rumpf: { message?: string } = await antwort.json().catch(() => ({}));
            throw new Error(rumpf.message || LADEN_ABGEBROCHEN);
        }
        for await (const roh of zeilenAus(antwort.body)) nimmZeile(roh);
    }
    signal.throwIfAborted();
    if (!zaehler.istFertig()) throw new Error(LADEN_ABGEBROCHEN);
}

async function ladeUeberDesktop(url: string, model: string, nimmZeile: (roh: string) => void, signal: AbortSignal): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core');
    const { listen } = await import('@tauri-apps/api/event');
    let fehler: unknown;
    const halteAn = () => { void invoke('stop_ollama_pull_command'); };
    const abmelden = await listen<string>('ollama-pull', ereignis => {
        // Ein Fehler im Ereignis-Rueckruf ginge verloren — merken und danach werfen.
        try {
            nimmZeile(ereignis.payload);
        } catch (err) {
            fehler ??= err;
        }
    });
    signal.addEventListener('abort', halteAn, { once: true });
    try {
        await invoke('pull_ollama_command', { url, model });
    } catch (err) {
        fehler ??= new Error(LADEN_ABGEBROCHEN, { cause: err });
    } finally {
        signal.removeEventListener('abort', halteAn);
        abmelden();
    }
    if (fehler) throw fehler;
}
