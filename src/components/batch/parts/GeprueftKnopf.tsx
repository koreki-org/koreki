import React from 'react';
import { Check } from 'lucide-react';
import { Button } from '../../ui/Button';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { useWechsleAnsicht } from '@/hooks/useFokusArbeit';
import { erzeugeGeprueftEintrag } from '@/lib/ai-protocol';
import { naechsteUngepruefte } from '@/lib/geprueft';
import type { BatchFile } from '../../../types';
import { cn } from '@/lib/utils';

/**
 * „Als geprüft markieren“ in der offenen Arbeit (30.11.2026, s. `geprueft.ts`).
 *
 * Markieren springt zur naechsten noch nicht gepruefte Arbeit — bei 28 Arbeiten
 * spart das 28 Klicks. Zuruecknehmen bleibt stehen. Beides geht ins Protokoll.
 * Geschrieben wird funktional: Der Bestand bleibt, nur ein Feld aendert sich.
 */
export const GeprueftKnopf: React.FC<{ idx: number; item: BatchFile }> = ({ idx, item }) => {
    const wechsle = useWechsleAnsicht();
    const an = !!item.geprueft;

    const umschalten = () => {
        const store = useBatchStore.getState();
        store.setBatchFiles(prev => prev.map((f, i) => (i === idx ? { ...f, geprueft: !an || undefined } : f)));
        store.protokollAnhaengen([erzeugeGeprueftEintrag(idx + 1, !an)]);
        if (an) return;
        const weiter = naechsteUngepruefte(useBatchStore.getState().batchFiles, idx);
        if (weiter !== null) wechsle(weiter);
    };

    return (
        <Button
            variant="outline"
            size="sm"
            aria-pressed={an}
            onClick={(e) => { e.stopPropagation(); umschalten(); }}
            title={an ? 'Markierung zurücknehmen' : 'Diese Arbeit als geprüft markieren und zur nächsten offenen springen'}
            className={cn('h-8 gap-1.5 px-3 text-xs shrink-0', an && 'border-success/40 text-success hover:border-success/60')}
        >
            <Check size={14} />
            {an ? 'Geprüft' : 'Als geprüft markieren'}
        </Button>
    );
};
