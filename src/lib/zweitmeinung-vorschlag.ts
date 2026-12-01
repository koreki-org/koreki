/**
 * Der übernehmbare Vorschlag in einer Antwort der KI-Zweitmeinung.
 *
 * Das Modell schliesst jede Antwort mit
 * `<grading_proposal points="2.5">Feedback</grading_proposal>` ab
 * (`prompts/second-opinion/system.md`). Bis 01.12.2026 erkannte der Leser nur
 * genau diese Form: `points="2,5 P"`, einfache Anfuehrungszeichen oder Leerzeichen
 * liessen den Vorschlag wortlos verschwinden, und die Lehrkraft sah nur Text.
 *
 * Toleriert: Komma oder Punkt, „P“/„Punkte“ dahinter, einfache, doppelte oder
 * gar keine Anfuehrungszeichen, Leerzeichen um das Gleichheitszeichen, ein
 * fehlendes Schluss-Tag (abgeschnittene Antwort). Punkte ausserhalb von 0 bis
 * Hoechstpunktzahl werden auf diese Grenzen gesetzt — mehr als die Aufgabe hat,
 * soll sich nie uebernehmen lassen.
 */
export interface ZweitmeinungsVorschlag {
    points: number;
    feedback: string;
    /** Die Antwort ohne das Tag — das, was im Chat steht. */
    cleanText: string;
}

const TAG = /<grading_proposal\s+points\s*=\s*["']?\s*(\d+(?:[.,]\d+)?)\s*(?:P\.?|Punkte)?\s*["']?\s*>([\s\S]*?)(?:<\/grading_proposal>|$)/i;

export function leseVorschlag(text: string, maxPunkte: number): ZweitmeinungsVorschlag | null {
    const treffer = text.match(TAG);
    if (!treffer) return null;
    const roh = parseFloat(treffer[1].replace(',', '.'));
    if (!Number.isFinite(roh)) return null;
    const points = Math.min(Math.max(0, roh), maxPunkte > 0 ? maxPunkte : roh);
    return { points, feedback: treffer[2].trim(), cleanText: text.replace(TAG, '').trim() };
}

/** Aendert der Vorschlag etwas an der bisherigen Bewertung? Sonst gibt es nichts zu übernehmen. */
export function aendertBewertung(vorschlag: Pick<ZweitmeinungsVorschlag, 'points' | 'feedback'>, punkte: number, feedback: string): boolean {
    return vorschlag.points !== punkte || vorschlag.feedback.trim() !== feedback.trim();
}
