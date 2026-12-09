import { useSyncExternalStore } from 'react';
import { abonniereKosten, kostenStand, type KostenStand } from '@/lib/ai/kosten-erfassung';

const leer: KostenStand = {};

/** Die abgerechneten KI-Kosten dieser Korrektur, siehe `kosten-erfassung.ts`. */
export function useKostenStand(): KostenStand {
    return useSyncExternalStore(abonniereKosten, kostenStand, () => leer);
}
