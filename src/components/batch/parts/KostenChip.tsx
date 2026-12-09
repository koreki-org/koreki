import React from 'react';
import { KorekiTooltip } from '@/components/ui/KorekiTooltip';
import { useKostenStand } from '@/hooks/useKostenStand';
import { formatiereEuro, gesamtKosten, type KostenBereich } from '@/lib/ai/kosten-erfassung';

const BEZEICHNUNG: Record<KostenBereich, string> = {
    musterloesung: 'Musterlösung',
    bilderkennung: 'Texterkennung',
    zuordnung: 'Zuordnung zu den Aufgaben',
    korrektur: 'Korrektur',
    sonstiges: 'Sonstiges'
};

/**
 * Was die KI-Aufrufe dieser Korrektur beim Anbieter gekostet haben.
 * 💶
 *
 * Erscheint nur, wenn der Anbieter selbst einen Betrag nennt (bisher
 * DeutschlandGPT) — Koreki rechnet keine Preise aus, siehe `kosten-erfassung.ts`.
 * Lagen Aufrufe ohne Betrag dazwischen, steht „mind.“ davor: Die Summe ist
 * dann eine Untergrenze und sagt das auch.
 */
export const KostenChip: React.FC = () => {
    const stand = useKostenStand();
    const gesamt = gesamtKosten(stand);
    if (!gesamt) return null;

    const unvollstaendig = gesamt.ohneBetrag > 0;
    const bereiche = (Object.keys(BEZEICHNUNG) as KostenBereich[]).filter(b => stand[b]);

    return (
        <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-muted/50 border border-border rounded-xl text-muted-foreground">
            <span className="text-xs font-medium tracking-tight opacity-70">KI-Kosten:</span>
            <span className="text-xs font-bold text-foreground/80 tabular-nums">
                {unvollstaendig ? 'mind. ' : ''}{formatiereEuro(gesamt.euro)}
            </span>
            <KorekiTooltip
                title="Kosten dieser Korrektur"
                iconSize={14}
                widthClass="w-80"
                content={
                    <div className="space-y-2">
                        <ul className="space-y-0.5">
                            {bereiche.map(b => {
                                const k = stand[b];
                                if (!k) return null;
                                return (
                                    <li key={b} className="flex justify-between gap-4">
                                        <span>{BEZEICHNUNG[b]}</span>
                                        <span className="tabular-nums">
                                            {k.mitBetrag > 0 ? formatiereEuro(k.euro) : 'ohne Angabe'}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                        <p>
                            So hat es dein Anbieter abgerechnet, seit du diese Korrektur begonnen oder geöffnet hast.
                        </p>
                        {unvollstaendig && (
                            <p>
                                {gesamt.ohneBetrag === 1 ? 'Ein Aufruf kam' : `${gesamt.ohneBetrag} Aufrufe kamen`} ohne
                                Betrag zurück, etwa weil ein anderer Anbieter die Texterkennung übernommen hat.
                                Was dort angefallen ist, steht in deinem Konto bei diesem Anbieter.
                            </p>
                        )}
                    </div>
                }
            />
        </div>
    );
};
