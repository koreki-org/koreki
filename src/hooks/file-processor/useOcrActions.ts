import { useCallback } from 'react';
import type { BatchFile, AppSettings, User, AiStatus, GeleseneArbeit } from '@/types';
import { alsAnfrageModus } from '@/lib/ai/app-mode';
import { erkenneArbeit } from '@/lib/ai/bilderkennung-arbeit';
import { eigenesLesemodell, wechseltModell } from '@/lib/ai/lesemodell';
import { meldeHinweis } from '@/lib/notify';
import { laufeStapel, type StapelSchritte } from './stapel-lauf';
import { darfKorrigieren } from './useCorrectionRun';
import { toErrorMessage, isAbortError, isRateLimitError } from '@/lib/error-message';
import { useBatchStore } from '@/hooks/store/useBatchStore';

/**
 * Texterkennung auf Zuruf.
 * 🔍
 *
 * Zwei Einstiege: alle ausgewaehlten Dateien im Stapel oder eine einzelne.
 * Beide fuehren denselben Weg — Bildquelle aufloesen (geschwaerzt, wenn
 * vorhanden), erkennen lassen, das Ergebnis den Aufgaben zuordnen.
 *
 * Der Abgleich mit `startExtraction` im Hauptteil: DORT laeuft die
 * Erstverarbeitung beim Hochladen, hier die nachtraegliche Erkennung, die die
 * Lehrkraft ausloest.
 */

/**
 * Was die Lehrkraft am fehlgeschlagenen Blatt liest.
 *
 * Eine Auslastung des KI-Servers ist kein Fehler der Arbeit — sie geht nach
 * einer Wartezeit von allein weg. Deshalb sagt die Meldung, was zu tun ist,
 * statt die technische Ursache zu nennen.
 *
 * Steht einmal hier, weil beide Einstiege (Stapel und Einzeldatei) sie
 * brauchen. Ausgeschrieben stand sie zweimal da — wer den Wortlaut oder die
 * Wartezeit angepasst haette, haette genau einen der beiden Wege erwischt.
 */
const alsBlattFehler = (err: unknown): string =>
    isRateLimitError(err)
        ? 'KI-Server ausgelastet — bitte ca. 30s warten und erneut starten.'
        : toErrorMessage(err);

export interface UseOcrActionsParams {
    setBatchFiles: React.Dispatch<React.SetStateAction<BatchFile[]>>;
    setCurrentProcessingIndex: React.Dispatch<React.SetStateAction<number>>;
    setIsLoadingBatch: React.Dispatch<React.SetStateAction<boolean>>;
    userData: User | null;
    settings: AppSettings;
    modelSolution: string;
    ocrStrategy?: string;
    /** Ordnet den erkannten Text den Aufgaben zu — geteilt mit der Erstverarbeitung. */
    internalProcessMapping: (
        index: number,
        textToMap: string,
        pageCount: number,
        costMultiplier?: number,
        sourceMetadata?: Partial<BatchFile>,
        signal?: AbortSignal
    ) => Promise<void>;
    /** Bewertet eine Arbeit — nur fuer den Ablauf „Automatisch“ (`useCorrectionRun`). */
    internalCorrectionPipeline: (i: number, arbeiten?: BatchFile[], force?: boolean, signal?: AbortSignal) => Promise<void>;
}

