import type { Analysis } from '@/types';
import { calculatePercentageFromTasks, type Task } from '@/lib/logic';

/**
 * Feste Aufgaben aus Moodle im Korrekturergebnis (07.12.2026).
 *
 * Was Moodle selbst bewertet hat (Multiple Choice, Kurzantwort …), kommt beim Holen in die Moodle-Kennung
 * (`lib/moodle/moodle-import.ts`). Die KI sieht es nie: nicht in der Zuordnung, nicht in der Korrektur, und
 * es kostet nichts. Erst wenn das Ergebnis der KI da ist, stellt Koreki die festen Aufgaben dazu und
 * rechnet Prozent und Note über den ganzen Test. Ändert die Lehrkraft danach Punkte, rechnet
 * `calculatePercentageFromTasks` ohnehin über alle Aufgaben im Ergebnis — die festen zählen also mit.
 *
 * Bei einer eigenen Musterlösung kommen die festen Aufgaben genauso dazu. Sie gehört dann nur aus den
 * Freitextfragen zu bestehen; sonst zählt eine Frage doppelt (so steht es im Handbuch).
 */

export const ohneFeste = (tasks: Task[]): Task[] => tasks.filter(t => !t.vonMoodle);

const nummerVon = (t: Task): number => Number((t.hauptaufgabe?.name ?? t.name ?? '').match(/\d+/)?.[0]);

/**
 * Die Aufgaben der KI mit den festen dazwischen, nach der Moodle-Nummer: Eine feste Aufgabe steht vor der
 * ersten Aufgabe der KI mit größerer Nummer. Die Reihenfolge der KI-Aufgaben bleibt, wie sie ist; tragen
 * sie keine Nummern, stehen die festen am Ende.
 *
 * Heißt eine Aufgabe der KI schon wie eine feste (eigene Musterlösung, anders nummeriert), bekommt die feste
 * den Zusatz „(Moodle)“ — Punkte ändern sich in Koreki über den Namen, und zwei gleiche Namen änderten beide.
 */
export function mitFestenAufgaben(tasks: Task[], feste: Task[] | undefined): Task[] {
    const ergebnis = ohneFeste(tasks);
    if (!feste?.length) return ergebnis;
    const vergeben = new Set(ergebnis.map(t => t.name));
    for (const fest of feste) {
        const nummer = nummerVon(fest);
        const name = vergeben.has(fest.name) ? `${fest.name} (Moodle)` : fest.name;
        const stelle = ergebnis.findIndex(t => !t.vonMoodle && nummerVon(t) > nummer);
        ergebnis.splice(stelle < 0 ? ergebnis.length : stelle, 0, { ...fest, name });
    }
    return ergebnis;
}

/**
 * Das Ergebnis der KI samt festen Aufgaben, Prozent über alles. Ohne feste Aufgaben bleibt es unverändert —
 * auch der Prozentwert, den die Auswertung der KI-Antwort gerechnet hat.
 */
export function mitFestenImErgebnis<T extends Analysis>(analyse: T, feste: Task[] | undefined): T {
    if (!feste?.length || !Array.isArray(analyse.tasks)) return analyse;
    const tasks = mitFestenAufgaben(analyse.tasks, feste);
    return { ...analyse, tasks, overallMatchPercentage: calculatePercentageFromTasks(tasks) };
}
