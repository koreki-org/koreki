import { useCallback } from 'react';
import type { BatchFile, Task, AppSettings, User, AiStatus, AITask, GradingMemoryCase } from '@/types';
import { performAIRequest } from '@/lib/ai/ai-orchestrator';
import { alsAnfrageModus } from '@/lib/ai/app-mode';
import { calculateGrade } from '@/lib/logic';
import { parseCorrectionResult } from '@/lib/ai/ai-orchestrator';
import { resolveOCRSource } from '@/lib/privacy-utils';
import { promisePool } from '@/lib/ai/promise-pool';
import { toErrorMessage, isAbortError, isRateLimitError } from '@/lib/error-message';
import { logger } from '@/lib/logger';
import { splitTextByTasks } from '@/lib/task-utils';
import { layoutFuerKorrektur } from '@/lib/rechengraph-schalter';
import { baueSchuelertext } from '@/lib/schuelertext';
import { mitVerlustHinweis } from '@/lib/nicht-zugeordnet';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { ensureActiveGradingMemorySynced } from '@/lib/grading-memory-sync';
import { meldeHinweis } from '@/lib/notify';
import { erzeugeBewertungsEintraege, erzeugeFehlerEintrag } from '@/lib/ai-protocol';
import { mitFestenImErgebnis, ohneFeste } from '@/lib/moodle/moodle-feste-aufgaben';

/**
 * Der Korrektur-Lauf.
 * ✍️
 *
 * Nimmt die aufbereiteten Texte und laesst sie bewerten — einzeln oder als
 * Stapel. Jede Datei laeuft fuer sich: ein Fehlschlag bei Schuelerin 3 darf
 * Schueler 4 nicht verhindern, und ein Abbruch durch die Lehrkraft setzt die
 * betroffene Datei zurueck auf "wartet" statt sie rot zu faerben.
 *
 * Herausgezogen aus `useProcessingPipeline`, wo Texterkennung und Korrektur in
 * einer Datei lagen.
 */

/** Gemeinsame Vorbedingung jedes Korrekturlaufs; sagt der Lehrkraft, was fehlt. */
export function darfKorrigieren(aiStatus: AiStatus | null | undefined, modelSolution: string): boolean {
    if (aiStatus?.correctionBrakeActive) meldeHinweis(aiStatus.message || 'Die KI-Korrektur ist derzeit gesperrt.');
    else if (!modelSolution) meldeHinweis("Bitte zuerst Musterlösung hochladen.");
    else return true;
    return false;
}

export interface UseCorrectionRunParams {
    setBatchFiles: React.Dispatch<React.SetStateAction<BatchFile[]>>;
    setCurrentProcessingIndex: React.Dispatch<React.SetStateAction<number>>;
    setIsLoadingBatch: React.Dispatch<React.SetStateAction<boolean>>;
    setUserData: React.Dispatch<React.SetStateAction<User | null>>;
    userData: User | null;
    settings: AppSettings;
    modelSolution: string;
    tasksLayout: Task[];
    ocrStrategy?: string;
    expertProfileName?: string;
}

