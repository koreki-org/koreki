import { calculatePercentageFromTasks, Task } from './logic';
import type { Analysis } from './excel/types';
import { kiVorschlag, punkteAlsZahl, weichtVomVorschlagAb } from './kulanz';
import { stripPangBlock } from './pdf-utils';
import type { GesamtfeedbackAufgabe } from './ai/gesamtfeedback-prompt';

/**
 * Das Gesamtfeedback einer Arbeit — und ob es noch zu den Aufgaben passt.
 *
 * ANLASS (21.12.2026, Andreas): Das Gesamtfeedback schreibt die KI einmal beim
 * Korrekturlauf. Aenderte die Lehrkraft danach Punkte oder Feedback einer
 * Aufgabe, auch per Zweitmeinung, blieb es stehen — und war in der App nirgends
 * zu sehen, stand aber im PDF, auf den Slips und in der Excel-Liste.
 *
 * Seitdem steht es im Reiter „Gesamt“, und wer eine Aufgabe aendert, hinterlaesst
 * hier ihren Namen. Die Liste leert sich, sobald die Lehrkraft das Gesamtfeedback
 * bearbeitet oder bestaetigt — dann hat sie es nach ihren Aenderungen gelesen.
 *
 * Fehlt die Liste ganz (`undefined`), wird sie aus den Punkten abgeleitet: Jede
 * Aufgabe, die vom Vorschlag der KI abweicht, wurde nach dem Gesamtfeedback
 * geaendert. Das traf Korrekturen, die vor dem Reiter gespeichert wurden — beim
 * ersten Test zeigte eine alte Korrektur mit Zweitmeinung keinen Hinweis
 * (Andreas, 21.12.2026). Fuer ein frisches Ergebnis der KI ergibt die Ableitung
 * nichts, es weicht noch nirgends ab. Geaendertes Feedback allein laesst sich
 * nicht ableiten; das sieht man erst ab diesem Stand. Bestaetigt die Lehrkraft,
 * bleibt deshalb eine LEERE Liste stehen, kein `undefined` — sonst kaeme der
 * abgeleitete Hinweis sofort zurueck.
 */

/** Der Reiter neben den Aufgaben. */
export const GESAMT_REITER = 'Gesamt';

/**
 * Aufgaben, deren Punkte oder Feedback sich unterscheiden. Der erkannte
 * Schuelertext zaehlt nicht: Ihn zu berichtigen aendert die Bewertung nicht.
 * Der Kulanz-Haken allein auch nicht — er aendert nur die Zeile unter der Aufgabe.
 */
export function geaenderteAufgaben(alt: Task[], neu: Task[]): string[] {
    return neu
        .filter(n => {
            const a = n.name ? alt.find(t => t.name === n.name) : undefined;
            if (!a) return false;
            return punkteAlsZahl(a.pointsObtained) !== punkteAlsZahl(n.pointsObtained) || (a.feedback ?? '') !== (n.feedback ?? '');
        })
        .map(n => n.name ?? '');
}

/** Aufgaben, die nach dem Gesamtfeedback geaendert wurden — vermerkt oder abgeleitet. */
export function geaendertNachGesamtfeedback(ergebnis: Analysis | null | undefined): string[] {
    if (!ergebnis) return [];
    return ergebnis.geaendertNachGesamtfeedback
        ?? (ergebnis.tasks ?? []).filter(weichtVomVorschlagAb).map(t => t.name ?? '');
}

/** Das Ergebnis mit den neuen Aufgaben der Lehrkraft: Prozentwert neu, Aenderungen vermerkt. */
export function mitNeuenAufgaben<T extends Analysis>(ergebnis: T, neu: Task[]): T {
    const bisher = geaendertNachGesamtfeedback(ergebnis);
    const dazu = geaenderteAufgaben(ergebnis.tasks ?? [], neu).filter(n => !bisher.includes(n));
    const liste = [...bisher, ...dazu];
    return {
        ...ergebnis,
        tasks: neu,
        overallMatchPercentage: calculatePercentageFromTasks(neu),
        ...(liste.length > 0 || ergebnis.geaendertNachGesamtfeedback ? { geaendertNachGesamtfeedback: liste } : {})
    };
}

/** Das Gesamtfeedback der Lehrkraft — bearbeitet oder bestaetigt, es passt jetzt. */
export function mitGesamtfeedback<T extends Analysis>(ergebnis: T, text: string): T {
    return { ...ergebnis, overallFeedback: text, geaendertNachGesamtfeedback: [] };
}

/** „Vor deinen Änderungen an Aufgabe 2 und Aufgabe 3 geschrieben.“ — leer, wenn es passt. */
export function veraltetHinweis(ergebnis: Analysis | null | undefined): string {
    const namen = geaendertNachGesamtfeedback(ergebnis);
    if (namen.length === 0) return '';
    const liste = namen.length === 1
        ? namen[0]
        : `${namen.slice(0, -1).join(', ')} und ${namen[namen.length - 1]}`;
    return `Vor deinen Änderungen an ${liste} geschrieben.`;
}

/**
 * Der Auftrag fuer „An Änderungen anpassen“: bisheriger Text und die Aufgaben, wie
 * die Lehrkraft sie stehen hat. Ohne Engine-Block im Feedback — der geht auch
 * nicht an Schueler (`stripPangBlock`).
 */
export function anpassungsAuftrag(ergebnis: Analysis): { gesamtfeedback: string; aufgaben: GesamtfeedbackAufgabe[] } {
    const geaendert = geaendertNachGesamtfeedback(ergebnis);
    return {
        gesamtfeedback: ergebnis.overallFeedback ?? '',
        aufgaben: (ergebnis.tasks ?? []).map(t => ({
            name: t.name ?? '',
            punkte: punkteAlsZahl(t.pointsObtained),
            maxPunkte: punkteAlsZahl(t.maxPoints),
            ...(weichtVomVorschlagAb(t) ? { kiPunkte: kiVorschlag(t) } : {}),
            feedback: stripPangBlock(t.feedback ?? ''),
            geaendert: geaendert.includes(t.name ?? '')
        }))
    };
}
