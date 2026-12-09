import { useCallback } from 'react';
import { BatchFile, Task, AppSettings } from '../../types';
import { reindexBatchFiles, fuegeArbeitenHinzu, neueArbeit, calculatePercentageFromTasks, calculateGrade } from '../../lib/logic';
import { alsZipArbeit } from '../../lib/zip-abgaben';
import { uebernimmZip } from '../../lib/zip-pruefung';
import { performAIRequest, performOCRRequest } from '../../lib/ai-logic';
import { extractTextFromFile, convertPdfToImage } from '../../lib/file-utils';
import { parseMoodleExcel, erklaereMoodleBefund } from '../../lib/excel';
import { toErrorMessage } from '../../lib/error-message';
import { meldeFehler, meldeHinweis } from '@/lib/notify';
import { wartetAufLauf } from '@/lib/laufender-vorgang';
import { askConfirmation } from '@/lib/confirm-dialog';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import { erzeugeKorrekturEintraege } from '@/lib/ai-protocol';
import { verknuepfeDateien, meldeVerknuepfung } from '@/lib/dateien-verknuepfen';
import { istLesbaresDokument, istZipDatei, SCHUELERARBEIT_ENDUNGEN } from '@/lib/upload-dateiarten';
import { listeWaehrendLaufGesperrt } from './lauf-sperre';
import { mitGespeichertenScans } from '../../lib/sitzung-scans';
import { setzeKostenZurueck } from '@/lib/ai/kosten-erfassung';

