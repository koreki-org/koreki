import { useState } from 'react';
import type { BatchFile } from '@/types';
import { askConfirmation } from '@/lib/confirm-dialog';
import { meldeErfolg, meldeFehler, meldeHinweis } from '@/lib/notify';
import { toErrorMessage } from '@/lib/error-message';
import { erzeugeBestaetigungsEintrag, erzeugeMoodleEintrag } from '@/lib/ai-protocol';
import { pruefBestaetigung } from '@/lib/geprueft';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { trageInMoodleEin } from '@/lib/moodle/moodle-client';
import { ausgelassenText, eintragPlanFuer, eintragStand, type MoodleBewertung } from '@/lib/moodle/moodle-eintrag';

interface Auftrag { idx: number; attemptid: number; bewertungen: MoodleBewertung[]; abdruck: string }

const arbeitenText = (n: number) => (n === 1 ? '1 Arbeit' : `${n} Arbeiten`);

/**
 * „In Moodle eintragen“ (06.12.2026): Punkte und Feedback der geprüften Moodle-Arbeiten zurück.
 *
 * Fragt vorher, denn danach gelten die Punkte in Moodle als Bewertung und ersetzen, was dort für diese
 * Fragen stand. Ist nicht jede Arbeit als geprüft markiert, bittet dieselbe Rückfrage um die Bestätigung wie
 * der Export — wer sie gibt, wird beim Export nicht noch einmal gefragt (und umgekehrt). Arbeitet Arbeit für Arbeit; schlägt eine fehl, laufen die übrigen weiter, und nur
 * vollständig eingetragene Arbeiten gelten als eingetragen. Jede eingetragene Aufgabe kommt ins Protokoll.
 */
export function useMoodleEintragen() {
    const arbeiten = useBatchStore(s => s.batchFiles);
    const [laeuft, setLaeuft] = useState(false);
    const ausMoodle = arbeiten.filter(a => a.moodle);
    const offen = ausMoodle.filter(a => eintragPlanFuer(a)?.art === 'bereit' && eintragStand(a) !== 'eingetragen').length;

    const trageEin = async () => {
        const bestand = useBatchStore.getState().batchFiles;
        const auftraege: Auftrag[] = [];
        const plaene = bestand.flatMap((arbeit, idx) => {
            const plan = eintragPlanFuer(arbeit);
            if (!plan || !arbeit.moodle) return [];
            if (plan.art === 'bereit' && eintragStand(arbeit) === 'eingetragen') return [];
            if (plan.art === 'bereit') auftraege.push({ idx, attemptid: arbeit.moodle.attemptid, bewertungen: plan.bewertungen, abdruck: plan.abdruck });
            return [plan];
        });
        const ausgelassen = ausgelassenText(plaene);
        if (auftraege.length === 0) {
            meldeHinweis(ausgelassen ? `Nichts einzutragen.\n\n${ausgelassen}` : 'Alle Arbeiten stehen schon so in Moodle.');
            return;
        }
        const fragen = auftraege.reduce((n, a) => n + a.bewertungen.length, 0);
        const store = useBatchStore.getState();
        const bitte = store.bewertungenBestaetigt ? null : pruefBestaetigung(auftraege.map(a => bestand[a.idx]));
        if (!(await askConfirmation({
            title: 'In Moodle eintragen',
            message: `Punkte und Feedback von ${arbeitenText(auftraege.length)} (${fragen} Fragen) gehen nach Moodle `
                + 'und ersetzen dort die Bewertung dieser Fragen.' + (bitte ? `\n\n${bitte}` : '')
                + (ausgelassen ? `\n\nNicht dabei:\n${ausgelassen}` : ''),
        }))) return;
        if (bitte) store.protokollAnhaengen([erzeugeBestaetigungsEintrag(auftraege.length)]);
        store.setBewertungenBestaetigt(true);

        setLaeuft(true);
        const fehler: string[] = [];
        let fertig = 0;
        for (const auftrag of auftraege) {
            try {
                for (const b of auftrag.bewertungen) {
                    await trageInMoodleEin(auftrag.attemptid, b.slot, b.punkte, b.kommentar);
                    useBatchStore.getState().protokollAnhaengen([erzeugeMoodleEintrag(auftrag.idx + 1, b.aufgabe, b.punkte, b.max)]);
                }
                const eingetragen = { am: new Date().toISOString(), abdruck: auftrag.abdruck };
                useBatchStore.getState().setBatchFiles(prev => prev.map((f: BatchFile) =>
                    f.moodle?.attemptid === auftrag.attemptid ? { ...f, moodle: { ...f.moodle, eingetragen } } : f));
                fertig++;
            } catch (err) {
                fehler.push(`Schüler #${auftrag.idx + 1}: ${toErrorMessage(err, 'Moodle hat nicht geantwortet.')}`);
            }
        }
        setLaeuft(false);
        if (fehler.length === 0) meldeErfolg(`${arbeitenText(fertig)} in Moodle eingetragen.`);
        else meldeFehler(`${arbeitenText(fertig)} eingetragen, ${fehler.length} nicht:\n\n${fehler.join('\n')}`);
    };

    return { sichtbar: ausMoodle.length > 0, offen, laeuft, trageEin };
}
