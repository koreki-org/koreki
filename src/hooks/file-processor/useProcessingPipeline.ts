import { useCallback } from 'react';
import { BatchFile, Task, AppSettings, User } from '../../types';
import { performAIRequest } from '../../lib/ai-logic';
import { applyRedactionsToPreviews } from '../../lib/privacy-utils';
import { runExtractionStrategy } from '../../lib/ai/extraction-logic';
import { extractTextFromFile, renderDocumentPages } from '../../lib/file-utils';
import { logger } from '../../lib/logger';
import { alsAnfrageModus } from '../../lib/ai/app-mode';
import { useCorrectionRun } from './useCorrectionRun';
import { useOcrActions } from './useOcrActions';
import { useLayoutExtraction } from './useLayoutExtraction';
import { useBatchStore } from '../store/useBatchStore';
import { useDashboardStore } from '../store/useDashboardStore';
import { toErrorMessage, isAbortError } from '../../lib/error-message';
import { mitTextBeilagen } from '../../lib/abgabe-buendeln';
import { verarbeiteNurText } from './moodle-nur-text';

/**
 * Der Ausschnitt des Batch-Zustands, den die Verarbeitung braucht.
 *
 * Bewusst nur diese vier: der Hook soll den Zustand fortschreiben, nicht ihn
 * kennen. Vorher stand hier `state: any` — damit war jeder Tippfehler in einem
 * dieser Namen erst zur Laufzeit sichtbar.
 */
interface ProcessingPipelineState {
    setBatchFiles: React.Dispatch<React.SetStateAction<BatchFile[]>>;
    setCurrentProcessingIndex: React.Dispatch<React.SetStateAction<number>>;
    setIsLoadingBatch: React.Dispatch<React.SetStateAction<boolean>>;
    setIsLoadingModel: React.Dispatch<React.SetStateAction<boolean>>;
    ocrStrategy?: string;
}

