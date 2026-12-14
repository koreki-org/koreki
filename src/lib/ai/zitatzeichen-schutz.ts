/**
 * Schuetzt Anfuehrungszeichen des Schuelertexts waehrend der Zuordnung.
 *
 * Die Zuordnung antwortet in JSON, und dort beendet ein gerades `"` den Text.
 * Schreibt das Modell eines unmaskiert ab, schliesst Ollamas JSON-Vorgabe die
 * Antwort an dieser Stelle, und der Rest fehlt (14.12.2026 an `qwen4`). Eine Regel
 * im Prompt genuegte nicht. Deshalb sieht das Modell nur « und », die in JSON
 * nichts bedeuten; danach setzt Koreki die Zeichen des Schuelers wieder ein.
 */

/** Text fuer das Modell. `undefined`: nichts zu schuetzen, oder der Text nutzt « » selbst. */
export function schuetzeZitate(text: string): string | undefined {
    if (/[«»]/.test(text) || !/["„“”]/.test(text)) return undefined;
    return text
        .replace(/„/g, '«')
        .replace(/(^|\s)"(?=\S)/g, '$1«')
        .replace(/["“”]/g, '»');
}

/**
 * Macht den Tausch rueckgaengig. Kommt im Original kein „ vor, war jedes Zeichen
 * gerade gemeint. Sonst werden Paare zu „…“ — ausser in Codebloecken, dort gilt
 * immer das gerade Zeichen.
 */
export function stelleZitateHer(text: string, original: string): string {
    if (!original.includes('„')) return text.replace(/[«»]/g, '"');
    return text
        .split(/(```[\s\S]*?(?:```|$))/)
        .map(teil => teil.startsWith('```')
            ? teil.replace(/[«»]/g, '"')
            : teil.replace(/«([^«»]*)»/g, '„$1“').replace(/[«»]/g, '"'))
        .join('');
}
