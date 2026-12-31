import React from 'react';
import { FileText, Sparkles } from 'lucide-react';
import { BatchFile, Task, AppSettings } from '../../types';
import { cn } from '@/lib/utils';
import { useTaskReviewActions } from '@/hooks/useTaskReviewActions';
import { useSecondOpinion } from '@/hooks/useSecondOpinion';
import { useIstAutomatisch } from '@/hooks/store/useAblaufStore';
import { BatchDoneHeader } from './parts/BatchDoneHeader';
import { BatchPanelKopf } from './parts/BatchPanelKopf';
import { BatchScanViewer, zeigtGeschwaerztenScan } from './parts/BatchScanViewer';
import { seiteFuerReiter } from '@/lib/seite-fuer-aufgabe';
import { hinweisUnvollstaendig } from '@/lib/ocr-schleife';
import { ZuordnungsHinweis } from './parts/ZuordnungsHinweis';
import { BatchSolutionTaskCell } from './parts/BatchSolutionTaskCell';
import { BatchTaskAnalysisCell } from './parts/BatchTaskAnalysisCell';
import { MoodleFesteAufgabe } from './parts/MoodleFesteAufgabe';
import { SecondOpinionDrawer } from './parts/SecondOpinionDrawer';
import { AnonymizeModal } from './parts/AnonymizeModal';
import { GesamtAnsicht } from './parts/GesamtAnsicht';

interface BatchItemDoneViewProps {
    item: BatchFile;
    idx: number;
    tasksLayout: Task[];
    studentSections: string[];
    groupNames: string[];
    activeGroupName: string;
    onSetActiveGroupName: (name: string) => void;
    groupedTasks: Record<string, Task[]>;
    getConfidenceColor: (conf?: number) => string;
    handleReviewPointChange: (idx: number, name: string, pts: number, kulanz?: boolean) => void;
    handleReviewFeedbackChange: (idx: number, name: string, fb: string) => void;
    handleReviewPointAndFeedbackChange?: (idx: number, name: string, pts: number, fb: string) => void;
    showScan: boolean;
    onToggleScan: (idx: number) => void;
    mobileViewMode: 'text' | 'image';
    previewUrl: string | null;
    onUpdateText: (idx: number, text: string, tasks?: Task[]) => void;
    settings?: AppSettings;
}

/**
 * BatchItemDoneView
 * 👁️🏮🛡️
 * Die Korrekturansicht einer fertigen Arbeit.
 *
 * Seit dem 08.09.2026 laeuft EIN gemeinsames Raster ueber die Aufgaben und legt
 * je Aufgabe eine Zeile mit zwei Zellen an. Vorher waren es zwei unabhaengige
 * Listen nebeneinander — dieselbe Aufgabe begann links und rechts auf
 * unterschiedlicher Hoehe, weil die rechte Seite mehr Inhalt traegt. Mit
 * Abstaenden ist das nicht zu loesen: Im Raster zieht die hoehere Zelle die
 * andere mit.
 *
 * Der Zustand liegt hier oben, nicht in den Zellen: `useGradingMemories` ruft
 * eine API ohne Cache auf — eine Instanz pro Aufgabe waere ein Abruf pro
 * Aufgabe.
 */