export function useOcrActions({
    setBatchFiles,
    setCurrentProcessingIndex,
    setIsLoadingBatch,
    userData,
    settings,
    modelSolution,
    ocrStrategy,
    internalProcessMapping,
    internalCorrectionPipeline
}: UseOcrActionsParams) {
    const lies = useCallback(async (arbeit: BatchFile, signal: AbortSignal): Promise<GeleseneArbeit> => {
        // Geschwaerzte Seiten vor der Datei; fehlt beides, eine klare Meldung (`bilderkennung-arbeit`).
        const ocrRes = await erkenneArbeit(arbeit, {
            appMode: alsAnfrageModus(userData?.appMode),
            settings,
            isComplex: ocrStrategy === 'handwriting',
            signal
        });
        return {
            text: ocrRes.text,
            pageCount: ocrRes.pageCount || arbeit.pageCount || 1,
            angaben: {
                previewDataUrls: ocrRes.previewDataUrls || arbeit.previewDataUrls,
                seitenTexte: ocrRes.seitenTexte,
                unvollstaendigeSeiten: ocrRes.unvollstaendigeSeiten,
                gelesenMit: eigenesLesemodell(settings)
            }
        };
    }, [userData, settings, ocrStrategy]);

    const ordneZu = useCallback((i: number, { text, pageCount, angaben }: GeleseneArbeit, signal: AbortSignal) =>
        internalProcessMapping(i, text, pageCount, 2 /* Faktor der Bilderkennung */, { ...angaben, gelesen: undefined }, signal),
    [internalProcessMapping]);

    const starteStapel = useCallback(async (arbeiten: BatchFile[], korrigiere?: StapelSchritte['korrigiere']) => {
        setIsLoadingBatch(true);
        const controller = new AbortController();
        useBatchStore.getState().registerBatchController(controller);
        const aendere = (i: number, felder: Partial<BatchFile>) =>
            setBatchFiles((prev: BatchFile[]) => prev.map((f, n) => (n === i ? { ...f, ...felder } : f)));

        try {
            const wartend = await laufeStapel(arbeiten, {
                lies,
                merke: (i, gelesen) => aendere(i, { gelesen }),
                ordneZu,
                melde: (i, err) => aendere(i, { status: 'error', error: alsBlattFehler(err) }),
                zeige: setCurrentProcessingIndex,
                korrigiere
            }, { erstAlleLesen: wechseltModell(settings), signal: controller.signal });
            if (wartend > 0) {
                meldeHinweis(`${wartend === 1 ? 'Eine Arbeit wartet' : `${wartend} Arbeiten warten`} auf dich: Dort fehlt vermutlich Text. Öffne sie, ergänze ihn und starte die Korrektur noch einmal.`);
            }
        } finally {
            setIsLoadingBatch(false);
            setCurrentProcessingIndex(-1);
            useBatchStore.getState().beendeLauf();
            useBatchStore.getState().clearBatchController();
        }
    }, [lies, ordneZu, settings, setBatchFiles, setCurrentProcessingIndex, setIsLoadingBatch]);

    const handleExtractOCR = useCallback((currentBatch: BatchFile[]) => starteStapel(currentBatch), [starteStapel]);

    /** Ablauf „Automatisch“: lesen, zuordnen und korrigieren in einem Durchgang. */
    const processAutomatisch = useCallback(async (aiStatus: AiStatus | null) => {
        if (!darfKorrigieren(aiStatus, modelSolution)) return;
        if (aiStatus?.ocrBrakeActive) return meldeHinweis(aiStatus.message || 'Die Bilderkennung ist derzeit gesperrt.');
        // Frisch aus dem Speicher: Nach „Erneut korrigieren“ ist der Stand im Abschluss veraltet.
        await starteStapel(useBatchStore.getState().batchFiles, (i, signal) => internalCorrectionPipeline(i, undefined, false, signal));
    }, [starteStapel, internalCorrectionPipeline, modelSolution]);

    /** Eine einzelne Arbeit (neu) erkennen. */
    const processSingleOCR = useCallback(async (i: number) => {
        const freshFiles = useBatchStore.getState().batchFiles;
        const currentFile = freshFiles[i];
        // Ohne Datei geht es weiter: geschwaerzte Seiten genuegen, sonst meldet `erkenneArbeit`, was fehlt.
        if (!currentFile) return;

        setIsLoadingBatch(true);
        setCurrentProcessingIndex(i);

        const controller = new AbortController();
        useBatchStore.getState().registerBatchController(controller);
        const signal = controller.signal;
        useBatchStore.getState().starteLauf('texterkennung', 1);

        try {
            // Reset state for this specific file to ocrDone: false, clear results/errors/grade
            setBatchFiles((prev: BatchFile[]) => {
                const next = [...prev];
                next[i] = { 
                    ...next[i], 
                    ocrDone: false,
                    gelesen: undefined,
                    status: 'pending',
                    result: null,
                    grade: undefined,
                    error: null
                };
                return next;
            });

            const gelesen = await lies(currentFile, signal);
            if (signal.aborted) return;
            await ordneZu(i, gelesen, signal);
        } catch (err) {
            if (isAbortError(err) || signal.aborted) {
                console.log(`OCR of file ${i} aborted by user`);
                setBatchFiles((prev: BatchFile[]) => {
                    const next = [...prev];
                    next[i] = { ...next[i], status: 'pending', error: null };
                    return next;
                });
                return;
            }
            setBatchFiles((prev: BatchFile[]) => {
                const next = [...prev];
                next[i] = { ...next[i], status: 'error', error: alsBlattFehler(err) };
                return next;
            });
        } finally {
            setIsLoadingBatch(false);
            setCurrentProcessingIndex(-1);
            useBatchStore.getState().beendeLauf();
            useBatchStore.getState().clearBatchController();
        }
    }, [lies, ordneZu, setBatchFiles, setCurrentProcessingIndex, setIsLoadingBatch]);

    return { handleExtractOCR, processAutomatisch, processSingleOCR };
}
