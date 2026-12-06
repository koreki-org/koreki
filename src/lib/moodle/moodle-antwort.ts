import type { z } from 'zod';
import { KOREKI_FUNKTIONEN, moodleFehlerSchema, type MoodleSiteInfo } from './moodle-schemas';

/**
 * Moodles Antwort auswerten — dieselbe Auswertung im Browser (Desktop) und auf dem Server
 * (Community), damit eine Lehrkraft überall dieselbe Meldung sieht.
 */

export type MoodleFehlerArt =
    | 'adresse'
    | 'netz'
    | 'nicht-verbunden'
    | 'schluessel'
    | 'rechte'
    | 'plugin'
    | 'kein-moodle'
    | 'moodle';

export class MoodleFehler extends Error {
    constructor(message: string, readonly art: MoodleFehlerArt) {
        super(message);
        this.name = 'MoodleFehler';
    }
}

export const KEIN_MOODLE = 'Unter dieser Adresse antwortet kein Moodle.';
const PLUGIN_HINWEIS = 'Ist in Moodle das Plugin „Koreki“ ab Version 0.2 installiert?';

/** Moodle meldet Fehler mit HTTP 200 und einem Rumpf mit `exception`. */
function fehlerAusMoodle(rumpf: unknown): MoodleFehler | null {
    const fehler = moodleFehlerSchema.safeParse(rumpf);
    if (!fehler.success) return null;
    const { errorcode, message } = fehler.data;
    if (errorcode === 'invalidtoken') {
        return new MoodleFehler('Moodle kennt diesen Schlüssel nicht. Erzeuge ihn in Moodle neu (Profil › Einstellungen › Sicherheitsschlüssel).', 'schluessel');
    }
    if (errorcode === 'accessexception') {
        return new MoodleFehler('Moodle lässt diesen Schlüssel nicht zu. Meist fehlt dir die Rolle „Koreki“ — frag die Moodle-Verwaltung.', 'rechte');
    }
    return new MoodleFehler(`Moodle meldet: ${message || errorcode || fehler.data.exception}`, 'moodle');
}

/** Rohtext von Moodle → geprüftes Ergebnis, oder ein `MoodleFehler` mit verständlicher Meldung. */
export function werteMoodleAntwortAus<T>(text: string, schema: z.ZodType<T>): T {
    let rumpf: unknown;
    try {
        rumpf = JSON.parse(text);
    } catch {
        throw new MoodleFehler(KEIN_MOODLE, 'kein-moodle');
    }
    const fehler = fehlerAusMoodle(rumpf);
    if (fehler) throw fehler;
    const geprueft = schema.safeParse(rumpf);
    if (!geprueft.success) throw new MoodleFehler(`Moodle hat unerwartet geantwortet. ${PLUGIN_HINWEIS}`, 'plugin');
    return geprueft.data;
}

export interface MoodleVerbindungsTest {
    seite: string;
    nutzer: string;
    /** Funktionen des Plugins, die der Dienst nicht anbietet — leer heißt: alles da. */
    fehlendeFunktionen: string[];
}

export function verbindungsTestAus(info: MoodleSiteInfo): MoodleVerbindungsTest {
    const vorhanden = new Set(info.functions.map((f) => f.name));
    return {
        seite: info.sitename,
        nutzer: info.fullname,
        fehlendeFunktionen: KOREKI_FUNKTIONEN.filter((name) => !vorhanden.has(name)),
    };
}
