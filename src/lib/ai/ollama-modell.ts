import { AIConfigError } from './provider-error';

/**
 * Korrigiert wird mit dem gewaehlten Modell — oder gar nicht.
 *
 * Bis zum 01.01.2027 nahm Koreki vor jedem Aufruf notfalls ein anderes Modell derselben
 * Marke: Fehlte Qwen 3.8, bewertete still Qwen 4, und die Oberflaeche nannte weiter
 * Qwen 3.8 samt „geprüft“. Ein anderes Modell bewertet anders; das entscheidet die
 * Lehrkraft. Dass ein Vorschlag unter einem anderen Tag liegt, klaeren die Einstellungen
 * sichtbar (`vorhandeneFassung` in components/settings/ollama-vorschlaege.ts).
 */
export function findeModell(gewaehlt: string, installiert: string[]): string | undefined {
    // Ohne Tag meint Ollama selbst `:latest`.
    const namen = (gewaehlt.includes(':') ? [gewaehlt] : [gewaehlt, `${gewaehlt}:latest`]).map(n => n.toLowerCase());
    return installiert.find(m => namen.includes(m.toLowerCase()));
}

/** Meldet Ollama selbst, dass es das Modell nicht hat? */
export const meldetFehlendesModell = (meldung: string): boolean => /\bmodel\b.*\bnot found\b/i.test(meldung);

/** `AIConfigError`, damit die Meldung auch ueber den Koreki-Server unveraendert ankommt. */
export const modellFehlt = (modell: string): AIConfigError => new AIConfigError(
    // PROMPT-AUSNAHME: Fehlermeldung fuer die Lehrkraft, kein Text an das Modell.
    `Das Modell „${modell}“ ist bei Ollama nicht geladen. Lade es in den Einstellungen oder wähle dort ein anderes. In einer Schulinstallation hilft die Administration.`
);
