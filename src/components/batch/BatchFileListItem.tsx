import React from 'react';
import { 
    CheckCircle, AlertCircle, AlertTriangle, ChevronRight, Scissors, 
    Trash2, Highlighter, Loader2, Check
} from 'lucide-react';
import { BatchFile, Task, AppSettings } from '../../types';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Checkbox } from '../ui/Checkbox';
import { cn } from '@/lib/utils';
import { useBatchItemDerivations } from '../../hooks/useBatchItemDerivations';
import { BatchItemPendingView } from './BatchItemPendingView';
import { BatchItemDoneView } from './BatchItemDoneView';
import { BatchItemStatusSummary } from './parts/BatchItemStatusSummary';
import { BatchItemRunActions } from './parts/BatchItemRunActions';
import { MobileViewSelector } from './parts/MobileViewSelector';
import { FokusNavigation } from './parts/FokusNavigation';
import { GeprueftKnopf } from './parts/GeprueftKnopf';
import { MoodleStandMarke } from './parts/MoodleEintragen';
import { useOllamaToken } from '@/hooks/useOllamaToken';
import { LAUF_SPERRE_HINWEIS } from '@/hooks/file-processor/lauf-sperre';

interface BatchFileListItemProps {
    item: BatchFile;
    idx: number;
    currentProcessingIndex: number | null;
    loading: boolean;
    expandedIdx: number | null;
    onToggleExpand: (idx: number | null) => void;
    onToggleSelect: (idx: number) => void;
    onToggleType: (idx: number) => void;
    onRemoveFile: (idx: number) => void;
    onSplit: (idx: number) => void;
    onRedact: (idx: number) => void;
    onUpdateText: (idx: number, text: string, tasks?: Task[]) => void;
    previewUrl: string | null;
    showScan: boolean;
    onToggleScan: (idx: number) => void;
    mobileViewMode: 'text' | 'image';
    onSetMobileViewMode: (mode: 'text' | 'image') => void;
    tasksLayout: any[];
    groupNames: string[];
    activeGroupName: string;
    onSetActiveGroupName: (name: string) => void;
    groupedTasks: Record<string, any[]>;
    getConfidenceColor: (conf?: number) => string;
    handleReviewPointChange: (idx: number, name: string, pts: number, kulanz?: boolean) => void;
    handleReviewFeedbackChange: (idx: number, name: string, fb: string) => void;
    handleReviewPointAndFeedbackChange?: (idx: number, name: string, pts: number, fb: string) => void;
    onProcessSingleFile?: (idx: number) => void;
    onProcessSingleOCR?: (idx: number) => void;
    /** Eine Bilderkennung ist bereits gelaufen — Einzel-Nachläufe sind erlaubt. */
    canRerunSingleOcr?: boolean;
    settings?: AppSettings;
    /** Pruefansicht: diese Arbeit hat die ganze Flaeche (s. `useFokusArbeit`). */
    fokusModus?: boolean;
}

/**
 * BatchFileListItem (Industrial Shell)
 * 🏢🏮🛡️
 * Orchestrates the display of a single file in the batch processing queue.
 * Thin Shell Architecture - Delegated to sub-components.
 */
