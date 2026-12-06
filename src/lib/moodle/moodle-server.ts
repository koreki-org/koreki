import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { isKeycloakAuth } from '@/lib/env-context';
import { toErrorMessage } from '@/lib/error-message';
import { logger } from '@/lib/logger';
import { readJsonObject, withFileMutex, writeJsonAtomic } from '@/lib/services/json-vault';
import { pruefeMoodleAdresse } from './moodle-adresse';
import { KEIN_MOODLE, MoodleFehler, type MoodleFehlerArt } from './moodle-antwort';
import type { MoodleFunktion } from './moodle-schemas';

/**
 * Moodle-Zugang in Community — nur auf dem Server, nie im Browser.
 *
 * Jede Lehrkraft gibt ihren Moodle-Schlüssel einmal ein; der Server legt ihn je Anmeldung
 * verschlüsselt ab (AES-256-GCM) und spricht Moodle selbst an. Der Schlüssel geht nie zurück an
 * den Browser. Warum je Anmeldung: Ein Moodle-Schlüssel handelt als genau eine Moodle-Person —
 * sie sieht nur ihre Kurse, und das Moodle-Protokoll nennt sie beim Bewerten.
 *
 * Adresse: Im Mehrbenutzer-Betrieb legt die Schul-IT sie zentral fest (`MOODLE_URL`). Eine von
 * Lehrkräften frei gewählte Adresse würde den Server zu Anfragen an beliebige Rechner im
 * Schulnetz bewegen lassen. Im Einzelbetrieb gehört der Server der Person selbst, dort darf sie
 * die Adresse eintragen.
 *
 * Der Verschlüsselungsschlüssel kommt aus `KOREKI_MOODLE_SECRET`, sonst aus einer beim ersten
 * Speichern erzeugten Datei neben der Ablage. Lässt sich ein Eintrag nicht entschlüsseln (Geheimnis
 * geändert), gilt er als nicht gespeichert — die Lehrkraft verbindet sich neu.
 */

interface Eintrag {
    adresse?: string;
    iv: string;
    tag: string;
    daten: string;
}
type Ablage = Record<string, Eintrag>;

export interface ServerZugang {
    adresse: string | null;
    schluessel: string;
}

function ablageOrdner(): string {
    // Wie die übrigen Community-Ablagen: unter Windows (Entwicklung) APPDATA, sonst `data/` im
    // Arbeitsverzeichnis — im Container das Volume `/app/data`.
    const basis = process.env.APPDATA ? path.join(process.env.APPDATA, 'koreki') : path.join(process.cwd(), 'data');
    const ordner = path.join(basis, 'moodle');
    fs.mkdirSync(ordner, { recursive: true, mode: 0o700 });
    return ordner;
}

const ablageDatei = () => path.join(ablageOrdner(), 'zugaenge.json');