export const useProcessingPipeline = (
    state: ProcessingPipelineState,
    userData: User | null,
    settings: AppSettings,
    modelSolution: string,
    tasksLayout: Task[],
    setUserData: React.Dispatch<React.SetStateAction<User | null>>,
    expertProfileName?: string
) => {
    const { setBatchFiles, setCurrentProcessingIndex, setIsLoadingBatch, ocrStrategy } = state;
    
    /**
     * INDUSTRIAL UNIFICATION: Handles the mapping of extracted text to tasks,
     * credit deduction, and state updates. This centrally prevents logic drift.
     */
    const internalProcessMapping = useCallback(async (
        index: number, 
        textToMap: string, 
        pageCount: number, 
        costMultiplier: number = 1,
        sourceMetadata: Partial<BatchFile> = {},
        signal?: AbortSignal
    ) => {
        const text = mitTextBeilagen(textToMap, useBatchStore.getState().batchFiles[index]?.textBeilagen);
        // Struktur frisch aus dem Speicher: „Aus Moodle holen“ liest die Musterlösung ein und ordnet im selben Klick zu;
        // die aus dem Abschluss war dann leer, und die Zuordnung endete wortlos (07.12.2026, Test mit a, b, c).
        const aufgaben = useDashboardStore.getState().tasksLayout.length ? useDashboardStore.getState().tasksLayout : tasksLayout;
        if (!text) return;
        if (aufgaben.length === 0) throw new Error('Es gibt noch keine Aufgabenstruktur. Bitte zuerst die Musterlösung laden.');
        const cleanData = await performAIRequest('clean-and-map', {
            text,
            isInclusive: false,
            tasksLayout: aufgaben,
            pageCount,
            requestId: index // Scoped streaming
        }, alsAnfrageModus(userData?.appMode), settings, signal);

        if (cleanData?.tasks && cleanData.tasks.length > 0) {
            const structuredTasks = cleanData.tasks;

            setBatchFiles((prev: BatchFile[]) => {
                const next = [...prev];
                next[index] = { 
                    ...next[index], 
                    ...sourceMetadata,
                    fileText: text, 
                    tasks: structuredTasks, 
                    ocrDone: true, 
                    status: 'pending' // Let User review it first
                };
                return next;
            });
        } else {
            throw new Error("KI konnte keine Aufgaben im Text finden. Bitte erneut versuchen oder LLM-Anbieter prüfen.");
        }
    }, [userData, settings, tasksLayout, setUserData, setBatchFiles]);


    /**
     * Liest den Stapel ein. `items` ist IMMER die gesamte Liste — die Schleife gibt
     * ihre Platznummer weiter, eine Teilliste zeigte auf fremde Eintraege.
     * Gearbeitet wird nur an dem, was `pending` ist.
     *
     * Wichtig, seit Arbeiten ANGEHAENGT statt ersetzt werden (09.11.2026): Die alte
     * Bedingung liess jeden fertigen Eintrag OHNE Vorschau erneut durchlaufen —
     * das trifft JEDEN Moodle-Eintrag und jede Textdatei. Eine nachgereichte
     * Arbeit haette den ganzen Stapel erneut durch die KI geschickt.
     *
     * `auchFertige` (nach dem Wiederverbinden eines Imports) holt NUR fehlende Vorschauen
     * nach — sonst liefe eine offene Arbeit mit Text nebenbei in die KI (10.11.2026).
     * Hier genuegt der vordere Teil der Liste: angehaengt wird hinten.
     */
    const startExtraction = useCallback(async (items: BatchFile[], auchFertige = false) => {
        setIsLoadingBatch(true);
        const controller = new AbortController();
        useBatchStore.getState().registerBatchController(controller);
        const signal = controller.signal;

        try {
            for (let i = 0; i < items.length; i++) {
                if (signal.aborted) break;
                const nurVorschauFehlt = auchFertige && !!items[i].files?.length && !items[i].previewDataUrls?.length;
                if (auchFertige ? !nurVorschauFehlt : items[i].status !== 'pending') continue;
                setCurrentProcessingIndex(i);
                
                // Nur Text (Moodle): Zeichnungen lesen, dann zuordnen, sofern die Aufgaben nicht schon feststehen.
                const current = items[i];
                if (!current.files?.length && current.fileText) {
                    await verarbeiteNurText(i, current, signal, { appMode: alsAnfrageModus(userData?.appMode), settings, isComplex: ocrStrategy === 'handwriting', mapping: internalProcessMapping, setBatchFiles });
                    continue;
                }

                const mainFile = items[i].files?.[0];
                if (!mainFile) continue;

                try {
                    const isScan = items[i].documentType === 'scanned';
                    let text = '';
                    let pageCount = items[i].pageCount || 1;
                    let documentType = items[i].documentType;
                    let previewDataUrls = items[i].previewDataUrls;

                    if (isScan) {
                        // INDUSTRIAL PERFORMANCE FIX: Bypassing runExtractionStrategy which executes heavy Mistral LLM OCR.
                        // For batch split & upload, we only need fast visual PDF previews via pdf.js to show the user the queue.
                        const fastRes = await extractTextFromFile(mainFile, true, items[i].pageRange, { skipPreview: false });
                        pageCount = fastRes.pageCount;
                        previewDataUrls = fastRes.previewDataUrls;
                    } else {
                        const res = await runExtractionStrategy(mainFile, {
                            isScan: false,
                            needsPreview: true,
                            appMode: alsAnfrageModus(userData?.appMode),
                            settings,
                            pageRange: items[i].pageRange,
                            isComplex: ocrStrategy === 'handwriting',
                            signal
                        });
                        text = res.text;
                        pageCount = res.pageCount;
                        documentType = res.documentType;
                        previewDataUrls = res.previewDataUrls;
                    }

                    if (signal.aborted) break;

                    let redactedDataUrls = items[i].redactedDataUrls;
                    let redactionRects = items[i].redactionRects;
                    let isRedacted = items[i].isRedacted;
                    
                    if (redactionRects && Object.keys(redactionRects).length > 0) {
                        // Deckt zwei Fälle ab: das Wiederherstellen nach einem
                        // .koreki-Import UND vorgemerkte Rechtecke aus einer
                        // Sammel-Übertragung, die mangels Vorschaubildern noch
                        // nicht aufgetragen werden konnten.
                        //
                        // 🏮 Der `.koreki`-Export enthält bewusst nur die
                        // Koordinaten, nicht die geschwärzten Bilder. Ohne
                        // Seitenbilder ließen sich die Balken nie auftragen —
                        // bei Bild-Uploads (JPG/PNG) liefert extractTextFromFile
                        // grundsätzlich keine. Deshalb werden sie hier notfalls
                        // selbst gerendert.
                        let basis = previewDataUrls;
                        if (!basis?.length) {
                            try {
                                basis = await renderDocumentPages(mainFile, items[i].pageRange);
                                previewDataUrls = basis;
                            } catch (err) {
                                logger.warn("Seitenbilder für Schwärzung nicht renderbar", { message: String(err) });
                            }
                        }

                        try {
                            if (basis?.length) {
                                redactedDataUrls = await applyRedactionsToPreviews(basis, redactionRects);
                                isRedacted = true;
                            } else {
                                // 🏮 Niemals als geschwärzt ausweisen, ohne dass ein
                                // anonymisierter Abzug existiert: resolveOCRSource
                                // fiele auf das ORIGINAL zurück, während die Liste
                                // ein grünes GESCHWÄRZT zeigte. Lieber sichtbar
                                // ungeschützt — dann greift die Datenschutz-Warnung
                                // vor dem Absenden.
                                isRedacted = false;
                                redactedDataUrls = undefined;
                            }
                        } catch (err) {
                            console.error("Failed to re-apply redactions", err);
                            isRedacted = false;
                            redactedDataUrls = undefined;
                        }
                    }

                    if (signal.aborted) break;

                    if (documentType === 'scanned' || isScan) {
                        // For scans, we only update metadata and wait for manual OCR
                        setBatchFiles((prev: BatchFile[]) => {
                            const next = [...prev];
                            next[i] = { 
                                ...next[i], 
                                pageCount, 
                                previewDataUrls, 
                                redactedDataUrls, 
                                redactionRects, 
                                isRedacted, 
                                ocrDone: next[i].ocrDone || false 
                            };
                            return next;
                        });
                    } else {
                        // 🏗️ Step 2: Unified Mapping & State Update (Digital Path)
                        // Trigger mapping only if text is not already present
                        if (!items[i].fileText) {
                            await internalProcessMapping(
                                i, 
                                text, 
                                pageCount, 
                                1, // Multiplier for digital
                                { 
                                    pageCount, 
                                    previewDataUrls, 
                                    redactedDataUrls, 
                                    redactionRects, 
                                    isRedacted 
                                },
                                signal
                            );
                        } else {
                            // Just update metadata if text was already there
                            setBatchFiles((prev: BatchFile[]) => {
                                const next = [...prev];
                                next[i] = { 
                                    ...next[i], 
                                    pageCount, 
                                    previewDataUrls, 
                                    redactedDataUrls, 
                                    redactionRects, 
                                    isRedacted, 
                                    ocrDone: true 
                                };
                                return next;
                            });
                        }
                    }
                } catch (err) {
                    if (isAbortError(err) || signal.aborted) {
                        console.log("Extraction aborted by user");
                        break;
                    }
                    console.error("Extraction error", err);
                    // Ensure the UI shows the error instead of defaulting to [unbeantwortet]
                    setBatchFiles((prev: BatchFile[]) => {
                        const next = [...prev];
                        next[i] = {
                            ...next[i],
                            status: 'error',
                            error: toErrorMessage(err, "Fehler bei der Verarbeitung. Bitte erneut versuchen.")
                        };
                        return next;
                    });
                }
            }
        } finally {
            setIsLoadingBatch(false);
            setCurrentProcessingIndex(-1);
            useBatchStore.getState().clearBatchController();
        }
    }, [userData, settings, tasksLayout, setUserData, setBatchFiles, setCurrentProcessingIndex, setIsLoadingBatch, ocrStrategy, internalProcessMapping]);

    const { internalCorrectionPipeline, processBatch, processSingleFile } = useCorrectionRun({
        setBatchFiles, setCurrentProcessingIndex, setIsLoadingBatch, setUserData,
        userData, settings, modelSolution, tasksLayout, ocrStrategy, expertProfileName
    });

    const { handleExtractOCR, processAutomatisch, processSingleOCR } = useOcrActions({
        setBatchFiles, setCurrentProcessingIndex, setIsLoadingBatch, userData, settings,
        modelSolution, ocrStrategy, internalProcessMapping, internalCorrectionPipeline
    });

    const { cleanAndExtractLayout } = useLayoutExtraction({
        userData,
        setIsLoadingModel: state.setIsLoadingModel
    });

    return { startExtraction, handleExtractOCR, processBatch, processAutomatisch, processSingleFile, processSingleOCR, cleanAndExtractLayout };
};
