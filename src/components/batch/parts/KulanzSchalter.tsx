import React from 'react';
import { Checkbox } from '../../ui/Checkbox';
import { Task } from '../../../types';
import { cn } from '@/lib/utils';
import { kannKulanz, kiVorschlag, kulanzZeile, weichtVomVorschlagAb } from '@/lib/kulanz';

/**
 * Die Farbe der Kulanz — Haekchen UND Punktzahl tragen sie, damit man beim
 * Blaettern sieht, wo Kulanz drin ist.
 *
 * Gruen (Andreas, 30.11.2026, an Bildern gegen Violett und Bernstein): In der
 * Schule korrigiert die Zweitkorrektur in Gruen — und hier ueberstimmt die
 * Lehrkraft den Vorschlag der KI. Bernstein schied aus, es ist die Farbe von
 * „KI unsicher“ direkt daneben.
 */
export const KULANZ_FARBE = { zahl: 'text-success', haken: 'accent-success' } as const;

/** „KI: 2 P“ neben den Punkten — nur, wenn die Lehrkraft davon abweicht. */
export const KiVorschlag: React.FC<{ task: Task }> = ({ task }) => {
    if (!weichtVomVorschlagAb(task)) return null;
    return (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums whitespace-nowrap" title="Vorschlag der KI">
            KI: {kiVorschlag(task).toLocaleString('de-DE')} P
        </span>
    );
};

/**
 * „+0,5 P aus Kulanz“ unter dem Feedback — derselbe Text wie in PDF, Slips,
 * Excel und Moodle (`kulanzZeile`), nur hier in der Kulanz-Farbe.
 *
 * ANLASS (21.12.2026, Andreas): Die Zeile kam erst beim Export dazu, in der
 * Pruefansicht stand sie nirgends — man sah nicht, was beim Schueler ankommt.
 * Sie steht bewusst NICHT im Feedback-Text: Dort bliebe sie stehen, wenn der
 * Haken wieder herausgenommen wird.
 */
export const KulanzZeile: React.FC<{ task: Task }> = ({ task }) => {
    const zeile = kulanzZeile(task);
    if (!zeile) return null;
    return <p className={cn('text-sm', KULANZ_FARBE.zahl)}>{zeile}</p>;
};

interface KulanzSchalterProps {
    task: Task;
    onUmschalten: (an: boolean) => void;
}

/**
 * Haekchen „Kulanz“: angehakt heisst, alles ueber dem KI-Vorschlag ist Kulanz.
 *
 * Erscheint ERST, wenn die Punkte ueber dem Vorschlag liegen — an jeder Aufgabe
 * stehend ueberlud es die Kopfzeile (Andreas, 30.11.2026). Ein Haekchen statt
 * eines Knopfs, weil ein Knopf „Kulanz“ nicht sagt, ob sie an oder aus ist.
 * Es erscheint angehakt (Andreas, 30.11.2026): Der haeufige Fall ist der
 * Grenzfall. Korrigiert die Lehrkraft einen Fehler der KI, nimmt sie den Haken
 * heraus — sonst stuende „aus Kulanz“ im Feedback der Schueler.
 */
export const KulanzSchalter: React.FC<KulanzSchalterProps> = ({ task, onUmschalten }) => {
    const an = !!task.kulanz;
    if (!kannKulanz(task) && !an) return null;
    return (
        <label
            className={cn('flex items-center gap-1.5 text-xs cursor-pointer select-none whitespace-nowrap', an ? KULANZ_FARBE.zahl : 'text-muted-foreground')}
            title={an ? 'Die Punkte über dem KI-Vorschlag sind als Kulanz gekennzeichnet' : 'Punkte über dem KI-Vorschlag als Kulanz kennzeichnen'}
            onClick={(e) => e.stopPropagation()}
        >
            <Checkbox
                checked={an}
                onChange={(e) => onUmschalten(e.target.checked)}
                className={cn('h-3.5 w-3.5', KULANZ_FARBE.haken)}
            />
            Kulanz
        </label>
    );
};
