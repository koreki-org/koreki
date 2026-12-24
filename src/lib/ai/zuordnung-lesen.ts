import type { Task } from '../../types';
import { findeKiAufgabe } from './aufgabenname-zuordnung';
import { HINWEIS_NICHT_ZUGEORDNET, hatVerlorenenText } from '../nicht-zugeordnet';
import { istLeeresFeld } from '../leeres-feld-mit-punkten';
import { stelleZitateHer } from './zitatzeichen-schutz';

/**
 * Eine Aufgabe in der Zuordnungs-Phase (Clean & Map): nur Text, noch keine
 * Bewertung. Die entsteht erst in der Korrektur-Phase, deshalb nicht `AITask`.
 */
export interface MappedTask {
    name?: string;
    content?: string;
    /** Siehe `Task.zuordnungsHinweis` — nie Teil von `content`. */
    zuordnungsHinweis?: string;
}

export interface MappingResult {
    tasks?: MappedTask[];
    [key: string]: unknown;
}

/**
 * Ordnet die Zuordnungs-Antwort der Aufgabenstruktur zu. Die Musterloesung gibt
 * die Aufgaben vor; was die KI unter einem anderen Namen geliefert hat, taucht
 * als Hinweis auf, statt still zu verschwinden. Passt gelieferter Text zu keiner
 * Aufgabe, steht das an jeder leeren — siehe `nicht-zugeordnet`.
 *
 * `original`: der Schuelertext, falls seine Anfuehrungszeichen fuer das Modell
 * getauscht wurden — siehe `zitatzeichen-schutz`.
 */
export function parseMappingResult<T extends MappingResult>(result: T, tasksLayout?: Task[] | null, original?: string): T {
    if (!tasksLayout || !Array.isArray(tasksLayout)) return result;

    const aiTasks = result.tasks || [];

    const verwendet = new Set<MappedTask>();

    // Dieselbe Namensrettung wie in der Korrektur — siehe `findeKiAufgabe`.
    result.tasks = tasksLayout.map((layoutTask: Task) => {
        const { aiTask, hinweis } = findeKiAufgabe(layoutTask, aiTasks, tasksLayout);
        if (!aiTask) return { name: layoutTask.name, content: '[unbeantwortet]' };
        verwendet.add(aiTask);
        // Der Name kommt IMMER aus der Musterloesung — auch bei geretteten Treffern
        // ohne Hinweis. Sonst stuende "Aufgabe 3.1 (3 P)" in der Arbeit, und jede
        // spaetere Suche nach "Aufgabe 3.1" ginge ins Leere.
        const content = original && aiTask.content ? stelleZitateHer(aiTask.content, original) : aiTask.content;
        const gerettet = { ...aiTask, content, name: layoutTask.name };
        return hinweis ? { ...gerettet, zuordnungsHinweis: hinweis } : gerettet;
    });

    if (hatVerlorenenText(aiTasks, verwendet)) {
        result.tasks = result.tasks.map(t => istLeeresFeld(t.content) ? { ...t, zuordnungsHinweis: HINWEIS_NICHT_ZUGEORDNET } : t);
    }

    return result;
}
