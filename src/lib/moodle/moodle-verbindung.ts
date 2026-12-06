import { z } from 'zod';
import { apiClient } from '@/lib/api-client';
import { hasTauriRuntime } from '@/lib/env-context';
import { pruefeMoodleAdresse } from './moodle-adresse';
import { MoodleFehler, type MoodleVerbindungsTest } from './moodle-antwort';
import { fehlerVomServer, testeDesktopZugang } from './moodle-client';
import { leseDesktopAdresse, leseDesktopZugang, loescheDesktopZugang, speichereDesktopZugang } from './moodle-desktop-ablage';

/**
 * Die Einstellung „Moodle verbinden“ — ein Ablauf, zwei Ablagen.
 *
 * - **Desktop:** Adresse und Schlüssel auf dem Gerät (`moodle-desktop-ablage.ts`), geprüft über Rust.
 * - **Community:** alles auf dem Koreki-Server (`/api/moodle/verbindung`), je Anmeldung. Der
 *   Browser schickt den Schlüssel genau einmal mit und bekommt ihn nie zurück.
 */

export interface MoodleStand {
    adresse: string;
    /** Die Schul-IT hat die Adresse festgelegt — das Feld ist dann nicht änderbar. */
    adresseZentral: boolean;
    /** Darf die Lehrkraft eine Adresse eintragen? (Mehrbenutzer-Betrieb ohne `MOODLE_URL`: nein.) */
    eigeneAdresseErlaubt: boolean;
    schluesselGespeichert: boolean;
}

const standSchema = z.object({
    adresse: z.string(),
    adresseZentral: z.boolean(),
    eigeneAdresseErlaubt: z.boolean(),
    schluesselGespeichert: z.boolean(),
});

const verbundenSchema = z.object({
    adresse: z.string(),
    test: z.object({ seite: z.string(), nutzer: z.string(), fehlendeFunktionen: z.array(z.string()) }),
});

async function serverAntwort<T>(antwort: Response, schema: z.ZodType<T>): Promise<T> {
    const rumpf: unknown = await antwort.json().catch(() => null);
    if (!antwort.ok) throw fehlerVomServer(rumpf, antwort.status);
    const geprueft = schema.safeParse(rumpf);
    if (!geprueft.success) throw new MoodleFehler('Der Koreki-Server hat unerwartet geantwortet.', 'netz');
    return geprueft.data;
}

/** Ereignis am Fenster nach Verbinden oder Trennen — der Knopf „Aus Moodle holen“ zeigt sich dann ohne Neuladen. */
export const MOODLE_STAND_GEAENDERT = 'koreki:moodle-stand';
const meldeStand = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(MOODLE_STAND_GEAENDERT)); };

export async function ladeMoodleStand(): Promise<MoodleStand> {
    if (hasTauriRuntime()) {
        return {
            adresse: leseDesktopAdresse(),
            adresseZentral: false,
            eigeneAdresseErlaubt: true,
            schluesselGespeichert: !!(await leseDesktopZugang()),
        };
    }
    return serverAntwort(await apiClient.get('/api/moodle/verbindung'), standSchema);
}

/**
 * Verbindet und speichert — aber erst, wenn Moodle den Schlüssel angenommen hat.
 * Ein leerer Schlüssel heißt: den gespeicherten nehmen.
 */
export async function verbindeMoodle(adresse: string, schluessel: string): Promise<{ adresse: string; test: MoodleVerbindungsTest }> {
    if (!hasTauriRuntime()) {
        const ergebnis = await serverAntwort(await apiClient.post('/api/moodle/verbindung', {
            ...(adresse.trim() ? { adresse } : {}),
            ...(schluessel.trim() ? { schluessel } : {}),
        }), verbundenSchema);
        meldeStand();
        return ergebnis;
    }
    const geprueft = pruefeMoodleAdresse(adresse);
    if (!geprueft.ok) throw new MoodleFehler(geprueft.grund, 'adresse');
    const zuPruefen = schluessel.trim() || (await leseDesktopZugang())?.schluessel || '';
    if (!zuPruefen) throw new MoodleFehler('Bitte gib deinen Moodle-Schlüssel ein.', 'schluessel');
    const zugang = { adresse: geprueft.basis, schluessel: zuPruefen };
    const test = await testeDesktopZugang(zugang);
    await speichereDesktopZugang(zugang);
    meldeStand();
    return { adresse: geprueft.basis, test };
}

export async function trenneMoodle(): Promise<void> {
    if (hasTauriRuntime()) {
        await loescheDesktopZugang();
    } else {
        const antwort = await apiClient.fetch('/api/moodle/verbindung', { method: 'DELETE' });
        if (!antwort.ok) throw fehlerVomServer(await antwort.json().catch(() => null), antwort.status);
    }
    meldeStand();
}
