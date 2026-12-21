import { Task } from './logic';

/**
 * Kulanzpunkte: Die Lehrkraft gibt bei einem Grenzfall bewusst mehr, als die KI
 * vorgeschlagen hat — und sagt das auch.
 *
 * ANLASS (30.11.2026, Andreas). Mehr Punkte gingen schon immer per „+“, liefen
 * aber im Protokoll als „Lehrkraft hat den Vorschlag korrigiert“. Damit sah
 * jede Kulanz wie ein Fehler der KI aus, und der Schueler hielt seine Antwort
 * fuer voll richtig.
 *
 * Modell: Es gibt keinen eigenen Kulanz-Betrag. Ist `kulanz` an, ist alles, was
 * ueber dem KI-Vorschlag liegt, Kulanz. Den Vorschlag merkt sich die Aufgabe beim
 * ersten Aendern der Punkte (`kiPunkte`), sonst waere er nach dem Aendern weg.
 */

export function punkteAlsZahl(wert: number | string | undefined): number {
    const n = typeof wert === 'string' ? Number(wert.replace(',', '.')) : Number(wert ?? 0);
    return Number.isFinite(n) ? n : 0;
}

/** Was die KI vorgeschlagen hat. */
export function kiVorschlag(task: Task): number {
    return task.kiPunkte ?? punkteAlsZahl(task.pointsObtained);
}

/** Hat die Lehrkraft die Punkte geaendert? Dann steht „KI: x P“ daneben. */
export function weichtVomVorschlagAb(task: Task): boolean {
    return task.kiPunkte !== undefined && task.kiPunkte !== punkteAlsZahl(task.pointsObtained);
}

/** Liegen die Punkte ueber dem Vorschlag? Nur dann laesst sich Kulanz einschalten. */
export function kannKulanz(task: Task): boolean {
    return punkteAlsZahl(task.pointsObtained) > kiVorschlag(task);
}

/** Die Kulanzpunkte dieser Aufgabe — 0, solange `kulanz` aus ist. */
export function kulanzPunkte(task: Task): number {
    return task.kulanz && kannKulanz(task) ? punkteAlsZahl(task.pointsObtained) - kiVorschlag(task) : 0;
}

/**
 * Die Aufgabe mit neuen Punkten der Lehrkraft.
 *
 * - begrenzt auf 0 bis Hoechstpunktzahl (ohne Hoechstpunktzahl nur nach unten),
 * - merkt sich beim ersten Aendern den Vorschlag der KI,
 * - schaltet Kulanz aus, sobald die Punkte nicht mehr ueber dem Vorschlag liegen,
 * - `kulanz` setzt den Schalter; ohne Angabe bleibt er, wie er ist — und steht
 *   beim ersten Erhoehen ueber den Vorschlag auf AN (Andreas, 30.11.2026: der
 *   haeufige Fall ist der Grenzfall). Wer einen Fehler der KI korrigiert, nimmt
 *   den Haken heraus; dieses `false` bleibt dann beim weiteren Klicken stehen.
 *   Die Uebernahme der KI-Zweitmeinung gibt ausdruecklich `false` mit — sie ist
 *   keine Kulanz.
 */
export function mitNeuenPunkten(task: Task, punkte: number, kulanz?: boolean): Task {
    const max = task.maxPoints === undefined || task.maxPoints === '' ? undefined : punkteAlsZahl(task.maxPoints);
    const begrenzt = Math.max(0, max === undefined ? punkte : Math.min(punkte, max));
    const ki = kiVorschlag(task);
    const neu: Task = { ...task, pointsObtained: begrenzt, kiPunkte: ki };
    neu.kulanz = begrenzt > ki ? (kulanz ?? task.kulanz ?? true) : undefined;
    return neu;
}

/** 0,5 statt 0.5 — wie Lehrkraefte und Zeugnisse schreiben. */
function deutsch(n: number): string {
    return n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

/** Die Zeile fuer Schueler: „+0,5 P aus Kulanz“ — leer ohne Kulanz. */
export function kulanzZeile(task: Task): string {
    const k = kulanzPunkte(task);
    return k > 0 ? `+${deutsch(k)} P aus Kulanz` : '';
}

/**
 * Das Feedback fuer Schueler mit der Kulanz-Zeile darunter.
 *
 * EIN Weg fuer alle schuelergerichteten Ausgaben (PDF, Slips, Excel): Eine Zeile,
 * die nur in einem davon steht, ist die Fehlerklasse, gegen die die
 * Duplikations-Waechter dieses Projekts gebaut sind.
 */
export function mitKulanzZeile(feedback: string, task: Task): string {
    const zeile = kulanzZeile(task);
    if (!zeile) return feedback;
    return feedback.trim() ? `${feedback.trimEnd()}\n\n${zeile}` : zeile;
}
