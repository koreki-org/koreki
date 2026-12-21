import React from 'react';
import { AppSettings, Task } from '../types';
import { performAIRequest } from '../lib/ai/ai-orchestrator';
import { useDashboardStore } from './store/useDashboardStore';
import { zweitmeinungsBezug } from '../lib/zweitmeinung-bezug';

/**
 * Zustand der KI-Zweitmeinung.
 * 🧠
 *
 * Am 08.09.2026 aus `BatchTaskAnalysisCard` herausgeloest, zusammen mit dem
 * Erfahrungsschatz-Teil (`useTaskReviewActions`). Beide muessen genau EINMAL
 * oberhalb der Aufgabenliste aufgerufen werden, damit die Zelle je Aufgabe eine
 * duenne Komponente bleiben kann.
 *
 * Bewusst ein eigener Hook und nicht Teil von `useTaskReviewActions`: Die
 * Zweitmeinung teilt mit dem Anlernen des Erfahrungsschatzes keinen Zustand —
 * sie liest nur dieselbe Aufgabe. Zusammen waeren es 332 Zeilen gegen eine
 * Grenze von 300.
 */

/** Die Aufgabe, zu der gerade eine Zweitmeinung eingeholt wird. */
export interface ZweitmeinungsAufgabe {
    name: string;
    studentText: string;
    maxPoints: number;
    currentPoints: number;
    currentFeedback: string;
}

interface SecondOpinionParams {
    idx: number;
    settings?: AppSettings;
    tasksLayout: Task[];
    /** `UNSET` ist kein Betriebsmodus, den der Orchestrator kennt — dann `undefined`. */
    appMode: 'PURE' | 'STANDARD' | 'TRIAL' | undefined;
    handleReviewPointChange: (idx: number, name: string, pts: number, kulanz?: boolean) => void;
    handleReviewFeedbackChange: (idx: number, name: string, fb: string) => void;
    handleReviewPointAndFeedbackChange?: (idx: number, name: string, pts: number, fb: string) => void;
}

export function useSecondOpinion({
    idx,
    settings,
    tasksLayout,
    appMode,
    handleReviewPointChange,
    handleReviewFeedbackChange,
    handleReviewPointAndFeedbackChange
}: SecondOpinionParams) {
    const [showSecondOpinionDrawer, setShowSecondOpinionDrawer] = React.useState(false);
    const [activeDoubleCheckTask, setActiveDoubleCheckTask] = React.useState<ZweitmeinungsAufgabe | null>(null);
    const rahmen = useDashboardStore(s => s.modelSolutionContext);

    const handleApplySecondOpinion = (points: number, feedback: string) => {
        if (!activeDoubleCheckTask) return;
        if (handleReviewPointAndFeedbackChange) {
            handleReviewPointAndFeedbackChange(idx, activeDoubleCheckTask.name, points, feedback);
        } else {
            // Die Zweitmeinung zu uebernehmen ist keine Kulanz (s. `mitNeuenPunkten`).
            handleReviewPointChange(idx, activeDoubleCheckTask.name, points, false);
            handleReviewFeedbackChange(idx, activeDoubleCheckTask.name, feedback);
        }
    };

    const handleSubmitSecondOpinion = async (doubt: string, chatHistory?: unknown[]) => {
        if (!activeDoubleCheckTask) return;
        const sIdx = tasksLayout.findIndex(t => t.name === activeDoubleCheckTask.name);
        /*
         * Die Musterloesung DIESER Aufgabe geht mit (01.12.2026, Andreas).
         *
         * Bis dahin las diese Stelle `instructions` und `sampleSolution` — Felder,
         * die es an `Task` nicht gibt (FUND 08.09.2026). Die Zweitmeinung urteilte
         * also immer ohne Erwartungshorizont ("Keine Angabe"). Die Musterloesung
         * der Aufgabe steht in `content`, so wie sie in der Einrichtung unter der
         * Aufgabe angezeigt wird. Eine eigene Aufgabenstellung gibt es am Layout
         * nicht; sie steht, wo vorhanden, im Musterloesungs-Abschnitt mit drin.
         *
         * Seit dem 21.12.2026 kommen gemeinsamer Rahmen, Stamm und Kriterien dazu
         * — derselbe Massstab wie bei der Korrektur, siehe `zweitmeinung-bezug.ts`.
         */
        const eintrag: Task | undefined = sIdx !== -1 ? tasksLayout[sIdx] : undefined;

        return await performAIRequest(
            'second-opinion',
            {
                taskName: activeDoubleCheckTask.name,
                studentText: activeDoubleCheckTask.studentText,
                currentPoints: activeDoubleCheckTask.currentPoints,
                maxPoints: activeDoubleCheckTask.maxPoints,
                currentFeedback: activeDoubleCheckTask.currentFeedback,
                teacherDoubt: doubt,
                sampleSolution: zweitmeinungsBezug(eintrag, rahmen),
                chatHistory
            },
            appMode,
            settings || ({} as AppSettings)
        );
    };

    return {
        showSecondOpinionDrawer, setShowSecondOpinionDrawer,
        activeDoubleCheckTask, setActiveDoubleCheckTask,
        handleApplySecondOpinion, handleSubmitSecondOpinion
    };
}
