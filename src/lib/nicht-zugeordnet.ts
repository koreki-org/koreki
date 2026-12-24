import { istLeeresFeld, mitZuordnungsHinweis } from './leeres-feld-mit-punkten';
import { mitMarkerDeckelung } from './vertrauen';

/**
 * Text geliefert, aber keiner Aufgabe zuzuordnen (24.12.2026).
 *
 * ANLASS: Ein Modell schrieb in der Zuordnung die Antwort in das Feld fuer den
 * Aufgabennamen. Kein Name passte, `parseMappingResult` setzte jede Aufgabe auf
 * "[unbeantwortet]", und der gelesene Text war ohne ein Wort verschwunden — die
 * Korrektur haette 0 Punkte vergeben.
 *
 * Koreki raet nicht, wohin der Text gehoert. Es sagt nur, dass welcher fehlt, und
 * zwar an jeder leeren Aufgabe: Welche davon gemeint war, ist gerade unbekannt.
 */
export const HINWEIS_NICHT_ZUGEORDNET =
    'Die KI hat Text geliefert, den Koreki keiner Aufgabe zuordnen konnte. '
    + 'Vielleicht fehlt hier eine Antwort. Vergleiche mit dem Original und trage sie nach.';

interface Feld {
    content?: string;
    zuordnungsHinweis?: string;
}

/** Hat das Modell Text geliefert, der in keiner Aufgabe angekommen ist? */
export function hatVerlorenenText(geliefert: Feld[], verwendet: ReadonlySet<Feld>): boolean {
    return geliefert.some(t => !verwendet.has(t) && !istLeeresFeld(t.content));
}

/** Steht der Hinweis noch zu Recht da? Sobald die Lehrkraft etwas eintraegt, nicht mehr. */
export function fehltVermutlichText(feld: Feld | undefined): boolean {
    return feld?.zuordnungsHinweis === HINWEIS_NICHT_ZUGEORDNET && istLeeresFeld(feld.content);
}

/** Neuer Text in einem Feld: Der Hinweis faellt weg, sobald etwas darin steht. */
export function mitNeuemText<T extends Feld>(feld: T, content: string): T {
    const erledigt = feld.zuordnungsHinweis === HINWEIS_NICHT_ZUGEORDNET && !istLeeresFeld(content);
    return { ...feld, content, ...(erledigt && { zuordnungsHinweis: undefined }) };
}

/**
 * Nimmt den Hinweis mit in die Auswertung. Dort stehen fuer das leere Feld 0 Punkte —
 * ohne ihn saehe das aus wie eine nicht bearbeitete Aufgabe. Das Vertrauen wird
 * gedeckelt wie beim leeren Feld mit Punkten.
 */
export function mitVerlustHinweis<T extends Feld & { confidence?: number }>(bewertung: T, vorher: Feld | undefined): T {
    // Ein Hinweis aus der Bewertung selbst ("leeres Feld, aber Punkte") ist genauer.
    if (!fehltVermutlichText(vorher) || bewertung.zuordnungsHinweis) return bewertung;
    return mitZuordnungsHinweis({ ...bewertung, confidence: mitMarkerDeckelung(bewertung.confidence, true) }, HINWEIS_NICHT_ZUGEORDNET);
}
