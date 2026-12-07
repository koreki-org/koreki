import type { BatchFile } from '@/types';
import { KI_HINWEIS_KURZ } from '@/lib/ai-disclosure';
import { mitKulanzZeile } from '@/lib/kulanz';
import type { Task } from '@/lib/logic';
import { stripPangBlock } from '@/lib/pdf-utils';

/**
 * Was von einer Arbeit nach Moodle geht — und ob es schon dort ist (06.12.2026).
 *
 * Reine Umformung; das Eintragen selbst macht `useMoodleEintragen`.
 *
 * Eingetragen wird jede korrigierte Arbeit. Ist nicht jede als geprüft markiert, fragt `useMoodleEintragen`
 * wie der Export nach (`pruefBestaetigung`, Andreas 07.12.2026). Bis dahin galt „nur geprüfte“ — strenger als
 * der Export, ohne dass es einen Grund dafür gab: In Moodle wie auf Papier sind die Punkte danach Bewertung.
 *
 * Je Frage braucht Koreki die Aufgaben, aus denen die Punkte kommen. Die stehen in der Kennung, wenn die
 * Musterlösung aus Moodle kam: eine Aufgabe oder — bei a), b), c) in einem Antwortfeld — mehrere
 * Teilaufgaben. Deren Punkte werden summiert, ihr Feedback steht untereinander in einem Kommentar
 * (07.12.2026). Bei eigener Musterlösung fehlt die Zuordnung, bis es die Zuordnungstabelle gibt; solche
 * Arbeiten werden nicht eingetragen, statt zu raten.
 */

export interface MoodleBewertung {
    slot: number;
    aufgabe: string;
    punkte: number;
    max: number | null;
    kommentar: string;
}

export type EintragPlan =
    | { art: 'bereit'; bewertungen: MoodleBewertung[]; abdruck: string }
    | { art: 'nicht-korrigiert' }
    | { art: 'ohne-zuordnung' }
    | { art: 'abweichung'; grund: string };

const zahl = (wert: number | string | undefined): number => Number(String(wert ?? '').replace(',', '.'));

/**
 * Feedback als Moodle-Kommentar (HTML): Sonderzeichen entschärft, Zeilenumbrüche erhalten.
 *
 * Der Kommentar ist eine Ausgabe für Schüler wie PDF und Slips — also derselbe Weg: ohne den technischen
 * Block der Rechenkette, mit der Kulanz-Zeile. Im ersten Lauf gegen Moodle stand der Rechenketten-Block
 * samt Tabelle im Kommentar (06.12.2026).
 *
 * Und wie jede Ausgabe mit der Kennzeichnung als KI-generiert (Art. 50, `lib/ai-disclosure`): Der Kommentar
 * erreicht die Schülerin oder den Schüler in Moodle ohne Datei, also ohne Dateieigenschaften — die Zeile darunter
 * ist dort die einzige Herkunftsangabe (07.12.2026, beim Entwurf der Betriebsanleitung aufgefallen). Ein leerer
 * Kommentar bleibt leer: Dann lässt Moodle den bisherigen stehen, und von Koreki steht nichts darin.
 */
const alsHtml = (text: string): string => text.trim()
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/\r?\n/g, '<br>');

const feedbackHtml = (task: Task): string => alsHtml(mitKulanzZeile(stripPangBlock(task.feedback ?? ''), task));

/**
 * Bei Teilaufgaben steht jedes Feedback unter dem Namen seiner Teilaufgabe, die Kennzeichnung einmal am Ende.
 * Eine Teilaufgabe ohne Feedback fällt weg; ohne jedes Feedback bleibt der Kommentar leer.
 */
export function alsMoodleKommentar(tasks: Task | Task[]): string {
    const liste = Array.isArray(tasks) ? tasks : [tasks];
    const teile = liste.length === 1
        ? [feedbackHtml(liste[0])]
        : liste.map(t => ({ name: alsHtml(t.name ?? ''), text: feedbackHtml(t) }))
            .map(t => (t.text ? `<strong>${t.name}</strong><br>${t.text}` : ''));
    const text = teile.filter(Boolean).join('<br><br>');
    return text ? `${text}<br><br><em>${KI_HINWEIS_KURZ}</em>` : '';
}