export const BatchFileListItem: React.FC<BatchFileListItemProps> = (props) => {
    const {
        item, idx, currentProcessingIndex, loading, expandedIdx, onToggleExpand,
        onToggleSelect, onToggleType, onRemoveFile, onSplit, onRedact, 
        mobileViewMode, onSetMobileViewMode, onProcessSingleFile,
        onProcessSingleOCR, canRerunSingleOcr, fokusModus = false
    } = props;

    const { 
        itemHasWarnings, reviewRecommended, scorePercentage, isProcessing, isDone, studentSections, warnings 
    } = useBatchItemDerivations(props);
    const isExpanded = expandedIdx === idx;
    const { streamedText } = useOllamaToken(isProcessing && idx === currentProcessingIndex, idx);


    return (
        /*
          * EIN Mittel pro Aussage, nicht vier.
          *
          * Hier standen bis zum 07.09.2026 Rand UND Flaechentoenung UND Schatten UND
          * Ring gleichzeitig — vier Wege, dasselbe zu sagen. Der Grund war, dass
          * keiner davon allein sichtbar genug war: Der Rand lag bei 1,18:1, und die
          * "Flaeche" war exakt die Farbe der Seite. Seit die Karte weiss auf grauer
          * Seite liegt, traegt die FLAECHE die Abgrenzung.
          *
          * Damit bleibt dem Rand genau eine Aufgabe: den ZUSTAND sagen. Die Note und
          * das Haken-Symbol sagen "fertig" ohnehin schon; eine gruene Flaeche war die
          * dritte Wiederholung derselben Information.
          */
        <div id={`arbeit-${idx}`} className={cn(
            "scroll-mt-24",
            // Die Schuelerzeile ist ein BEHAELTER, kein Blatt: dauerhaft grau, in
            // beiden Zustaenden gleich. Was darin liegt, ist hell.
            //
            // Die Toene wechseln sich ab — Seite grau, Stapelkarte weiss,
            // Schuelerkarte grau, Aufgabenblock weiss. Ohne diesen Wechsel steht
            // Weiss auf Weiss und nur ein 1,18:1-Rand dazwischen.
            //
            // Die Flaeche haengt bewusst NICHT an `isExpanded`: Ein Element, das
            // beim Anklicken die Farbe wechselt, liest sich als Fehler, nicht als
            // Struktur (gemeldet am 08.09.2026).
            // Pruefansicht: kein Behaelter — die Seite ist die Flaeche, die Textbloecke liegen weiss darauf.
            fokusModus ? "group" : cn("group rounded-xl border bg-muted transition-all duration-300",
            idx === currentProcessingIndex ? "border-primary/40" : (isDone ? "border-success/40" : "border-border hover:border-primary/30"),
            isExpanded && "shadow-md",
            (itemHasWarnings || (warnings && warnings.length > 0)) && "border-warning/50")
        )}>
            {/* ITEM HEADER */}
            {/* Auf dem Handy steht die Navigation einer offenen Arbeit in eigener Zeile — sonst fehlt der Name. */}
            <div className={cn("flex items-center justify-between gap-2 sm:gap-4 relative", fokusModus ? "flex-wrap md:flex-nowrap pb-2 border-b border-border" : "p-2 sm:p-3")}>
                {fokusModus && <FokusNavigation />}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex-shrink-0 flex items-center gap-2 w-5 justify-center">
                        {isProcessing ? (
                            <Loader2 size={16} className="animate-spin text-primary" />
                        ) : isDone ? (
                            /* Industrial Success State */
                            <CheckCircle size={20} className="text-success shrink-0" />
                        ) : item.status === 'pending' ? (
                            loading && item.documentType === 'scanned' && !item.ocrDone ? (
                                <Loader2 size={14} className="animate-spin text-muted-foreground" />
                            ) : (
                                <Checkbox 
                                    checked={item.selected !== false} 
                                    disabled={loading && !item.ocrDone} 
                                    onChange={() => onToggleSelect(idx)} 
                                    className={cn(
                                        "w-5 h-5 rounded-md m-0 transition-all",
                                        item.ocrDone && "border-primary bg-primary/5 accent-primary ring-offset-primary/10"
                                    )} 
                                />
                            )
                        ) : null}
                    </div>
                    <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1 max-w-full overflow-hidden">
                        {item.status === 'error' && <AlertCircle data-testid="fehler" size={20} className="text-destructive shrink-0" />}
                        <div className="flex flex-col min-w-0">
                            <span className="font-bold text-foreground truncate tracking-tight text-sm sm:text-base">{item.name}</span>
                            {isProcessing && streamedText && (
                                <div data-laufanzeige className="text-xxs text-primary font-mono truncate max-w-[200px] animate-pulse">
                                    KI schreibt: {streamedText.substring(streamedText.length - 40)}
                                </div>
                            )}
                        </div>


                        
                        <BatchItemStatusSummary item={item} isDone={isDone} onToggleType={onToggleType} idx={idx} itemHasWarnings={!!itemHasWarnings} />
                        
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {!isProcessing && item.status === 'pending' && (
                        <>
                            {item.pageCount && item.pageCount > 1 && <Button variant="outline" size="icon" disabled={loading} title={loading ? LAUF_SPERRE_HINWEIS : undefined} aria-label="Aufteilen" onClick={(e) => { e.stopPropagation(); onSplit(idx); }} className="h-8 w-8 text-primary border-primary/20 bg-primary/10 hover:bg-primary hover:text-white transition-all"><Scissors size={14}/></Button>}
                            {/* Nach der Bilderkennung leiser: Neue Balken verwerfen den erkannten Text (`useRedactionBroadcast`). */}
                            {item.documentType === 'scanned' && <Button variant="outline" size="icon" aria-label="Schwärzen" title={item.ocrDone ? 'Nachträglich schwärzen – die Bilderkennung läuft dann erneut' : 'Schwärzen'} onClick={(e) => { e.stopPropagation(); onRedact(idx); }} className={cn("h-8 w-8 transition-all rounded-lg", item.ocrDone ? "text-muted-foreground" : "text-primary border-primary/20 bg-primary/5 hover:bg-primary hover:text-white")}><Highlighter size={14}/></Button>}
                        </>
                    )}
                    {isDone && fokusModus && <GeprueftKnopf idx={idx} item={item} />}
                    {isDone && !fokusModus && item.geprueft && (
                        <span className="hidden sm:flex items-center gap-1 text-xs text-success" title="Als geprüft markiert">
                            <Check size={14} /> Geprüft
                        </span>
                    )}
                    {isDone && !fokusModus && <MoodleStandMarke arbeit={item} />}
                    {isDone && (
                        <div className="flex items-center gap-2">
                            {/* Nur in der Liste, nicht in der Kopfzeile der offenen Arbeit: Dort
                                stand es zum dritten Mal und las sich wie „diese ja, die anderen
                                nicht“ (30.11.2026). Den Weg zur Aufgabe zeigt der Sprungknopf. */}
                            {reviewRecommended && !fokusModus && (
                                <Badge className="hidden sm:flex bg-warning/10 text-warning border-warning/20 h-7 px-3 text-xs font-medium tracking-tight gap-1.5 shadow-sm rounded-lg">
                                    <AlertTriangle size={12} className="text-warning" /> KI unsicher
                                </Badge>
                            )}
                            <div className="flex items-center gap-3">
                                {scorePercentage !== null && <span className="text-xxs sm:text-xs font-bold text-muted-foreground">{scorePercentage}%</span>}
                                <Badge data-testid="note" className="bg-success text-white h-7 px-3 text-xs font-bold tracking-tight shadow-sm border-0 rounded-lg">{item.grade}</Badge>
                            </div>
                        </div>
                    )}
                    <BatchItemRunActions item={item} idx={idx} loading={loading} isProcessing={isProcessing} onProcessSingleFile={onProcessSingleFile} onProcessSingleOCR={onProcessSingleOCR} canRerunSingleOcr={canRerunSingleOcr} />
                    {/* Waehrend eines Laufs aus, nicht weg: siehe `lauf-sperre.ts`. */}
                    {!isProcessing && <Button variant="ghost" size="icon" disabled={loading} title={loading ? LAUF_SPERRE_HINWEIS : undefined} aria-label="Arbeit löschen" onClick={() => onRemoveFile(idx)} className="h-8 w-8 text-muted-foreground/50 hover:text-destructive hover:bg-destructive/5 transition-all rounded-lg"><Trash2 size={14}/></Button>}
                    {/* Oeffnet die Arbeit auf der ganzen Flaeche — in jedem Zustand (17.11.2026). */}
                    {!fokusModus && <Button variant="ghost" size="icon" onClick={() => onToggleExpand(idx)} aria-label="Öffnen" title="Öffnen" className="h-8 w-8 text-muted-foreground rounded-lg"><ChevronRight size={18} /></Button>}
                </div>
            </div>

            {/* EXPANDED CONTENT AREA */}
            {fokusModus && (
                /*
                  * Zwei Toene mit Absicht: weisse Titelleiste, Behaelter im Seitenton.
                  *
                  * Das funktioniert nur, wenn der graue Bereich als BEHAELTER lesbar
                  * ist — also Luft an allen Seiten hat und die Karten darin wirklich
                  * darauf liegen. Ein knapper grauer Streifen direkt unter der
                  * Kopfzeile sieht dagegen aus wie ein Darstellungsfehler; genau das
                  * war am 07.09.2026 der erste Versuch.
                  */
                <div className={fokusModus ? "pt-3" : "p-3 border-t border-border"}>
                    <MobileViewSelector mobileViewMode={mobileViewMode} onSetMobileViewMode={onSetMobileViewMode} isDone={isDone} />
                    
                    {isDone ? (
                        <BatchItemDoneView {...props} studentSections={studentSections} />
                    ) : (
                        <BatchItemPendingView {...props} studentSections={studentSections} />
                    )}
                </div>
            )}
        </div>
    );
};
