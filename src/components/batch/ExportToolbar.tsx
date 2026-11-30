import React, { useState, useRef, useEffect } from 'react';
import { Download, Info, BarChart3, QrCode, ChevronDown, ScrollText } from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '@/lib/utils';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { alsProtokolltext, erzeugeBestaetigungsEintrag } from '@/lib/ai-protocol';
import { downloadFile } from '@/lib/file-utils';
import { askConfirmation } from '@/lib/confirm-dialog';
import { exportRueckfrage } from '@/lib/geprueft';

interface ExportToolbarProps {
    onExportTeacher: () => void;
    onExportStudents: () => void;
    onExportIndividual: () => void;
    onExportPDFs: (mode: 'none' | 'total' | 'detailed') => void;
    onExportDigitalSlips: () => void;
    onToggleAnalytics: () => void;
    isAnalyticsOpen?: boolean;
}

export const ExportToolbar: React.FC<ExportToolbarProps> = ({
    onExportTeacher,
    onExportStudents,
    onExportIndividual,
    onExportPDFs,
    onExportDigitalSlips,
    onToggleAnalytics,
    isAnalyticsOpen
}) => {
    const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
    const [pdfSettingsOpen, setPdfSettingsOpen] = useState(false);
    const [pointsMode, setPointsMode] = useState<'none' | 'total' | 'detailed'>('detailed');
    const feedbackRef = useRef<HTMLDivElement>(null);
    // Das Protokoll kommt direkt aus dem Store statt als Eigenschaft: der Weg
    // ueber app.tsx waere der einzige, der jene Datei vergroessern wuerde, und
    // sie steht unter der Groessen-Ratsche.
    const protokoll = useBatchStore((state) => state.protokoll);

    const bestaetigt = useBatchStore((state) => state.bewertungenBestaetigt);
    const anzahlArbeiten = useBatchStore(
        (state) => state.batchFiles.filter((f) => f.status === 'done').length
    );

    /**
     * Einmalige Bestaetigung, bevor Bewertungen das Haus verlassen.
     *
     * Vorbild ist die Bestaetigung vor der Bilderkennung: eine bewusste
     * Erklaerung an der Stelle, an der es darauf ankommt — nicht ein Haken je
     * Arbeit. Art. 14 verlangt, dass wirksame Aufsicht moeglich ist, nicht dass
     * der Anbieter jeden Blick der Lehrkraft mitschreibt. Ein neuer
     * Korrekturlauf setzt die Bestaetigung zurueck.
     */
    //
    // Seit 30.11.2026 kennt die Frage die freiwilligen Haken „Geprüft“ je Arbeit
    // (`exportRueckfrage`): Sind alle gesetzt, entfaellt sie — die Lehrkraft hat
    // es Arbeit fuer Arbeit bestaetigt, und das Protokoll haelt jede einzeln
    // fest. Sind es nur einige, nennt sie, wie viele fehlen.
    const mitBestaetigung = (aktion: () => void) => async () => {
        if (!bestaetigt) {
            const store = useBatchStore.getState();
            const frage = exportRueckfrage(store.batchFiles);
            if (frage !== null) {
                const weiter = await askConfirmation({ title: 'Bewertungen bestätigen', message: frage });
                if (!weiter) return;
                store.protokollAnhaengen([erzeugeBestaetigungsEintrag(anzahlArbeiten)]);
            }
            store.setBewertungenBestaetigt(true);
        }
        aktion();
    };

    const onProtokollSpeichern = () => {
        const datum = new Date().toISOString().slice(0, 10);
        downloadFile(alsProtokolltext(protokoll), `koreki-protokoll-${datum}.txt`, 'text/plain;charset=utf-8');
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (feedbackRef.current && !feedbackRef.current.contains(event.target as Node)) {
                setIsFeedbackOpen(false);
                setPdfSettingsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="flex gap-2 flex-wrap mb-3 pb-3 border-b border-border/40">
            <Button 
                variant="outline" 
                size="sm" 
                onClick={mitBestaetigung(onExportTeacher)} 
                className="h-9 gap-2 text-xs font-bold text-muted-foreground hover:text-foreground bg-card border border-border hover:bg-foreground/5 transition-all rounded-xl shadow-sm whitespace-nowrap"
            >
                <Download size={16} /> Einschätzungsliste
            </Button>

            {/* Grouped Feedbacks Dropdown */}
            <div ref={feedbackRef} className="relative">
                <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setIsFeedbackOpen(!isFeedbackOpen)} 
                    className={cn(
                        "h-9 gap-2 text-xs font-bold text-muted-foreground hover:text-foreground bg-card border transition-all rounded-xl shadow-sm whitespace-nowrap",
                        isFeedbackOpen 
                            ? "border-primary ring-2 ring-primary/10" 
                            : "border-border hover:bg-foreground/5"
                    )}
                >
                    <Download size={16} /> Einzel-Feedbacks 
                    <ChevronDown size={14} className={cn("transition-transform duration-200", isFeedbackOpen && "rotate-180")} />
                </Button>
                {isFeedbackOpen && (
                    <div className={cn(
                        "absolute left-0 mt-1.5 rounded-xl border border-border/50 bg-card/95 p-1.5 shadow-xl backdrop-blur-md z-50 animate-overlay-in duration-200 origin-top transition-all",
                        pdfSettingsOpen ? "w-64 p-3" : "w-56"
                    )}>
                        {pdfSettingsOpen ? (
                            <div className="flex flex-col gap-3">
                                {/* Header / Back Button */}
                                <div className="flex items-center gap-2 pb-2 border-b border-border/40">
                                    <button
                                        type="button"
                                        onClick={() => setPdfSettingsOpen(false)}
                                        className="text-muted-foreground hover:text-foreground transition-all p-0.5 rounded-lg hover:bg-foreground/5"
                                    >
                                        <span className="text-xs font-bold font-mono">←</span>
                                    </button>
                                    <span className="text-xs font-extrabold text-foreground">PDF-Optionen</span>
                                </div>

                                {/* Options Selectors */}
                                <div className="flex flex-col gap-2">
                                    <label className="flex items-center gap-2.5 px-1 py-1 cursor-pointer rounded-lg hover:bg-foreground/5 transition-all">
                                        <input
                                            type="radio"
                                            name="pointsMode"
                                            value="none"
                                            checked={pointsMode === 'none'}
                                            onChange={() => setPointsMode('none')}
                                            className="h-3.5 w-3.5 text-primary border-border focus:ring-primary focus:ring-offset-0 focus:ring-1"
                                        />
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">Keine Punkte</span>
                                            <span className="text-xs text-muted-foreground">Nur Text-Feedback</span>
                                        </div>
                                    </label>
                                    <label className="flex items-center gap-2.5 px-1 py-1 cursor-pointer rounded-lg hover:bg-foreground/5 transition-all">
                                        <input
                                            type="radio"
                                            name="pointsMode"
                                            value="total"
                                            checked={pointsMode === 'total'}
                                            onChange={() => setPointsMode('total')}
                                            className="h-3.5 w-3.5 text-primary border-border focus:ring-primary focus:ring-offset-0 focus:ring-1"
                                        />
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">Gesamtaufgabe</span>
                                            <span className="text-xs text-muted-foreground">Punkte nur pro Hauptaufgabe</span>
                                        </div>
                                    </label>
                                    <label className="flex items-center gap-2.5 px-1 py-1 cursor-pointer rounded-lg hover:bg-foreground/5 transition-all">
                                        <input
                                            type="radio"
                                            name="pointsMode"
                                            value="detailed"
                                            checked={pointsMode === 'detailed'}
                                            onChange={() => setPointsMode('detailed')}
                                            className="h-3.5 w-3.5 text-primary border-border focus:ring-primary focus:ring-offset-0 focus:ring-1"
                                        />
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">Detailliert</span>
                                            <span className="text-xs text-muted-foreground">Teilaufgaben & Summenzeile</span>
                                        </div>
                                    </label>
                                </div>

                                {/* Export Button */}
                                <Button
                                    size="sm"
                                    onClick={() => {
                                        mitBestaetigung(() => onExportPDFs(pointsMode))();
                                        setIsFeedbackOpen(false);
                                        setPdfSettingsOpen(false);
                                    }}
                                    className="h-8 text-xxs font-extrabold w-full rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm transition-all"
                                >
                                    PDF-Export starten
                                </Button>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        mitBestaetigung(onExportStudents)();
                                        setIsFeedbackOpen(false);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-all text-left"
                                >
                                    <Download size={14} /> Einzel-Feedback (Excel)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        mitBestaetigung(onExportIndividual)();
                                        setIsFeedbackOpen(false);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-all text-left"
                                >
                                    <Download size={14} /> Einzel-Excels (ZIP)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPdfSettingsOpen(true);
                                    }}
                                    className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-bold text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-all text-left"
                                >
                                    <span className="flex items-center gap-2">
                                        <Download size={14} /> Einzel-PDFs (ZIP)
                                    </span>
                                    <span className="text-xs font-mono text-muted-foreground/60 font-bold">➔</span>
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <Button 
                variant="outline" 
                size="sm" 
                onClick={mitBestaetigung(onExportDigitalSlips)} 
                className="h-9 gap-2 text-xs font-bold text-muted-foreground hover:text-foreground bg-card border border-border hover:bg-foreground/5 transition-all rounded-xl shadow-sm whitespace-nowrap"
            >
                <QrCode size={16} /> Digitale Slips
            </Button>

            {protokoll.length > 0 && (
                <Button
                    variant="outline"
                    size="sm"
                    onClick={onProtokollSpeichern}
                    title="Aufzeichnung der KI-Läufe speichern (Art. 12 KI-VO)"
                    className="h-9 gap-2 text-xs font-bold text-muted-foreground hover:text-foreground bg-card border border-border hover:bg-foreground/5 transition-all rounded-xl shadow-sm whitespace-nowrap"
                >
                    <ScrollText size={16} /> Protokoll
                </Button>
            )}

            <div className="flex items-center gap-3 w-full lg:w-auto mt-1 lg:mt-0 lg:ml-auto flex-wrap sm:flex-nowrap">
                <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={onToggleAnalytics} 
                    className={`h-9 gap-2 text-xs font-bold transition-all rounded-xl shadow-sm whitespace-nowrap shrink-0 ${
                        isAnalyticsOpen 
                            ? 'bg-primary text-primary-foreground border-primary hover:bg-primary/90' 
                            : 'bg-background text-muted-foreground hover:text-foreground border-border hover:bg-foreground/5'
                    }`}
                >
                    <BarChart3 size={16} /> Detaillierte Analyse
                </Button>
            </div>
        </div>
    );
};
