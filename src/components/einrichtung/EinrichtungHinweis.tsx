import React from 'react';
import { useRouter } from 'next/router';
import { Button } from '@/components/ui/Button';
import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { useModellLadenStore } from '@/hooks/store/useModellLadenStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import { isDesktopTarget } from '@/lib/env-context';
import { alsGb } from './Rahmen';

/**
 * Der Rueckweg zur Einrichtung, waehrend die Lehrkraft schon die Demo ansieht.
 * Ohne ihn liefe der Download unsichtbar, und „spaeter“ hiesse „nie“.
 */
export const EinrichtungHinweis: React.FC = () => {
    const router = useRouter();
    const { verschoben, schritt, ansicht, geholt } = useEinrichtungStore();
    const modell = useModellLadenStore(s => s.stand);
    const fertigEingerichtet = useDashboardStore(s => !!(s.aiSettings.ollamaUrl || s.aiSettings.openaiUrl || s.aiSettings.mistralKey));
    if (!isDesktopTarget() || !verschoben) return null;
    if (ansicht !== 'fertig' && !schritt && fertigEingerichtet) return null;

    const stand = schritt === 'holen' ? geholt : schritt === 'modell' ? modell : null;
    const text = ansicht === 'fertig' ? 'Deine KI ist bereit.'
        : schritt ? `Deine KI wird eingerichtet${stand?.geladen ? `: ${alsGb(stand.geladen)} von ${alsGb(stand.gesamt)}` : ''}`
        : 'Noch keine KI eingerichtet. Zum Korrigieren brauchst du eine.';

    return (
        <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-primary/5 px-4 py-2 md:mx-8" role="status">
            <span className="text-sm text-foreground">{text}</span>
            <Button variant="ghost" size="sm" onClick={() => { void router.push('/einrichtung'); }}>{schritt || ansicht === 'fertig' ? 'Ansehen' : 'Jetzt einrichten'}</Button>
        </div>
    );
};
