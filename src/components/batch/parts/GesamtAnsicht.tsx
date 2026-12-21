import React from 'react';
import { History } from 'lucide-react';
import { BatchFile } from '../../../types';
import { Button } from '../../ui/Button';
import { EditableMathArea } from '../../ui/EditableMathArea';
import { cn } from '@/lib/utils';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { mitGesamtfeedback, veraltetHinweis } from '@/lib/gesamtfeedback';
import { punkteAlsZahl } from '@/lib/kulanz';
import { KiVorschlag, KULANZ_FARBE } from './KulanzSchalter';

/**
 * Der Reiter „Gesamt“ einer Arbeit: links die Punkte je Aufgabe, rechts das
 * Gesamtfeedback zum Bearbeiten.
 *
 * Die Punkte stehen daneben, damit die Lehrkraft beim Lesen pruefen kann, ob
 * der Text noch zu ihren Aenderungen passt — ohne zurueckzublaettern
 * (Andreas, 21.12.2026, Entwurf B). Warum es den Reiter gibt: `lib/gesamtfeedback.ts`.
 */

const deutsch = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });

export const GesamtAnsicht: React.FC<{ item: BatchFile; idx: number }> = ({ item, idx }) => {
    const setBatchFiles = useBatchStore(s => s.setBatchFiles);
    const aufgaben = item.result?.tasks ?? [];
    const hinweis = veraltetHinweis(item.result);

    const setze = (text: string) => setBatchFiles(prev => prev.map((f, i) =>
        i === idx && f.result ? { ...f, result: mitGesamtfeedback(f.result, text) } : f
    ));

    const summe = aufgaben.reduce((s, t) => s + punkteAlsZahl(t.pointsObtained), 0);
    const max = aufgaben.reduce((s, t) => s + punkteAlsZahl(t.maxPoints), 0);

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 mt-2">
            <div>
                <div className="flex items-center mb-1 px-4 min-h-[36px] text-xs font-bold text-foreground">Punkte</div>
                <div className="rounded-xl border border-border/50 bg-card shadow-sm px-4 py-2">
                    {aufgaben.map(t => (
                        <div key={t.name} className="flex items-center gap-3 py-1.5 text-sm border-b border-border/50">
                            <span className="text-foreground truncate">{t.name}</span>
                            <span className="ml-auto flex items-center gap-2 shrink-0">
                                <KiVorschlag task={t} />
                                <span className={cn('tabular-nums', t.kulanz ? KULANZ_FARBE.zahl : 'text-foreground')}>
                                    {deutsch(punkteAlsZahl(t.pointsObtained))} / {deutsch(punkteAlsZahl(t.maxPoints))} P
                                </span>
                            </span>
                        </div>
                    ))}
                    <div className="flex items-center py-1.5 text-sm font-semibold text-foreground">
                        <span>Summe</span>
                        <span className="ml-auto tabular-nums">{deutsch(summe)} / {deutsch(max)} P</span>
                    </div>
                </div>
            </div>
            <EditableMathArea
                leftAction={<span className="text-xs font-bold text-foreground">Gesamtfeedback</span>}
                value={item.result?.overallFeedback ?? ''}
                onChange={setze}
                placeholder="Kein Gesamtfeedback. Was du hier schreibst, steht oben im Feedback für die Schülerin oder den Schüler."
                nachsatz={hinweis && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <History size={13} className="shrink-0" />
                        <span>{hinweis} Passt der Text noch?</span>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setze(item.result?.overallFeedback ?? '')}
                            className="h-7 px-2 text-xs text-primary hover:text-primary"
                        >
                            Passt so
                        </Button>
                    </div>
                )}
            />
        </div>
    );
};
