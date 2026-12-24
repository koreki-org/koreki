import { abschnittDerAufgabe } from './schuelertext';
import { mitMarkerDeckelung } from './vertrauen';

/**
 * Leeres Antwortfeld, aber Punkte vergeben? (01.12.2026, Andreas)
 *
 * ANLASS: Die Zuordnung legte die Antwort einer Teilaufgabe in das Feld einer
 * anderen — die Bilderkennung hatte ein überschriebenes „c)“ als „a)“ gelesen.
 * Im eigenen Feld stand `[unbeantwortet]`. Die Korrektur bekommt aber alle
 * Felder zusammen, fand die Antwort im fremden Feld und gab die vollen Punkte.
 * Die Punkte stimmten, das Feld nicht, und nichts wies darauf hin.
 *
 * Geprüft wird der Text, der zur Bewertung GING (`lib/schuelertext`), nicht die
 * Antwort des Modells — wie bei den (?)-Marken.
 */
const LEER = /^\s*(\[unbeantwortet\])?\s*$/i;

export const istLeeresFeld = (text: string | undefined): boolean => LEER.test(text ?? '');

export const HINWEIS_LEERES_FELD =
    'Im Antwortfeld dieser Aufgabe steht nichts, die KI hat trotzdem Punkte vergeben. '
    + 'Vermutlich steht die Antwort im Feld einer anderen Aufgabe. Sieh im Scan nach und verschiebe den Text.';

export function leeresFeldMitPunkten(schuelertext: string | undefined, aufgabe: string, punkte: number): boolean {
    if (!schuelertext || !(punkte > 0)) return false;
    const abschnitt = abschnittDerAufgabe(schuelertext, aufgabe);
    // Ohne Aufgaben-Koepfe ist nicht feststellbar, welches Feld leer war.
    return abschnitt !== undefined && istLeeresFeld(abschnitt);
}

interface Bewertung {
    pointsObtained?: number;
    confidence?: number;
    zuordnungsHinweis?: string;
}

/** Hinweis anhaengen statt ersetzen: Namensrettung und leeres Feld koennen zusammenkommen. */
export function mitZuordnungsHinweis<T extends Bewertung>(task: T, hinweis: string): T {
    return { ...task, zuordnungsHinweis: [task.zuordnungsHinweis, hinweis].filter(Boolean).join(' ') };
}

/**
 * In der Auswertung: Vertrauen deckeln wie bei einem (?)-Marker und den Grund
 * daneben schreiben. Eine fehlende Angabe bleibt fehlend (`mitMarkerDeckelung`),
 * der Hinweis steht trotzdem da. Punkte und Feedback bleiben — die Lehrkraft entscheidet.
 */
export function mitLeeremFeldGeprueft<T extends Bewertung>(task: T, schuelertext: string | undefined, aufgabe: string): T {
    if (!leeresFeldMitPunkten(schuelertext, aufgabe, task.pointsObtained ?? 0)) return task;
    return mitZuordnungsHinweis({ ...task, confidence: mitMarkerDeckelung(task.confidence, true) }, HINWEIS_LEERES_FELD);
}
