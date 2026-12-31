import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { BatchFile, Task, AppSettings } from '../types';
import { groupTasksByMain } from '../lib/task-utils';
import { layoutMitFesten } from '../lib/moodle/moodle-feste-aufgaben';
import { reiterNachWechsel } from '../lib/aufgaben-reiter';
import { mitNeuenPunkten } from '../lib/kulanz';
import { useBatchState } from './file-processor/useBatchState';
import { useBatchStore } from './store/useBatchStore';
import { useIstAutomatisch } from './store/useAblaufStore';
import { zeigtBildNebenText } from '../lib/bild-neben-text';
import { isLocalInstance } from '../lib/env-context';
import { apiClient } from '@/lib/api-client';
import { istVollstaendigGeschwaerzt } from '@/lib/privacy-utils';
import { datenzielBestaetigung } from '@/lib/datenziel-hinweis';

/**
 * Vorschau-Adressen hochgeladener Bilder — je Datei EINE, gemerkt an der Datei
 * selbst, nicht an ihrer Position in der Liste (sonst zeigte Position 0 nach
 * einem Austausch der Arbeiten das alte Bild). Modulweit, weil die Ansicht beim
 * Wechsel zwischen „Alle Arbeiten“ und einer Arbeit neu aufgebaut wird.
 *
 * Die Adressen beginnen mit `blob:` — die CSP muss das fuer Bilder erlauben
 * (`img-src`, Waechter: `tests/unit/csp-blob-vorschau.test.ts`).
 */
const vorschauUrls = new Map<File, string>();

/**
 * Industrial Batch Status Hook (Stage 11)
 * 📊🛡️🏛️
 * Encapsulates batch-wide metrics (Credits, Pending Counts), 
 * UI states (expanded, mobile view), and privacy confirmation orchestration.
 */