export function eintragPlanFuer(arbeit: BatchFile): EintragPlan | null {
    const kennung = arbeit.moodle;
    if (!kennung) return null;
    if (arbeit.status !== 'done' || !arbeit.result) return { art: 'nicht-korrigiert' };
    const ziele = kennung.slots.map(s => s.teilaufgaben ?? (s.aufgabe ? [s.aufgabe] : []));
    if (ziele.length === 0 || ziele.some(namen => namen.length === 0)) return { art: 'ohne-zuordnung' };

    const bewertungen: MoodleBewertung[] = [];
    for (let i = 0; i < kennung.slots.length; i++) {
        const { slot, punkte: moodleMax } = kennung.slots[i];
        const aufgabe = ziele[i].join(', ');
        const tasks: Task[] = [];
        let punkte = 0;
        let max: number | null = 0;
        for (const name of ziele[i]) {
            const task = arbeit.result.tasks?.find(t => t.name === name);
            if (!task) return { art: 'abweichung', grund: `„${name}“ fehlt im Ergebnis.` };
            const erreicht = zahl(task.pointsObtained);
            if (!Number.isFinite(erreicht)) return { art: 'abweichung', grund: `„${name}“ hat keine Punkte.` };
            tasks.push(task);
            punkte += erreicht;
            max = max === null || task.maxPoints === undefined || task.maxPoints === '' ? null : max + zahl(task.maxPoints);
        }
        punkte = Math.round(punkte * 100) / 100;
        // Nicht umrechnen: Wer hier skaliert, trägt in Moodle Punkte ein, die die Lehrkraft so nie gesehen hat.
        if (moodleMax !== undefined && max !== null && Math.abs(max - moodleMax) > 1e-6) {
            return { art: 'abweichung', grund: `„${aufgabe}“ hat in Koreki ${max} P, in Moodle ${moodleMax} P.` };
        }
        bewertungen.push({ slot, aufgabe, punkte, max: moodleMax ?? max, kommentar: alsMoodleKommentar(tasks) });
    }
    return { art: 'bereit', bewertungen, abdruck: JSON.stringify(bewertungen.map(b => [b.slot, b.punkte, b.kommentar])) };
}

/** Steht in Moodle, was Koreki gerade zeigt? `null`: noch nie eingetragen. */
export function eintragStand(arbeit: BatchFile): 'eingetragen' | 'geaendert' | null {
    const eingetragen = arbeit.moodle?.eingetragen;
    if (!eingetragen) return null;
    const plan = eintragPlanFuer(arbeit);
    return plan?.art === 'bereit' && plan.abdruck === eingetragen.abdruck ? 'eingetragen' : 'geaendert';
}

const GRUND: Record<Exclude<EintragPlan['art'], 'bereit' | 'abweichung'>, string> = {
    'nicht-korrigiert': 'noch nicht korrigiert',
    // Zwei Ursachen, eine Folge. Bis zum 07.12.2026 nannte die Meldung nur die eigene Musterlösung —
    // auch dann, wenn die Musterlösung aus Moodle kam.
    'ohne-zuordnung': 'Koreki weiß nicht, welche Aufgabe zu welcher Moodle-Frage gehört (eigene Musterlösung, oder Aufgaben ohne Fragennummer)',
};

/** Warum Arbeiten ausgelassen werden — zusammengefasst, für Rückfrage und Meldung. */
export function ausgelassenText(plaene: EintragPlan[]): string {
    const zaehler = new Map<string, number>();
    for (const plan of plaene) {
        if (plan.art === 'bereit') continue;
        const grund = plan.art === 'abweichung' ? `Punkte passen nicht (${plan.grund})` : GRUND[plan.art];
        zaehler.set(grund, (zaehler.get(grund) ?? 0) + 1);
    }
    return Array.from(zaehler).map(([grund, n]) => `${n} ${n === 1 ? 'Arbeit' : 'Arbeiten'}: ${grund}`).join('\n');
}
