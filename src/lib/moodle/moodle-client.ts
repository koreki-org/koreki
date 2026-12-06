import { z } from 'zod';
import { apiClient } from '@/lib/api-client';
import { hasTauriRuntime } from '@/lib/env-context';
import { isAbortError, toErrorMessage } from '@/lib/error-message';
import { pruefeMoodleAdresse } from './moodle-adresse';
import { KEIN_MOODLE, MoodleFehler, verbindungsTestAus, werteMoodleAntwortAus, type MoodleVerbindungsTest } from './moodle-antwort';
import { leseDesktopZugang, type MoodleZugang } from './moodle-desktop-ablage';
import { eintragAntwortSchema, siteInfoSchema, testListeSchema, versucheSchema, type MoodleFunktion, type MoodleTest, type MoodleVersuche } from './moodle-schemas';

/**
 * Der einzige Weg von Koreki zu Moodle.
 *
 * - **Desktop:** über den Rust-Befehl `moodle_request` (prüft Zertifikate, folgt keiner
 *   Weiterleitung). Schlüssel im Tresor des Betriebssystems.
 * - **Community:** über den eigenen Koreki-Server (`/api/moodle/aufruf`). Der Server kennt
 *   Adresse und Schlüssel der angemeldeten Lehrkraft; der Browser sieht den Schlüssel nie.
 *
 * Im SaaS gibt es diesen Weg nicht. Wächter: `tests/unit/moodle-zugang-governance.test.ts`.
 */

type Parameter = Record<string, string | number>;

const ART = z.enum(['adresse', 'netz', 'nicht-verbunden', 'schluessel', 'rechte', 'plugin', 'kein-moodle', 'moodle']);
const serverFehlerSchema = z.object({ art: ART, message: z.string() });

/** Fehlerrumpf einer `/api/moodle/*`-Route → `MoodleFehler`. */
export function fehlerVomServer(rumpf: unknown, status: number): MoodleFehler {
    const fehler = serverFehlerSchema.safeParse(rumpf);
    if (fehler.success) return new MoodleFehler(fehler.data.message, fehler.data.art);
    if (status === 401) return new MoodleFehler('Bitte melde dich neu an.', 'netz');
    return new MoodleFehler('Der Koreki-Server hat die Moodle-Anfrage abgelehnt.', 'netz');
}

/** Auf dem Desktop: ein Aufruf über Rust mit dem übergebenen Zugang. */
async function sendeDesktop(zugang: MoodleZugang, funktion: MoodleFunktion, parameter: Parameter): Promise<string> {
    const adresse = pruefeMoodleAdresse(zugang.adresse);
    if (!adresse.ok) throw new MoodleFehler(adresse.grund, 'adresse');
    const { invoke } = await import('@tauri-apps/api/core');
    try {
        return await invoke<string>('moodle_request', {
            basisUrl: adresse.basis,
            schluessel: zugang.schluessel,
            funktion,
            parameter: Object.fromEntries(Object.entries(parameter).map(([k, v]) => [k, String(v)])),
        });
    } catch (err) {
        const text = toErrorMessage(err);
        if (text.startsWith('adresse:')) throw new MoodleFehler(text.slice(8).trim(), 'adresse');
        if (text.startsWith('http:')) throw new MoodleFehler(KEIN_MOODLE, 'kein-moodle');
        throw new MoodleFehler(`Moodle ist unter dieser Adresse nicht erreichbar (${text.replace(/^netz:\s*/, '')}).`, 'netz');
    }
}

/** In Community: ein Aufruf über den eigenen Server. */
async function sendeUeberServer(funktion: MoodleFunktion, parameter: Parameter, signal?: AbortSignal): Promise<string> {
    let antwort: Response;
    try {
        antwort = await apiClient.post('/api/moodle/aufruf', { funktion, parameter }, { signal });
    } catch (err) {
        if (isAbortError(err)) throw err;
        throw new MoodleFehler('Der Koreki-Server ist nicht erreichbar.', 'netz');
    }
    const rumpf: unknown = await antwort.json().catch(() => null);
    if (!antwort.ok) throw fehlerVomServer(rumpf, antwort.status);
    const geprueft = z.object({ text: z.string() }).safeParse(rumpf);
    if (!geprueft.success) throw new MoodleFehler('Der Koreki-Server hat unerwartet geantwortet.', 'netz');
    return geprueft.data.text;
}

async function rufeMoodle<T>(funktion: MoodleFunktion, schema: z.ZodType<T>, parameter: Parameter = {}, signal?: AbortSignal): Promise<T> {
    let text: string;
    if (hasTauriRuntime()) {
        const zugang = await leseDesktopZugang();
        if (!zugang) throw new MoodleFehler('Moodle ist noch nicht verbunden. Verbinde dich in den Einstellungen.', 'nicht-verbunden');
        text = await sendeDesktop(zugang, funktion, parameter);
    } else {
        text = await sendeUeberServer(funktion, parameter, signal);
    }
    return werteMoodleAntwortAus(text, schema);
}

/** Desktop: Zugang prüfen, bevor er gespeichert wird. (Community prüft auf dem Server.) */
export async function testeDesktopZugang(zugang: MoodleZugang): Promise<MoodleVerbindungsTest> {
    return verbindungsTestAus(werteMoodleAntwortAus(await sendeDesktop(zugang, 'core_webservice_get_site_info', {}), siteInfoSchema));
}

export async function holeMoodleTests(signal?: AbortSignal): Promise<MoodleTest[]> {
    return (await rufeMoodle('local_koreki_list_quizzes', testListeSchema, {}, signal)).quizzes;
}

export async function holeMoodleVersuche(cmid: number, signal?: AbortSignal): Promise<MoodleVersuche> {
    return rufeMoodle('local_koreki_get_attempts', versucheSchema, { cmid }, signal);
}

/** Punkte und Kommentar einer Frage eintragen. Ein leerer Kommentar lässt den vorhandenen in Moodle stehen. */
export async function trageInMoodleEin(attemptid: number, slot: number, punkte: number, kommentar: string): Promise<void> {
    await rufeMoodle('local_koreki_grade', eintragAntwortSchema, { attemptid, slot, mark: punkte, comment: kommentar });
}
