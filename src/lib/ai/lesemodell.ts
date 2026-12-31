import type { AppSettings } from '../../types';

/**
 * Ein eigenes Modell fuer die Bilderkennung (31.12.2026).
 *
 * ANLASS: Lesen und Bewerten sind zwei verschiedene Aufgaben, und das Modell, das
 * besser liest, bewertet nicht zwingend besser. Mistral trennt das seit jeher (eigenes
 * OCR-Modell), DeepSeek bei DeutschlandGPT ebenfalls (`lesemodell` in
 * `anbieter-voreinstellungen.ts`). Hier waehlt es die Lehrkraft bzw. der Administrator.
 *
 * Grenzen, mit Absicht:
 * - NUR innerhalb desselben Anbieters. Ein zweiter Anbieter hiesse zwei Zugaenge, zwei
 *   Empfaenger der Daten und zwei Bestaetigungen.
 * - NUR das Abschreiben der Bilder. Die Zuordnung zu den Aufgaben macht weiter das
 *   Modell der Korrektur — sie ist Textarbeit.
 *
 * Je Anbieter-Familie ein eigenes Feld: Wer zwischen Ollama und DeutschlandGPT wechselt,
 * schickte sonst die Kennung des einen an den anderen.
 */
type Verbindung = Pick<AppSettings, 'provider' | 'ollamaModel' | 'openaiModel' | 'ollamaLesemodell' | 'openaiLesemodell'>;

/** Das eigens gewaehlte Lesemodell — `undefined`, wenn dasselbe Modell liest und korrigiert. */
export function eigenesLesemodell(settings: Verbindung | undefined): string | undefined {
    const [lesen, korrektur] = settings?.provider === 'ollama' ? [settings.ollamaLesemodell, settings.ollamaModel]
        : settings?.provider === 'openai-compatible' ? [settings.openaiLesemodell, settings.openaiModel]
        : [];
    const modell = lesen?.trim();
    return modell && modell !== korrektur ? modell : undefined;
}

/**
 * Die Einstellungen fuer einen Bild-Aufruf: das Lesemodell steht dort, wo sonst das
 * Modell der Korrektur steht. Alles andere bleibt — auch die Werte aus „Intelligenz“.
 */
export function einstellungenZumLesen<T extends Verbindung>(settings: T): T {
    const modell = eigenesLesemodell(settings);
    if (!modell) return settings;
    return settings.provider === 'ollama' ? { ...settings, ollamaModel: modell } : { ...settings, openaiModel: modell };
}

/**
 * Muss Ollama zwischen Lesen und Bewerten ein anderes Modell laden? Dann liest ein
 * Stapel erst alle Arbeiten und bewertet danach — so wird einmal gewechselt statt
 * zweimal je Arbeit. Bei einem Dienst im Netz kostet der Wechsel nichts.
 */
export const wechseltModell = (settings: Verbindung | undefined): boolean =>
    settings?.provider === 'ollama' && !!eigenesLesemodell(settings);
