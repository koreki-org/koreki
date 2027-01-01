import type { BatchFile } from '@/types';
import { ladeHandschriftArbeiten } from './demoHandschrift';

/** Was ein Korrekturlauf an einer Arbeit ergibt — alles andere kommt vom Blatt selbst. */
export type FertigeArbeit = Pick<BatchFile, 'name' | 'fileText' | 'tasks' | 'result' | 'seitenTexte' | 'pageCount' | 'grade' | 'inferenceDuration'>;

/**
 * Die Demo „Fertig korrigiert“: dieselben Blaetter wie in der Handschrift-Demo, aber
 * schon gelesen und mit Vorschlaegen. Sie braucht keine KI und ist deshalb das, was
 * jemand nach der Installation als Erstes sieht.
 *
 * Die Vorschlaege sind nicht ausgedacht: `demo-ergebnis.json` ist das Ergebnis eines
 * echten Laufs der Desktop-App (01.01.2027, Ollama mit Qwen 3.8). Aendern sich Blaetter,
 * Musterloesung oder Ergebnisformat, braucht es einen neuen Lauf; was zusammenpassen
 * muss, prueft `tests/unit/lib/demo/demo-fertig.test.ts`.
 */
export async function ladeFertigeArbeiten(): Promise<BatchFile[]> {
    const [blaetter, { default: ergebnis }] = await Promise.all([ladeHandschriftArbeiten(), import('./demo-ergebnis.json')]);
    const fertige = ergebnis as unknown as FertigeArbeit[];
    return blaetter.map(blatt => {
        const fertig = fertige.find(f => f.name === blatt.name);
        if (!fertig) throw new Error(`Demo-Ergebnis fuer ${blatt.name} fehlt`);
        return { ...blatt, ...fertig, status: 'done' as const, ocrDone: true };
    });
}
