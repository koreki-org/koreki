import type { BatchFile, GeleseneArbeit } from '@/types';
import { isAbortError } from '@/lib/error-message';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { wartetAufLehrkraft, istUngelesenerScan } from '@/lib/wartet-auf-lehrkraft';

/**
 * Ein Stapel in der richtigen Reihenfolge: lesen, zuordnen und — im Ablauf
 * „Automatisch“ — korrigieren.
 *
 * Normalerweise laeuft jede Arbeit ganz durch, dann die naechste: Die ersten sind
 * frueh fertig. Liest ein eigenes Modell auf Ollama (`wechseltModell`), hiesse das
 * zwei Modellwechsel je Arbeit. Dann werden erst ALLE gelesen und danach alle
 * weiterverarbeitet — ein Wechsel je Stapel.
 */
export interface StapelSchritte {
    lies: (arbeit: BatchFile, signal: AbortSignal) => Promise<GeleseneArbeit>;
    /** Haelt das Gelesene fest, damit ein Abbruch es nicht verliert. */
    merke: (i: number, gelesen: GeleseneArbeit) => void;
    ordneZu: (i: number, gelesen: GeleseneArbeit, signal: AbortSignal) => Promise<void>;
    melde: (i: number, fehler: unknown) => void;
    zeige: (i: number) => void;
    /** Nur im Ablauf „Automatisch“. Meldet Fehler selbst an der Arbeit. */
    korrigiere?: (i: number, signal: AbortSignal) => Promise<void>;
}

/** Fuehrt den Stapel aus. Rueckgabe: wie viele Arbeiten auf die Lehrkraft warten. */
export async function laufeStapel(
    arbeiten: BatchFile[],
    schritte: StapelSchritte,
    { erstAlleLesen, signal }: { erstAlleLesen: boolean; signal: AbortSignal }
): Promise<number> {
    const { starteLauf, blattFertig } = useBatchStore.getState();
    const { lies, merke, ordneZu, melde, zeige, korrigiere } = schritte;

    const offen = arbeiten.map((_, i) => i).filter(i =>
        arbeiten[i].selected && (korrigiere ? arbeiten[i].status !== 'done' : !arbeiten[i].ocrDone));
    const ungelesen = korrigiere ? offen.filter(i => istUngelesenerScan(arbeiten[i])) : offen;
    const mussLesen = new Set(ungelesen);
    // Aus einem abgebrochenen Lauf: gelesen, aber noch nicht zugeordnet.
    const gelesen = new Map(ungelesen.flatMap(i => (arbeiten[i].gelesen ? [[i, arbeiten[i].gelesen as GeleseneArbeit]] : [])));
    const gescheitert = new Set<number>();
    let abgebrochen = false;
    const halt = () => abgebrochen || signal.aborted;

    /** Ein Schritt an einer Arbeit: Fehler bleiben an ihr haengen, der Stapel laeuft weiter. */
    const versuche = async (i: number, tun: () => Promise<void>) => {
        if (halt()) return;
        zeige(i);
        const start = performance.now();
        try {
            await tun();
            // `korrigiere` meldet Fehlschlaege selbst an der Arbeit; ihre Dauer taugt nicht zum Hochrechnen.
            const gelungen = useBatchStore.getState().batchFiles[i]?.status !== 'error';
            if (!signal.aborted) blattFertig(gelungen ? performance.now() - start : undefined);
        } catch (err) {
            // Ein Abbruch haelt den ganzen Stapel an, nicht nur diese Arbeit.
            if (isAbortError(err) || signal.aborted) { abgebrochen = true; return; }
            gescheitert.add(i);
            melde(i, err);
            blattFertig();
        }
    };

    if (erstAlleLesen) {
        const zuLesen = ungelesen.filter(i => !gelesen.has(i));
        if (zuLesen.length > 0) starteLauf('texterkennung', zuLesen.length);
        for (const i of zuLesen) {
            await versuche(i, async () => {
                const ergebnis = await lies(arbeiten[i], signal);
                if (signal.aborted) return;
                gelesen.set(i, ergebnis);
                merke(i, ergebnis);
            });
        }
        if (halt()) return 0;
    }

    const weiter = offen.filter(i => !gescheitert.has(i));
    const wartend: number[] = [];
    starteLauf(!korrigiere ? (erstAlleLesen ? 'zuordnung' : 'texterkennung')
        : erstAlleLesen || ungelesen.length === 0 ? 'korrektur' : 'automatisch', weiter.length);
    for (const i of weiter) {
        await versuche(i, async () => {
            if (mussLesen.has(i)) {
                const ergebnis = gelesen.get(i) ?? await lies(arbeiten[i], signal);
                if (signal.aborted) return;
                await ordneZu(i, ergebnis, signal);
                if (signal.aborted) return;
                // Nur frisch Gelesenes haelt an. Wer danach noch einmal „Korrigieren“ drueckt, hat entschieden.
                if (korrigiere && wartetAufLehrkraft(useBatchStore.getState().batchFiles[i])) {
                    wartend.push(i);
                    return;
                }
            }
            await korrigiere?.(i, signal);
        });
    }
    return wartend.length;
}
