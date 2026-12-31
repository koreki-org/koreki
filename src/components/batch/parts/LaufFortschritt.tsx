import React from 'react';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { useLaufzeit } from '@/hooks/useLaufzeit';
import { LaufBalken } from '@/components/ui/LaufBalken';
import { schaetzeRestzeit, formatiereRestzeit, type LaufArt } from '@/lib/restzeit';

const BEZEICHNUNG: Record<LaufArt, string> = {
    texterkennung: 'Texterkennung',
    zuordnung: 'Zuordnung zu den Aufgaben',
    korrektur: 'Korrektur',
    automatisch: 'Bilderkennung und Korrektur',
};

/**
 * Zaehler, Balken und Zeit eines laufenden Stapellaufs.
 * ⏱️
 *
 * Gezaehlt werden ARBEITEN, nicht Blaetter: Beide Laeufe starten mit der Zahl
 * der ausgewaehlten Arbeiten, und eine Arbeit kann mehrere Blaetter haben. Bis
 * 26.11.2026 stand hier „Blatt x von y“ — bei mehrseitigen Scans falsch.
 *
 * Ab zwei Arbeiten steht rechts die Restzeit, hochgerechnet aus den fertigen
 * Arbeiten. Bei einer einzelnen gibt es nichts hochzurechnen — dort steht wie
 * in der Musterloesung, seit wann es laeuft (Entscheidung vom 23.10.2026: die
 * Anzeige verschwand vorher bei einer Arbeit ganz, und das wirkte wie ein Fehler).
 */
export const LaufFortschritt: React.FC = () => {
    const lauf = useBatchStore((state) => state.laufFortschritt);
    const laufzeit = useLaufzeit(lauf?.seit);
    if (!lauf || lauf.gesamt < 1) return null;

    const einzeln = lauf.gesamt === 1;
    const aktuell = Math.min(lauf.fertig + 1, lauf.gesamt);
    const restzeit = schaetzeRestzeit(lauf.dauernMs, lauf.gesamt - lauf.fertig);
    const zeit = einzeln ? laufzeit
        : restzeit === null ? 'Restzeit wird berechnet …' : formatiereRestzeit(restzeit);

    return (
        <div className="px-6 pt-5 pb-6" role="status" aria-live="polite">
            <div className="flex items-center justify-between gap-4 text-sm mb-2">
                <span className="font-medium text-foreground">
                    {BEZEICHNUNG[lauf.art]}: Arbeit {aktuell} von {lauf.gesamt}
                </span>
                <span className="text-muted-foreground tabular-nums">{zeit}</span>
            </div>
            <LaufBalken fortschritt={einzeln ? undefined : { fertig: lauf.fertig, gesamt: lauf.gesamt, einheit: 'Arbeiten' }} />
        </div>
    );
};