function verschluesselungsSchluessel(): Buffer {
    const geheimnis = process.env.KOREKI_MOODLE_SECRET;
    if (geheimnis) return crypto.createHash('sha256').update(geheimnis).digest();
    const datei = path.join(ablageOrdner(), 'zugaenge.key');
    try {
        fs.writeFileSync(datei, crypto.randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' });
    } catch (err) {
        if (!(err && typeof err === 'object' && 'code' in err && err.code === 'EEXIST')) throw err;
    }
    const schluessel = Buffer.from(fs.readFileSync(datei, 'utf-8').trim(), 'base64');
    if (schluessel.length !== 32) throw new Error('Die Schlüsseldatei der Moodle-Ablage ist beschädigt.');
    return schluessel;
}

/** Die Anmeldekennung steht nicht im Klartext in der Datei. */
const kennung = (sub: string) => crypto.createHash('sha256').update(sub).digest('hex');

function verschluessele(text: string): Pick<Eintrag, 'iv' | 'tag' | 'daten'> {
    const iv = crypto.randomBytes(12);
    const chiffre = crypto.createCipheriv('aes-256-gcm', verschluesselungsSchluessel(), iv);
    const daten = Buffer.concat([chiffre.update(text, 'utf-8'), chiffre.final()]);
    return { iv: iv.toString('base64'), tag: chiffre.getAuthTag().toString('base64'), daten: daten.toString('base64') };
}

function entschluessele(eintrag: Eintrag): string | null {
    try {
        const entzifferung = crypto.createDecipheriv('aes-256-gcm', verschluesselungsSchluessel(), Buffer.from(eintrag.iv, 'base64'));
        entzifferung.setAuthTag(Buffer.from(eintrag.tag, 'base64'));
        return Buffer.concat([entzifferung.update(Buffer.from(eintrag.daten, 'base64')), entzifferung.final()]).toString('utf-8');
    } catch (err) {
        logger.warn('[Moodle] Gespeicherter Zugang lässt sich nicht entschlüsseln', { grund: toErrorMessage(err) });
        return null;
    }
}

export function leseServerZugang(sub: string): ServerZugang | null {
    const eintrag = readJsonObject<Ablage>(ablageDatei())?.[kennung(sub)];
    if (!eintrag) return null;
    const schluessel = entschluessele(eintrag);
    return schluessel ? { adresse: eintrag.adresse ?? null, schluessel } : null;
}

export async function speichereServerZugang(sub: string, zugang: ServerZugang): Promise<void> {
    const datei = ablageDatei();
    await withFileMutex(datei, () => {
        const ablage = readJsonObject<Ablage>(datei, 'update') ?? {};
        ablage[kennung(sub)] = { ...(zugang.adresse ? { adresse: zugang.adresse } : {}), ...verschluessele(zugang.schluessel) };
        writeJsonAtomic(datei, ablage);
    });
}

export async function loescheServerZugang(sub: string): Promise<void> {
    const datei = ablageDatei();
    await withFileMutex(datei, () => {
        const ablage = readJsonObject<Ablage>(datei, 'update') ?? {};
        delete ablage[kennung(sub)];
        writeJsonAtomic(datei, ablage);
    });
}

/** Von der Schul-IT festgelegte Adresse (`MOODLE_URL`), sonst `null`. */
export function zentraleMoodleAdresse(): string | null {
    const roh = process.env.MOODLE_URL?.trim();
    if (!roh) return null;
    const geprueft = pruefeMoodleAdresse(roh);
    if (!geprueft.ok) {
        logger.error('[Moodle] MOODLE_URL ist ungültig', { grund: geprueft.grund });
        return null;
    }
    return geprueft.basis;
}

/** Darf die Lehrkraft die Adresse selbst eintragen? Nur, wenn ihr der Server allein gehört. */
export function eigeneAdresseErlaubt(): boolean {
    return !isKeycloakAuth();
}

/** Die Adresse, an die dieser Server für diese Lehrkraft geht — oder ein `MoodleFehler`. */
export function wirksameAdresse(eigene: string | null | undefined): string {
    const zentral = zentraleMoodleAdresse();
    if (zentral) return zentral;
    if (!eigeneAdresseErlaubt()) {
        throw new MoodleFehler('Die Moodle-Adresse legt die Schul-IT fest (MOODLE_URL in der .env des Koreki-Servers). Sie ist noch nicht eingetragen.', 'adresse');
    }
    if (!eigene) throw new MoodleFehler('Bitte gib die Adresse deines Moodle ein.', 'adresse');
    return eigene;
}

/**
 * Ein Aufruf an Moodle. Nur POST an `<Basis>/webservice/rest/server.php`, Zertifikate werden
 * geprüft (Node-Standard; eine Schul-Zertifizierungsstelle trägt die Schul-IT über
 * `NODE_EXTRA_CA_CERTS` ein), Weiterleitungen werden nicht verfolgt.
 */
export async function sendeAnMoodle(basis: string, schluessel: string, funktion: MoodleFunktion, parameter: Record<string, string | number> = {}): Promise<string> {
    const adresse = pruefeMoodleAdresse(basis);
    if (!adresse.ok) throw new MoodleFehler(adresse.grund, 'adresse');
    const rumpf = new URLSearchParams(Object.entries(parameter).map(([k, v]) => [k, String(v)]));
    rumpf.set('wstoken', schluessel);
    rumpf.set('wsfunction', funktion);
    rumpf.set('moodlewsrestformat', 'json');

    let antwort: Response;
    try {
        antwort = await fetch(adresse.endpunkt, { method: 'POST', body: rumpf, redirect: 'manual', signal: AbortSignal.timeout(120_000) });
    } catch (err) {
        const ursache = err instanceof Error && err.cause ? toErrorMessage(err.cause) : toErrorMessage(err);
        logger.warn('[Moodle] nicht erreichbar', { origin: adresse.origin, ursache });
        throw new MoodleFehler(`Moodle ist vom Koreki-Server aus nicht erreichbar (${ursache}).`, 'netz');
    }
    if (!antwort.ok) throw new MoodleFehler(KEIN_MOODLE, 'kein-moodle');
    return antwort.text();
}

/**
 * Antwort einer Moodle-Route auf einen gefangenen Fehler. Ein `MoodleFehler` geht mit seiner
 * Meldung an die Lehrkraft (400); alles andere bleibt im Server-Protokoll (500).
 */
export function moodleFehlerAntwort(err: unknown, route: string): { status: number; rumpf: { art: MoodleFehlerArt; message: string } } {
    if (err instanceof MoodleFehler) return { status: 400, rumpf: { art: err.art, message: err.message } };
    logger.error('[Moodle] Route fehlgeschlagen', { route, grund: toErrorMessage(err) });
    return { status: 500, rumpf: { art: 'netz', message: 'Auf dem Koreki-Server ist ein Fehler aufgetreten.' } };
}