export const useBatchStatus = (
    batchFiles: BatchFile[],
    tasksLayout: Task[] = [],
    onExtractOCR: () => void,
    onProcess: () => void,
    onUpdateText: (idx: number, text: string, tasks?: Task[]) => void,
    settings?: AppSettings,
    onResetResults?: () => void
) => {
    // --- UI Visibility States ---
    const expandedIdx = useBatchStore(s => s.aufgeklappteArbeit);
    const setExpandedIdx = useBatchStore(s => s.setAufgeklappteArbeit);
    // Ohne eigene Wahl: im Ablauf „Automatisch“ die Handschrift, sonst der erkannte Text.
    const automatisch = useIstAutomatisch();
    const [scanGewaehlt, setScanGewaehlt] = useState<Record<number, boolean>>({});
    const zeigtScan = (idx: number, item: BatchFile) => scanGewaehlt[idx] ?? (automatisch && zeigtBildNebenText(item));
    const schalteScan = (idx: number) => setScanGewaehlt(prev => ({ ...prev, [idx]: !zeigtScan(idx, batchFiles[idx]) }));
    const [showConfirm, setShowConfirm] = useState<'ocr' | 'process' | 'reset' | null>(null);
    const [mobileViewMode, setMobileViewMode] = useState<'text' | 'image'>('image');
    const [activeGroupName, setActiveGroupName] = useState<string>("");
    const [showAnalytics, setShowAnalytics] = useState<boolean>(false);
    const [showDigitalSlips, setShowDigitalSlips] = useState<boolean>(false);
    
    // --- Global State Interop ---
    const { ocrStrategy, setOcrStrategy } = useBatchState();

    // Freigegeben wird eine Adresse erst, wenn ihre Datei die Liste verlassen hat.
    // Bis zum 18.11.2026 hing das Aufraeumen an der Adressliste selbst: Jede neue
    // Adresse gab alle vorigen frei, sodass nur das LETZTE Foto eines Uploads eine
    // Vorschau haette zeigen koennen. Aufraeumen beim Abbau der Ansicht ginge
    // ebenso schief — die Ansicht wird beim Blaettern neu aufgebaut.
    useEffect(() => {
        const vorhanden = new Set(batchFiles.flatMap(f => f.files ?? []));
        vorschauUrls.forEach((url, datei) => {
            if (vorhanden.has(datei)) return;
            URL.revokeObjectURL(url);
            vorschauUrls.delete(datei);
        });
    }, [batchFiles]);

    // --- Derived Metrics (Arithmetical Precision) ---
    const metrics = useMemo(() => {
        const totalPendingCredits = batchFiles
            .filter(f => f.status !== 'done' && f.selected !== false)
            .reduce((acc, f) => acc + (f.pageCount || 1), 0);
        
        const totalPossibleCredits = batchFiles
            .filter(f => f.selected !== false)
            .reduce((acc, f) => acc + (f.pageCount || 1), 0);

        const ocrCreditsRequired = batchFiles
            .filter(f => f.documentType === 'scanned' && !f.ocrDone && f.selected !== false)
            .reduce((acc, f) => acc + (f.pageCount || 1), 0);
        
        const pendingCount = batchFiles.filter(f => f.status !== 'done' && f.selected !== false).length;
        const totalCount = batchFiles.length;
        const hasFinishedFiles = batchFiles.some(f => f.status === 'done');
        // Auch eine Arbeit, bei der einzelne Blätter keinen Balken tragen, zählt — siehe istVollstaendigGeschwaerzt.
        const unredactedScansCount = batchFiles.filter(f => !istVollstaendigGeschwaerzt(f) && f.selected !== false).length;
        const hasPendingOcr = batchFiles.some(f => f.documentType === 'scanned' && !f.ocrDone && f.selected !== false);
        
        return { totalPendingCredits, totalPossibleCredits, ocrCreditsRequired, pendingCount, totalCount, hasFinishedFiles, unredactedScansCount, hasPendingOcr };
    }, [batchFiles]);

    // --- Task Grouping Logic ---
    // Mit den festen Aufgaben aus Moodle: Sie bekommen Reiter wie alle anderen (`moodle-feste-aufgaben.ts`).
    const groupedTasks = useMemo(() => groupTasksByMain(layoutMitFesten(tasksLayout, batchFiles)), [tasksLayout, batchFiles]);
    const groupNames = Object.keys(groupedTasks);

    // Neue Arbeit -> erster Reiter, ausser die Stecknadel haelt ihn fest (s. `aufgaben-reiter.ts`).
    const aufgabeBehalten = useBatchStore(s => s.aufgabeBehalten);
    const vorigeArbeit = useRef(expandedIdx);
    useEffect(() => {
        const arbeitGewechselt = vorigeArbeit.current !== expandedIdx;
        vorigeArbeit.current = expandedIdx;
        const naechster = reiterNachWechsel({ aktiv: activeGroupName, namen: groupNames, arbeitGewechselt, behalten: aufgabeBehalten });
        if (naechster !== activeGroupName) setActiveGroupName(naechster);
    }, [groupNames, activeGroupName, expandedIdx, aufgabeBehalten]);

    // --- STAGE 11: MOBILE AUTO-SWITCH ON OCR OR CORRECTION COMPLETE ---
    const [lastKnownStatus, setLastKnownStatus] = useState<Record<number, { ocr: boolean, done: boolean }>>({});
    useEffect(() => {
        batchFiles.forEach((file, idx) => {
            const prevState = lastKnownStatus[idx] || { ocr: false, done: false };
            const isDone = file.status === 'done';

            if (file.ocrDone && !prevState.ocr) {
                // This file just finished OCR! -> Show Text Verifier
                setMobileViewMode('text');
                setLastKnownStatus(prev => ({ ...prev, [idx]: { ...prevState, ocr: true } }));
            } else if (isDone && !prevState.done) {
                // This file just finished Correction! -> Show Grading (Korrektur)
                setMobileViewMode('image');
                setLastKnownStatus(prev => ({ ...prev, [idx]: { ...prevState, done: true } }));
            } else if (!file.ocrDone && prevState.ocr) {
                setLastKnownStatus(prev => ({ ...prev, [idx]: { ...prevState, ocr: false } }));
            } else if (!isDone && prevState.done) {
                setLastKnownStatus(prev => ({ ...prev, [idx]: { ...prevState, done: false } }));
            }
        });
    }, [batchFiles, lastKnownStatus]);

    // --- Privacy Confirmation Logic ---
    // --- Privacy Confirmation Logic (Dynamic & Concrete) ---
    const CONFIRM_TEXT = useMemo(() => {
        if (showConfirm === 'reset') {
            return "Möchten Sie die bereits korrigierten Aufgaben wirklich zurücksetzen? Die bisherigen Bewertungen und manuellen Änderungen gehen dabei verloren.";
        }
        return datenzielBestaetigung(settings);
    }, [settings, showConfirm]);

    const handleConfirmAction = useCallback(async () => {
        const action = showConfirm === 'ocr' ? 'OCR Start' : showConfirm === 'reset' ? 'Reset Results'
            : metrics.hasPendingOcr ? 'OCR and Correction Batch Start' : 'Correction Batch Start';

        // --- INDUSTRIAL BYPASS: No central logging for local instances ---
        if (!isLocalInstance() && showConfirm !== 'reset') {
            try {
                await apiClient.fetch('/api/privacy/log', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action, confirmedText: CONFIRM_TEXT })
                });
            } catch (err) {
                console.error('Failed to log privacy confirmation:', err);
            }
        }

        if (showConfirm === 'ocr') {
            onExtractOCR();
        }
        if (showConfirm === 'process') {
            onProcess();
        }
        if (showConfirm === 'reset' && onResetResults) {
            onResetResults();
            
            // Auto-Start Correction after Reset
            setTimeout(() => {
                onProcess();
            }, 100);
        }
        setShowConfirm(null);
    }, [showConfirm, onExtractOCR, onProcess, onResetResults, CONFIRM_TEXT, metrics.hasPendingOcr]);

    // --- Review Handlers ---
    // `kulanz` setzt den Kulanz-Schalter; ohne Angabe bleibt er (s. `mitNeuenPunkten`).
    const handleReviewPointChange = useCallback((idx: number, taskName: string, points: number, kulanz?: boolean) => {
        const item = batchFiles[idx];
        // Ohne Aufgabenliste gibt es nichts zu aendern — `tasks` ist optional,
        // weil eine Analyse ohne erkannte Aufgaben zurueckkommen kann.
        if (!item?.result?.tasks) return;
        const newTasks = item.result.tasks.map(t =>
            t.name === taskName ? mitNeuenPunkten(t, points, kulanz) : t
        );
        onUpdateText(idx, item.fileText || '', newTasks);
    }, [batchFiles, onUpdateText]);

    const handleReviewFeedbackChange = useCallback((idx: number, taskName: string, feedback: string) => {
        const item = batchFiles[idx];
        if (!item?.result?.tasks) return;
        const newTasks = item.result.tasks.map(t =>
            t.name === taskName ? { ...t, feedback } : t
        );
        onUpdateText(idx, item.fileText || '', newTasks);
    }, [batchFiles, onUpdateText]);

    const handleReviewPointAndFeedbackChange = useCallback((idx: number, taskName: string, points: number, feedback: string) => {
        const item = batchFiles[idx];
        if (!item?.result?.tasks) return;
        const newTasks = item.result.tasks.map(t =>
            t.name === taskName ? { ...mitNeuenPunkten(t, points, false), feedback } : t
        );
        onUpdateText(idx, item.fileText || '', newTasks);
    }, [batchFiles, onUpdateText]);

    const getPreviewUrl = useCallback((_idx: number, item: BatchFile) => {
        if (item.redactedDataUrls && item.redactedDataUrls.length > 0) return item.redactedDataUrls[0];
        if (item.previewDataUrls && item.previewDataUrls.length > 0) return item.previewDataUrls[0];

        const firstFile = item.files?.[0];
        if (!firstFile || !firstFile.type.startsWith('image/')) return null;
        let url = vorschauUrls.get(firstFile);
        if (!url) {
            url = URL.createObjectURL(firstFile);
            vorschauUrls.set(firstFile, url);
        }
        return url;
    }, []);

    return {
        state: { 
            expandedIdx, setExpandedIdx, zeigtScan, schalteScan, showConfirm, setShowConfirm, 
            mobileViewMode, setMobileViewMode, activeGroupName, setActiveGroupName,
            ocrStrategy, setOcrStrategy, showAnalytics, setShowAnalytics,
            showDigitalSlips, setShowDigitalSlips
        },
        metrics,
        logic: { groupedTasks, groupNames, CONFIRM_TEXT },
        handlers: { handleConfirmAction, handleReviewPointChange, handleReviewFeedbackChange, handleReviewPointAndFeedbackChange, getPreviewUrl }
    };
};