export function useCorrectionRun({
    setBatchFiles,
    setCurrentProcessingIndex,
    setIsLoadingBatch,
    setUserData,
    userData,
    settings,
    modelSolution,
    tasksLayout,
    ocrStrategy,
    expertProfileName
}: UseCorrectionRunParams) {
    const internalCorrectionPipeline = useCallback(async (i: number, freshFiles?: BatchFile[], force: boolean = false, signal?: AbortSignal) => {
        const files = freshFiles || useBatchStore.getState().batchFiles;
        const currentFile = files[i];

        if (!currentFile || (!force && currentFile.status === 'done') || !currentFile.selected) {
            return;
        }

        if (signal?.aborted) return;

        setCurrentProcessingIndex(i);

        try {
            // --- STAGE 15 INDUSTRIAL RECOVERY: Ensure studentText is never empty ---
            // Bugfix: When re-scanning a 'done' item, the user's edits are stored in result.tasks, not currentFile.tasks.
            // Feste Aufgaben aus Moodle gehen nie an die KI — sie stehen nach einem Lauf mit im Ergebnis.
            const activeTasks = ohneFeste((currentFile.status === 'done' && currentFile.result?.tasks?.length)
                ? currentFile.result.tasks
                : currentFile.tasks ?? []);

            const sectionText = activeTasks && activeTasks.length > 0
                ? baueSchuelertext(activeTasks)
                : '';
            
            const finalStudentText = sectionText.trim().length > 0 
                ? sectionText 
                : (currentFile.fileText || '');

            if (!finalStudentText.trim()) {
                throw new Error("Fehler: Kein Schülertext für die Korrektur gefunden.");
            }

            // --- SYNC ACTIVE GRADING MEMORY SYNCHRONOUSLY BEFORE PROMPT COMPILATION ---
            await ensureActiveGradingMemorySynced();

            const startTime = performance.now();
            let gradingMemoryCases: GradingMemoryCase[] | undefined = undefined;
            try {
                const storedCases = localStorage.getItem('koreki_active_grading_memory_cases');
                if (storedCases) {
                    gradingMemoryCases = JSON.parse(storedCases);
                }
            } catch (e) {
                // Nicht verschweigen: Ohne den Erfahrungsschatz korrigiert das
                // Modell nach einem anderen Massstab als dem, den die Lehrkraft
                // eingestellt hat — und merkt es niemand.
                console.error('Erfahrungsschatz konnte nicht gelesen werden — die Korrektur läuft ohne ihn.', e);
            }

            if (signal?.aborted) return;

            const data = await performAIRequest('correction', {
                modelSolution,
                studentText: finalStudentText,
                // Abgeschaltete Rechengraphen gehen gar nicht erst mit (s. `rechengraph-schalter.ts`).
                tasksLayout: layoutFuerKorrektur(tasksLayout),
                documentType: currentFile.documentType || 'typed',
                pageCount: currentFile.pageCount || 1,
                isCorrection: true,
                requestId: i, // Scoped streaming
                expertProfileName,
                isComplex: ocrStrategy === 'handwriting',
                gradingMemory: gradingMemoryCases,
                fehlversuche: currentFile.fehlversuche
            }, alsAnfrageModus(userData?.appMode), settings, signal);

            if (signal?.aborted) return;
            const duration = performance.now() - startTime;

            // --- POPULATE student answer content in correction results from pre-correction tasks ---
            if (data && Array.isArray(data.tasks)) {
                const cleanLayout = tasksLayout.map(t => ({ ...t, content: undefined }));
                const rawSplit = splitTextByTasks(currentFile.fileText || "", cleanLayout);

                data.tasks = data.tasks.map((task: AITask) => {
                    const preTask = currentFile.tasks?.find(t => t.name === task.name || t.name?.toLowerCase() === task.name?.toLowerCase());
                    let fallbackContent = '';
                    if (preTask && preTask.content) {
                        fallbackContent = preTask.content;
                    } else {
                        const lIdx = tasksLayout.findIndex(t => t.name === task.name || t.name?.toLowerCase() === task.name?.toLowerCase());
                        if (lIdx !== -1) {
                            fallbackContent = rawSplit[lIdx] || '';
                        }
                    }
                    return mitVerlustHinweis({
                        ...task,
                        content: task.content || fallbackContent
                    }, activeTasks.find(t => t.name === task.name));
                });
            }

            if (signal?.aborted) return;

            // Was Moodle bewertet hat, kommt erst jetzt dazu; Prozent und Note gelten für den ganzen Test.
            // Ins Protokoll unten geht nur, was die KI bewertet hat (`data`).
            const ergebnis = mitFestenImErgebnis(data, currentFile.moodle?.feste);
            setBatchFiles((prev: BatchFile[]) => {
                const next = [...prev];
                next[i] = {
                    ...next[i],
                    status: 'done',
                    result: ergebnis,
                    grade: calculateGrade(ergebnis.overallMatchPercentage),
                    inferenceDuration: duration,
                    error: null, // Clear previous errors on success
                    // Neue Vorschlaege: Was die Lehrkraft geprueft hat, ist nicht mehr da.
                    geprueft: undefined
                };
                return next;
            });

            // Protokoll (Art. 12 KI-VO): der Lauf wird festgehalten, sobald er
            // abgeschlossen ist — automatisch, nicht auf Knopfdruck.
            if (data && Array.isArray(data.tasks)) {
                useBatchStore.getState().protokollAnhaengen(
                    erzeugeBewertungsEintraege(i + 1, data.tasks, settings, duration, currentFile.gelesenMit)
                );
            }
            // Neue Ergebnisse, alte Bestaetigung ungueltig: die Lehrkraft hat
            // diese Bewertung noch nicht gesehen.
            useBatchStore.getState().setBewertungenBestaetigt(false);

            if (userData?.appMode !== 'PURE') {
                setUserData(u => u ? { ...u, credits: Math.max(0, u.credits - (currentFile.pageCount || 1)) } : null);
            }
        } catch (err) {
            if (isAbortError(err) || signal?.aborted) {
                console.log(`Correction of file ${i} aborted by user`);
                setBatchFiles((prev: BatchFile[]) => {
                    const next = [...prev];
                    next[i] = { ...next[i], status: 'pending', error: null };
                    return next;
                });
                return;
            }
            setBatchFiles((prev: BatchFile[]) => {
                const next = [...prev];
                // Naechster Versuch mit anderem Startwert — siehe `startwertFuer`.
                next[i] = { ...next[i], status: 'error', error: toErrorMessage(err), fehlversuche: (next[i].fehlversuche ?? 0) + 1 };
                return next;
            });
            // Fehlschlaege gehoeren ins Protokoll: gehaeuft sind sie das
            // Risikosignal aus Art. 12 Abs. 2 lit. a.
            useBatchStore.getState().protokollAnhaengen(
                [erzeugeFehlerEintrag(i + 1, settings, toErrorMessage(err))]
            );
        }
    }, [modelSolution, tasksLayout, userData, settings, setUserData, setBatchFiles, setCurrentProcessingIndex, ocrStrategy, expertProfileName]);

    const processBatch = useCallback(async (aiStatus: AiStatus | null) => {
        // INDUSTRIAL FIX: Get FRESH state to prevent closure staleness on auto-start
        const freshFiles = useBatchStore.getState().batchFiles;

        if (!darfKorrigieren(aiStatus, modelSolution)) return;
        setIsLoadingBatch(true);

        const controller = new AbortController();
        useBatchStore.getState().registerBatchController(controller);
        const signal = controller.signal;

        // Dieselbe Auswahl, die `internalCorrectionPipeline` ohne `force` trifft —
        // nur so stimmt der Zaehler „Arbeit x von y“.
        const indices = freshFiles
            .map((_, i) => i)
            .filter(i => freshFiles[i].selected && freshFiles[i].status !== 'done');
        const { starteLauf, blattFertig, beendeLauf } = useBatchStore.getState();
        starteLauf('korrektur', indices.length);

        try {
            await promisePool(indices, 1, async (i: number) => {
                if (signal.aborted) return;
                const start = performance.now();
                await internalCorrectionPipeline(i, freshFiles, false, signal);
                if (signal.aborted) return;
                const erfolgreich = useBatchStore.getState().batchFiles[i]?.status === 'done';
                blattFertig(erfolgreich ? performance.now() - start : undefined);
            });
        } finally {
            setIsLoadingBatch(false);
            setCurrentProcessingIndex(-1);
            beendeLauf();
            useBatchStore.getState().clearBatchController();
        }
    }, [internalCorrectionPipeline, setIsLoadingBatch, setCurrentProcessingIndex, modelSolution]);

    const processSingleFile = useCallback(async (i: number, aiStatus?: AiStatus | null) => {
        if (!darfKorrigieren(aiStatus, modelSolution)) return;

        setIsLoadingBatch(true);
        const controller = new AbortController();
        useBatchStore.getState().registerBatchController(controller);
        const signal = controller.signal;

        useBatchStore.getState().starteLauf('korrektur', 1);

        try {
            setBatchFiles((prev: BatchFile[]) => {
                const next = [...prev];
                next[i] = { ...next[i], status: 'pending', error: null };
                return next;
            });
            await internalCorrectionPipeline(i, undefined, true, signal);
        } finally {
            setIsLoadingBatch(false);
            setCurrentProcessingIndex(-1);
            useBatchStore.getState().beendeLauf();
            useBatchStore.getState().clearBatchController();
        }
    }, [internalCorrectionPipeline, setIsLoadingBatch, setCurrentProcessingIndex, modelSolution, setBatchFiles]);

    return { internalCorrectionPipeline, processBatch, processSingleFile };
}
