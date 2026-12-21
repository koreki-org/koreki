import { useState } from 'react';
import { AppSettings, Analysis } from '../types';
import { performAIRequest } from '../lib/ai/ai-orchestrator';
import { useBatchStore } from './store/useBatchStore';
import { anpassungsAuftrag, mitGesamtfeedback } from '../lib/gesamtfeedback';
import { meldeFehler } from '../lib/notify';
import { toErrorMessage } from '../lib/error-message';

type AppMode = 'PURE' | 'STANDARD' | 'TRIAL' | undefined;

/** Was vor dem Anpassen stand — fuer „Rückgängig“. */
type Stand = Pick<Analysis, 'overallFeedback' | 'geaendertNachGesamtfeedback'>;

/**
 * Gesamtfeedback einer Arbeit bearbeiten, bestaetigen oder von der KI an die
 * Aenderungen anpassen lassen (Reiter „Gesamt“, `lib/gesamtfeedback.ts`).
 *
 * Nach dem Anpassen steht der neue Text sofort da. Die Lehrkraft hat ihn
 * angefordert und sieht ihn in diesem Moment; ein eigener Bestaetigungsschritt
 * waere ein zweiter Klick fuer dieselbe Entscheidung. Dafuer gibt es einen
 * Schritt zurueck, solange der Reiter offen ist.
 */
export function useGesamtfeedbackAnpassen(idx: number, settings: AppSettings | undefined, appMode: AppMode) {
    const setBatchFiles = useBatchStore(s => s.setBatchFiles);
    const [laeuft, setLaeuft] = useState(false);
    const [vorher, setVorher] = useState<Stand | null>(null);

    const aendere = (neu: (ergebnis: Analysis) => Analysis) => setBatchFiles(prev => prev.map((f, i) =>
        i === idx && f.result ? { ...f, result: neu(f.result) } : f
    ));

    /** Bearbeitet oder „Passt so“: Die Lehrkraft hat den Text gelesen. */
    const setze = (text: string) => {
        setVorher(null);
        aendere(e => mitGesamtfeedback(e, text));
    };

    const anpassen = async (ergebnis: Analysis) => {
        setLaeuft(true);
        try {
            const antwort = await performAIRequest('gesamtfeedback', anpassungsAuftrag(ergebnis), appMode, settings || ({} as AppSettings));
            const text = typeof antwort?.overallFeedback === 'string' ? antwort.overallFeedback.trim() : '';
            if (!text) throw new Error('Die KI hat kein Gesamtfeedback zurückgegeben.');
            setVorher({ overallFeedback: ergebnis.overallFeedback, geaendertNachGesamtfeedback: ergebnis.geaendertNachGesamtfeedback });
            aendere(e => mitGesamtfeedback(e, text));
        } catch (err) {
            meldeFehler(`Gesamtfeedback nicht angepasst: ${toErrorMessage(err)}`);
        } finally {
            setLaeuft(false);
        }
    };

    const rueckgaengig = () => {
        if (!vorher) return;
        aendere(e => ({ ...e, ...vorher }));
        setVorher(null);
    };

    return { laeuft, angepasst: vorher !== null, setze, anpassen, rueckgaengig };
}
