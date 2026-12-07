import { useEffect, useState } from 'react';
import type { BatchFile } from '@/types';
import { fuegeArbeitenHinzu, type Task } from '@/lib/logic';
import { toErrorMessage, isAbortError } from '@/lib/error-message';
import { meldeErfolg, meldeFehler, meldeHinweis } from '@/lib/notify';
import { isLocalInstance } from '@/lib/env-context';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import { holeMoodleTests, holeMoodleVersuche } from '@/lib/moodle/moodle-client';
import { ladeMoodleStand, MOODLE_STAND_GEAENDERT } from '@/lib/moodle/moodle-verbindung';
import { arbeitenAusMoodle, musterloesungAusMoodle, ohneSchonGeladene, vorschauAus } from '@/lib/moodle/moodle-import';
import type { MoodleTest, MoodleVersuche } from '@/lib/moodle/moodle-schemas';
import { offeneZeichnungen } from '@/lib/moodle/moodle-zeichnung';

/**
 * Was „Aus Moodle holen“ von der Korrektur braucht — dieselben Motoren wie Datei-Upload und Musterlösung.
 * `useFileProcessor` erfüllt das; `app.tsx` reicht ihn nur durch.
 */
export interface MoodleMotor {
    handleModelUpload: (datei: File, isScan: boolean) => Promise<void>;
    startExtraction: (items: BatchFile[], auchFertige?: boolean) => Promise<void>;
}

export type MoodleSchritt =
    | { art: 'zu' }
    | { art: 'liste'; tests: MoodleTest[] | null }
    | { art: 'vorschau'; test: MoodleTest; daten: MoodleVersuche | null };

/**
 * Ablauf des Fensters „Aus Moodle holen“ (06.12.2026).
 *
 * Arbeiten werden ANGEHÄNGT wie jeder Upload (`fuegeArbeitenHinzu`), schon geladene Versuche erkennt
 * Koreki an der Moodle-Kennung. Die Musterlösung aus Moodle ersetzt die Aufgabenstruktur — dafür gelten
 * dieselben Tore wie bei `useMusterloesungAnnahme`: gesperrt, sobald korrigiert wird oder wurde
 * (`musterGesperrt`); das Ersetzen einer geladenen sagt das Fenster selbst an, statt eine zweite
 * Rückfrage zu öffnen (keine Dialog-Ketten, `koreki-design-system` §1).
 */
export function useMoodleImport(motor: MoodleMotor | undefined) {
    const [verbunden, setVerbunden] = useState(false);
    const [schritt, setSchritt] = useState<MoodleSchritt>({ art: 'zu' });
    const [fehler, setFehler] = useState<string | null>(null);
    const batchFiles = useBatchStore(s => s.batchFiles);
    const hatMusterloesung = useDashboardStore(s => !!s.modelSolution);
    const musterGesperrt = batchFiles.some(f => f.status === 'done' || f.status === 'processing');

    // An `hatMotor`, nicht an `motor`: `useFileProcessor` liefert bei jedem Zeichnen ein neues Objekt —
    // sonst fragte jedes Zeichnen den Server nach dem Stand (im Browser beobachtet, 06.12.2026).
    const hatMotor = !!motor;
    useEffect(() => {
        if (!hatMotor || !isLocalInstance()) return;
        let aktiv = true;
        const pruefe = () => ladeMoodleStand()
            .then(stand => { if (aktiv) setVerbunden(stand.schluesselGespeichert); })
            .catch(() => { if (aktiv) setVerbunden(false); });
        pruefe();
        window.addEventListener(MOODLE_STAND_GEAENDERT, pruefe);
        return () => { aktiv = false; window.removeEventListener(MOODLE_STAND_GEAENDERT, pruefe); };
    }, [hatMotor]);

    const lade = async <T,>(holen: () => Promise<T>, fertig: (wert: T) => void) => {
        setFehler(null);
        try {
            fertig(await holen());
        } catch (err) {
            if (!isAbortError(err)) setFehler(toErrorMessage(err, 'Moodle hat nicht geantwortet.'));
        }
    };

    const oeffne = () => {
        setSchritt({ art: 'liste', tests: null });
        void lade(() => holeMoodleTests(), tests => setSchritt(s => (s.art === 'liste' ? { art: 'liste', tests } : s)));
    };

    const waehle = (test: MoodleTest) => {
        setSchritt({ art: 'vorschau', test, daten: null });
        void lade(() => holeMoodleVersuche(test.cmid), daten =>
            setSchritt(s => (s.art === 'vorschau' && s.test.cmid === test.cmid ? { ...s, daten } : s)));
    };

    const zurueck = () => oeffne();
    const schliesse = () => { setSchritt({ art: 'zu' }); setFehler(null); };

    const hole = async (mitMusterloesung: boolean) => {
        if (schritt.art !== 'vorschau' || !schritt.daten || !motor) return;
        const { test, daten } = schritt;
        schliesse();

        let aufgaben: Task[] | null = null;
        if (mitMusterloesung && !musterGesperrt) {
            const vorher = useDashboardStore.getState().tasksLayout;
            const text = musterloesungAusMoodle(daten.quizname, vorschauAus(daten).freitext);
            await motor.handleModelUpload(new File([text], `${daten.quizname || 'Moodle-Test'}.md`, { type: 'text/markdown' }), false);
            aufgaben = useDashboardStore.getState().tasksLayout;
            // Das Einlesen meldet seinen Fehler selbst; ohne Aufgabenstruktur ließen sich die Arbeiten nicht zuordnen.
            if (aufgaben === vorher) { meldeHinweis('Die Arbeiten sind nicht geholt, weil die Musterlösung nicht eingelesen wurde.'); return; }
        }

        const { neu, doppelt } = ohneSchonGeladene(arbeitenAusMoodle(test.cmid, daten, aufgaben), useBatchStore.getState().batchFiles);
        useBatchStore.getState().setBatchFiles(prev => fuegeArbeitenHinzu(prev, neu).liste);
        const ohneAufgaben = neu.filter(a => !a.tasks?.length).length;
        const mitZeichnung = neu.filter(a => offeneZeichnungen(a).length > 0).length;
        const teile = neu.length === 0
            ? [`Alle ${doppelt} Arbeit(en) aus „${daten.quizname}“ waren schon geladen.`]
            : [`${neu.length} Arbeit(en) aus „${daten.quizname}“ geholt.`, ...(doppelt > 0 ? [`${doppelt} waren schon geladen.`] : [])];
        if (mitZeichnung > 0) teile.push('Koreki liest jetzt die Zeichnungen.');
        if (ohneAufgaben > 0) teile.push('Koreki ordnet die Antworten jetzt den Aufgaben zu.');
        (neu.length > 0 ? meldeErfolg : meldeHinweis)(teile.join(' '));
        if (ohneAufgaben > 0 || mitZeichnung > 0) {
            try { await motor.startExtraction(useBatchStore.getState().batchFiles); }
            catch (err) { meldeFehler(toErrorMessage(err, mitZeichnung > 0 ? 'Lesen oder Zuordnen ist fehlgeschlagen.' : 'Die Zuordnung ist fehlgeschlagen.')); }
        }
    };

    return { sichtbar: !!motor && verbunden, schritt, fehler, hatMusterloesung, musterGesperrt, oeffne, waehle, zurueck, schliesse, hole };
}
