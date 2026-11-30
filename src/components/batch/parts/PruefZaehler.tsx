import React from 'react';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { pruefStand } from '@/lib/geprueft';

/**
 * „12 von 28 geprüft“ unter „Alle Arbeiten“ — erst, sobald etwas korrigiert ist
 * (30.11.2026, s. `geprueft.ts`). Wer zwischenspeichert oder unterbricht, sieht
 * beim Zurueckkommen, wie weit er war.
 */
export const PruefZaehler: React.FC = () => {
    const arbeiten = useBatchStore((s) => s.batchFiles);
    const { geprueft, korrigiert } = pruefStand(arbeiten);
    if (korrigiert === 0) return null;
    return (
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {geprueft} von {korrigiert} geprüft
        </p>
    );
};