export const useBatchActions = (
    state: any,
    userData: any,
    settings: AppSettings,
    startExtraction: (items: BatchFile[], auchFertige?: boolean) => Promise<void>,
    setModelSolution?: React.Dispatch<React.SetStateAction<string>>,
    setTasksLayout?: React.Dispatch<React.SetStateAction<Task[]>>,
    setModelSolutionContext?: React.Dispatch<React.SetStateAction<string>>
) => {
    const {
        batchFiles, setBatchFiles,
        setPdfTypeQueue,
        setIsImportedSession,
        setIsLoadingModel
    } = state;

    const removeFile = useCallback((index: number) => {
        if (listeWaehrendLaufGesperrt()) return;
        setBatchFiles((prev: BatchFile[]) => {
            const updated = prev.filter((_, idx) => idx !== index);
            return reindexBatchFiles(updated);
        });
    }, [setBatchFiles]);

    /**
     * Laedt eine ganze Sitzung aus einer `.koreki`-Datei.
     *
     * Das ERSETZT Musterloesung, Aufgaben, Arbeiten und Protokoll — genau wie
     * „Neue Korrektur", und deshalb fragt es wie „Neue Korrektur". Gesperrt wird
     * hier NICHT: „eine andere Sitzung weiterbearbeiten" ist eine legitime
     * Absicht, auch mitten in einer Korrektur. Bis zum 09.11.2026 lief der Import
     * wortlos durch — ein mit abgelegtes `.koreki` loeschte die laufende Arbeit.
     */
    const handleKorekiImport = useCallback(async (file: File) => {
        if (wartetAufLauf()) return null;
        // Dieselbe Bedingung wie bei „Neue Korrektur" und „Demo laden": Eine
        // geladene Musterloesung ohne Arbeiten ist auch etwas zu verlieren.
        const hatInhalt = useBatchStore.getState().batchFiles.length > 0
            || !!useDashboardStore.getState().modelSolution;
        if (hatInhalt && !(await askConfirmation({
            title: 'Korrektur öffnen',
            message: `„${file.name}" ersetzt die aktuelle Korrektur vollständig — Musterlösung, Aufgaben, Arbeiten und Protokoll. Fortfahren?`
        }))) return null;

        try {
            const text = await file.text();
            const data = JSON.parse(text);
            let importedFiles: BatchFile[] = [];

            if (Array.isArray(data)) {
                importedFiles = data;
            } else if (data) {
                // Mit Scans gespeichert: Dateien zurueck an ihre Arbeiten (`sitzung-scans.ts`).
                if (data.batchFiles) importedFiles = mitGespeichertenScans(data.batchFiles, data.scans);
                if (data.modelSolution && setModelSolution) setModelSolution(data.modelSolution);
                if (data.tasksLayout && setTasksLayout) setTasksLayout(data.tasksLayout);
                // Aeltere .koreki-Dateien kennen das Feld nicht — dann bleibt der Rahmen leer.
                if (setModelSolutionContext) setModelSolutionContext(typeof data.modelSolutionContext === 'string' ? data.modelSolutionContext : '');
            }

            // Aeltere .koreki-Dateien kennen kein Protokoll — dann bleibt es leer.
            useBatchStore.getState().protokollErsetzen(Array.isArray(data?.protokoll) ? data.protokoll : []);
            // Kosten werden nicht mitgespeichert; die bisherigen gehoeren zur ersetzten Korrektur.
            setzeKostenZurueck();

            setBatchFiles(importedFiles);
            // Wie nach „Dateien verknüpfen“: Vorschau bauen und Schwaerzung neu auftragen.
            if (importedFiles.some(f => f.files?.length)) setTimeout(() => startExtraction(importedFiles, true), 100);
            setIsImportedSession(true);
            return data;
        } catch (err) {
            meldeFehler("Import fehlgeschlagen: " + toErrorMessage(err));
            return null;
        }
    }, [setBatchFiles, setIsImportedSession, setModelSolution, setTasksLayout, setModelSolutionContext, startExtraction]);

    /**
     * Nimmt Schuelerarbeiten an — per Klick ODER per Ablegen; welcher Weg es war,
     * aendert nichts, deshalb kommen die Dateien fertig herein statt als
     * Eingabe-Ereignis. Angenommen wird ANGEHAENGT, nie ersetzt: s.
     * `fuegeArbeitenHinzu`.
     */
    const handleStudentUpload = useCallback(async (allFiles: File[]) => {
        if (allFiles.length === 0) return;
        
        // 1. Koreki Session Import
        const korekiFile = allFiles.find(f => f.name.toLowerCase().endsWith('.koreki'));
        if (korekiFile) {
            await handleKorekiImport(korekiFile);
            return;
        }

        // 2. Moodle Excel/CSV Import (@principal_architect)
        // We look for any Excel/CSV file and treat it as a student response export.
        const excelFile = allFiles.find(f => f.name.toLowerCase().endsWith('.xlsx') || f.name.toLowerCase().endsWith('.csv'));
        let moodleItems: BatchFile[] = [];
        if (excelFile) {
            try {
                const { arbeiten, befund } = await parseMoodleExcel(excelFile);
                moodleItems = arbeiten as BatchFile[];

                // Eine Tabelle, aus der keine Arbeiten wurden, sah bisher aus
                // wie „nichts zu tun": kein Eintrag erschien, keine Meldung
                // kam. Jede der drei Ursachen verlangt aber etwas anderes.
                if (befund.art !== 'ok') {
                    meldeHinweis(`„${excelFile.name}" ergab keine Schülerarbeiten.\n\n` + erklaereMoodleBefund(befund));
                }
            } catch (err) {
                console.error("Moodle import failed", err);
                meldeFehler(`„${excelFile.name}" liess sich nicht lesen.\n\n${toErrorMessage(err)}`);
            }
        }

        // 3. Einzelne Dokumente (PDF, Bilder, Text); Unlesbares wird genannt, nicht still verworfen.
        const files = allFiles
            .filter(istLesbaresDokument)
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const unbekannt = allFiles.filter(f => !istLesbaresDokument(f) && !/\.(xlsx|csv|zip)$/i.test(f.name));
        if (unbekannt.length > 0) meldeHinweis(
            `${unbekannt.length} Datei(en) kann Koreki nicht lesen und hat sie ausgelassen:\n\n` +
            `${unbekannt.map(f => f.name).join('\n')}\n\nMöglich sind: ${SCHUELERARBEIT_ENDUNGEN.split(',').join(', ')}`
        );

        // 3a. ZIP: ein Ordner je Pruefling; die Lehrkraft prueft die Auswahl im Fenster (zip-pruefung.ts).
        const zips = allFiles.filter(istZipDatei);
        const zipArbeiten = zips.length === 0 ? undefined : await uebernimmZip(zips)
            .catch(err => { meldeFehler(`Das ZIP ließ sich nicht lesen.\n\n${toErrorMessage(err)}`); return undefined; });

        // 3b. Fehlt einer importierten Arbeit diese Datei, bekommt sie sie. Bestand erst NACH dem letzten `await` lesen (laufender-vorgang.ts).
        const verknuepfung = verknuepfeDateien(useBatchStore.getState().batchFiles, files);
        const bestand: BatchFile[] = verknuepfung.liste;

        const standardItems: BatchFile[] = [
            ...verknuepfung.uebrig.map(f => neueArbeit(f, 0)),
            ...(zipArbeiten ?? []).map(alsZipArbeit)
        ].map((arbeit, idx) => ({ ...arbeit, name: `Schüler #${idx + 1 + moodleItems.length}` }));

        // 4. Anhaengen statt ersetzen. In zwei Schritten, weil die Grenze
        //    zwischen Moodle- und Einzeldateien gebraucht wird: nur die
        //    Einzeldateien stellen sich in die PDF-Typ-Warteschlange, und deren
        //    Platznummern muessen in die ENDGUELTIGE Liste zeigen.
        const nachMoodle = fuegeArbeitenHinzu(bestand, moodleItems);
        const nachDateien = fuegeArbeitenHinzu(nachMoodle.liste, standardItems);
        const finalBatch = nachDateien.liste;
        setBatchFiles(finalBatch);

        const doppelt = [...nachMoodle.uebersprungen, ...nachDateien.uebersprungen];
        if (doppelt.length > 0) {
            meldeHinweis(
                `${doppelt.length} Datei(en) waren bereits geladen und wurden übersprungen:\n\n` +
                doppelt.join('\n')
            );
        }

        // 5. Typ-Frage nur fuer Arbeiten ohne Typ — ZIP-Abgaben sind schon Scan (alsZipArbeit).
        const offen = finalBatch.map((item, idx) => ({ idx, fileName: item.files?.[0]?.name ?? item.name, item }))
            .slice(nachMoodle.liste.length).filter(({ item }) => item.documentType === 'unknown');
        if (offen.length > 0) setPdfTypeQueue(offen.map(({ idx, fileName }) => ({ idx, fileName })));
        const nurZip = !!zipArbeiten?.length && offen.length === 0;

        // 6. Moodle-Arbeiten gehen sofort in die Zuordnung, verknuepfte holen ihre Vorschau
        //    nach. Nacheinander, weil beide ueber Platznummern schreiben; der Vorschau-Lauf
        //    bekommt nur den Bestand — die neuen Dateien warten noch auf ihre Typfrage.
        const moodleNeu = nachMoodle.liste.length > bestand.length;
        if (verknuepfung.verknuepft > 0) meldeHinweis(meldeVerknuepfung(verknuepfung, 'hochladen'));
        if (moodleNeu || nurZip || verknuepfung.verknuepft > 0) {
            setTimeout(async () => {
                if (moodleNeu || nurZip) await startExtraction(finalBatch);
                if (verknuepfung.verknuepft > 0) await startExtraction(bestand, true);
            }, 200);
        }
    }, [handleKorekiImport, setBatchFiles, setPdfTypeQueue, startExtraction]);

    /** „Dateien verknüpfen" nach einem `.koreki`-Import; die Regeln stehen in `verknuepfeDateien`. */
    const handleRelinkFiles = useCallback(async (newFiles: File[]) => {
        const verknuepfung = verknuepfeDateien(useBatchStore.getState().batchFiles, newFiles);
        if (verknuepfung.verknuepft > 0) {
            setBatchFiles(verknuepfung.liste);
            // `true`: fertige Eintraege aus dem Import, denen nur die Vorschau fehlt.
            setTimeout(() => startExtraction(verknuepfung.liste, true), 100);
        }
        meldeHinweis(meldeVerknuepfung(verknuepfung, 'verknuepfen'));
    }, [setBatchFiles, startExtraction]);

    const onToggleSelect = useCallback((idx: number) => {
        setBatchFiles((prev: BatchFile[]) => {
            const next = [...prev];
            next[idx] = { ...next[idx], selected: !next[idx].selected };
            return next;
        });
    }, [setBatchFiles]);

    const onToggleType = useCallback((idx: number) => {
        setBatchFiles((prev: BatchFile[]) => {
            const next = [...prev];
            const newType = next[idx].documentType === 'scanned' ? 'typed' : 'scanned';
            next[idx] = { 
                ...next[idx], 
                documentType: newType, 
                estimatedCredits: (next[idx].pageCount || 1) * (newType === 'scanned' ? 2 : 1) 
            };
            return next;
        });
    }, [setBatchFiles]);

    const onUpdateText = useCallback((idx: number, text: string, tasksForResults?: Task[]) => {
        // Protokoll (Art. 12 KI-VO): Die Korrektur der Lehrkraft ist ein eigener
        // Eintrag, kein Ueberschreiben des alten — so entsteht die Abweichung
        // zwischen KI-Vorschlag und Endnote von selbst.
        if (tasksForResults) {
            const vorher = useBatchStore.getState().batchFiles[idx];
            if (vorher?.status === 'done' && vorher.result?.tasks) {
                useBatchStore.getState().protokollAnhaengen(
                    erzeugeKorrekturEintraege(idx + 1, vorher.result.tasks, tasksForResults, settings)
                );
            }
        }
        setBatchFiles((prev: BatchFile[]) => {
            const next = [...prev];
            const updatedItem = { ...next[idx] };

            if (tasksForResults) {
                if (updatedItem.status === 'done' && updatedItem.result) {
                    // Update post-correction results
                    const newPercentage = calculatePercentageFromTasks(tasksForResults);
                    updatedItem.result = {
                        ...updatedItem.result,
                        tasks: tasksForResults,
                        overallMatchPercentage: newPercentage
                    };
                    updatedItem.grade = calculateGrade(newPercentage);
                    
                    // CRITICAL WORKFLOW FIX:
                    // Also persist the manually edited texts in the pre-correction tasks array,
                    // so that they survive a recorrection reset run instead of falling back to stale OCR text.
                    if (updatedItem.tasks && updatedItem.tasks.length > 0) {
                        updatedItem.tasks = updatedItem.tasks.map(t => {
                            const newT = tasksForResults.find(r => r.name === t.name || r.name?.toLowerCase() === t.name?.toLowerCase());
                            return newT ? { ...t, content: newT.content } : t;
                        });
                    } else {
                        updatedItem.tasks = tasksForResults;
                    }
                } else {
                    // Update pre-correction OCR texts (BatchItemPendingView)
                    updatedItem.tasks = tasksForResults;
                }
            } else {
                // Manual text edit from the text-area (Verification View)
                updatedItem.fileText = text;
            }

            next[idx] = updatedItem;
            return next;
        });
    }, [setBatchFiles, settings]);

    /**
     * INDUSTRIAL RE-CORRECTION: Resets all 'done' and 'error' files to 'pending' to allow re-run with new prompts.
     */
    const onResetResults = useCallback(() => {
        setBatchFiles((prev: BatchFile[]) => prev.map(f => (f.status === 'done' || f.status === 'error')
            ? { ...f, status: 'pending', result: null, grade: undefined, error: null, geprueft: undefined }
            : f));
    }, [setBatchFiles]);

    return {
        handleStudentUpload,
        handleRelinkFiles,
        handleKorekiImport,
        removeFile,
        onToggleSelect,
        onToggleType,
        onUpdateText,
        onResetResults
    };
};