export const BatchItemDoneView: React.FC<BatchItemDoneViewProps> = (props) => {
    const {
        item, idx, tasksLayout, studentSections, activeGroupName, groupedTasks,
        getConfidenceColor, handleReviewPointChange, handleReviewFeedbackChange,
        handleReviewPointAndFeedbackChange, showScan, mobileViewMode, previewUrl,
        onUpdateText, settings
    } = props;

    const [focusedPanel, setFocusedPanel] = React.useState<'left' | 'right' | null>(null);
    // Nur hier, nicht beim Reiter der Aufgaben: Jede Arbeit beginnt bei den Aufgaben
    // (die Ansicht wird je Arbeit neu aufgebaut), auch mit angehefteter Stecknadel.
    const [zeigeGesamt, setZeigeGesamt] = React.useState(false);
    const waehleAufgabe = (name: string) => { setZeigeGesamt(false); props.onSetActiveGroupName(name); };

    const aktionen = useTaskReviewActions({ settings });
    const zweitmeinung = useSecondOpinion({
        idx, settings, tasksLayout, appMode: aktionen.appMode,
        handleReviewPointChange, handleReviewFeedbackChange, handleReviewPointAndFeedbackChange
    });

    const aufgaben = activeGroupName && groupedTasks[activeGroupName]
        ? groupedTasks[activeGroupName]
        : (item.result?.tasks || []);
    /** Scan-Seite, auf der der offene Reiter beginnt — dorthin springt die Scan-Ansicht. */
    const zielSeite = seiteFuerReiter(
        aufgaben.map(t => studentSections[tasksLayout.findIndex(l => l.name === t.name)] || ''),
        item.seitenTexte
    );

    /** Eine Rasterzeile: zwei Spalten, ausser eine Seite ist maximiert. */
    const zeile = cn(
        "grid grid-cols-1 gap-3 sm:gap-4 transition-all duration-300",
        focusedPanel ? "md:grid-cols-1" : "md:grid-cols-2"
    );
    /* Auf schmalen Geraeten zeigt der Umschalter genau eine Seite; ab `md` sind
       beide da, sofern nicht eine maximiert wurde. */
    const linkeZelle = cn(
        mobileViewMode === 'image' ? "hidden md:block" : "block",
        focusedPanel === 'right' && "md:hidden"
    );
    const rechteZelle = cn(
        mobileViewMode === 'text' ? "hidden md:block" : "block",
        focusedPanel === 'left' && "md:hidden"
    );

    /** Im Ablauf „Automatisch“ hat den Text noch niemand gesehen — er steht unter dem Scan. */
    const automatisch = useIstAutomatisch();
    const erkannterText = (task: Task) => (
        <BatchSolutionTaskCell
            item={item}
            idx={idx}
            task={task}
            tasksLayout={tasksLayout}
            studentSections={studentSections}
            onUpdateText={onUpdateText}
        />
    );

    const einschaetzung = (task: Task) => (
        <BatchTaskAnalysisCell
            item={item}
            idx={idx}
            task={task}
            tasksLayout={tasksLayout}
            studentSections={studentSections}
            getConfidenceColor={getConfidenceColor}
            handleReviewPointChange={handleReviewPointChange}
            handleReviewFeedbackChange={handleReviewFeedbackChange}
            aktionen={aktionen}
            zweitmeinung={zweitmeinung}
        />
    );

    const { anonymizePayload } = aktionen;

    return (
        <div>
            <BatchDoneHeader {...props} onSetActiveGroupName={waehleAufgabe} zeigeGesamt={zeigeGesamt} onZeigeGesamt={() => setZeigeGesamt(true)} />
            <ZuordnungsHinweis text={hinweisUnvollstaendig(item.unvollstaendigeSeiten)} />

            {zeigeGesamt ? <GesamtAnsicht item={item} idx={idx} settings={settings} appMode={aktionen.appMode} isSaaSService={aktionen.isSaaSService} /> : <>
            <div className={cn(zeile, "mt-2")}>
                <div className={linkeZelle}>
                    <BatchPanelKopf
                        icon={<FileText size={14} className="text-muted-foreground" />}
                        titel={showScan ? (zeigtGeschwaerztenScan(item) ? "Geschwärzter Scan der Schülerlösung" : "Original-Scan der Schülerlösung") : "Erkannte Schülerlösung"}
                        seite="left"
                        focusedPanel={focusedPanel}
                        onToggleFocus={setFocusedPanel}
                    />
                </div>
                <div className={rechteZelle}>
                    <BatchPanelKopf
                        icon={<Sparkles size={14} className="text-primary/60" />}
                        titel="Vorschlag"
                        seite="right"
                        focusedPanel={focusedPanel}
                        onToggleFocus={setFocusedPanel}
                    />
                </div>
            </div>

            {showScan ? (
                /* Im Scan-Modus gibt es links nichts zu paaren: Ein Scan ist nicht
                   nach Aufgaben zerlegt. Deshalb hier weiter zwei Spalten. */
                <div className={zeile}>
                    <div className={cn(linkeZelle, "space-y-3")}>
                        <BatchScanViewer item={item} previewUrl={previewUrl} zielSeite={zielSeite} />
                        {automatisch && (
                            <div className="space-y-2" data-testid="text-unter-scan">
                                <p className="text-xs font-medium text-muted-foreground m-0 px-1">Das hat Koreki gelesen</p>
                                {aufgaben.filter(t => !t.vonMoodle).map(task => <React.Fragment key={task.name}>{erkannterText(task)}</React.Fragment>)}
                            </div>
                        )}
                    </div>
                    <div className={cn(rechteZelle, "space-y-3")}>
                        {aufgaben.map(task => (
                            <div key={task.name}>{task.vonMoodle ? <MoodleFesteAufgabe item={item} name={task.name} /> : einschaetzung(task)}</div>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="space-y-3">
                    {aufgaben.map(task => task.vonMoodle ? (
                        <MoodleFesteAufgabe key={task.name} item={item} name={task.name} />
                    ) : (
                        <div key={task.name} className={zeile}>
                            <div className={linkeZelle}>{erkannterText(task)}</div>
                            <div className={rechteZelle}>{einschaetzung(task)}</div>
                        </div>
                    ))}
                </div>
            )}
            </>}

            {aktionen.showAnonymizeDialog && typeof window !== 'undefined' && anonymizePayload && (
                <AnonymizeModal
                    isOpen={aktionen.showAnonymizeDialog}
                    onClose={aktionen.handleCloseAnonymize}
                    originalText={anonymizePayload.originalText}
                    anonymizedText={aktionen.anonymizedText}
                    setAnonymizedText={aktionen.setAnonymizedText}
                    anonymizing={aktionen.anonymizing}
                    anonymizeError={aktionen.anonymizeError}
                    isPending={aktionen.isPending}
                    points={anonymizePayload.points}
                    maxPoints={anonymizePayload.maxPoints}
                    onRetryAnonymize={aktionen.handleRetryAnonymize}
                    onConfirmSave={aktionen.handleConfirmAnonymizeSave}
                    isSaaSService={aktionen.isSaaSService}
                />
            )}
            <SecondOpinionDrawer
                isOpen={zweitmeinung.showSecondOpinionDrawer}
                onClose={() => {
                    zweitmeinung.setShowSecondOpinionDrawer(false);
                    zweitmeinung.setActiveDoubleCheckTask(null);
                }}
                taskName={zweitmeinung.activeDoubleCheckTask?.name || ''}
                studentText={zweitmeinung.activeDoubleCheckTask?.studentText || ''}
                currentPoints={zweitmeinung.activeDoubleCheckTask?.currentPoints ?? 0}
                maxPoints={zweitmeinung.activeDoubleCheckTask?.maxPoints ?? 0}
                currentFeedback={zweitmeinung.activeDoubleCheckTask?.currentFeedback || ''}
                onApply={zweitmeinung.handleApplySecondOpinion}
                onSubmit={zweitmeinung.handleSubmitSecondOpinion}
                isSaaSService={true}
            />
        </div>
    );
};
