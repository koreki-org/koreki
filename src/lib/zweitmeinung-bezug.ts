import type { Task } from '../types';
import { composeModelSolution } from './task-utils';

/**
 * Der Maßstab, an dem die Zweitmeinung eine Bewertung misst.
 * ⚖️
 *
 * Die Zweitmeinung soll nach denselben Maßstäben prüfen wie die Korrektur
 * (`second-opinion/system.md`, Regel 5). Bis zum 21.12.2026 bekam sie aber nur
 * `content` der einen Aufgabe. Die Korrektur sieht die ganze Musterlösung, also
 * auch den gemeinsamen Rahmen, den Stamm der Hauptaufgabe und bei Rechenaufgaben
 * die Bewertungskriterien, nach denen sie die Punkte verteilt. Bei einer Teilaufgabe
 * wusste die Zweitmeinung also nicht, worum es in der Hauptaufgabe geht, und sie
 * prüfte gegen einen anderen Maßstab als die Korrektur.
 *
 * Bewusst nicht die ganze Musterlösung: Die Zweitmeinung bespricht EINE Aufgabe,
 * und Lösungen anderer Aufgaben verleiten dazu, nach der falschen zu urteilen.
 * Der Aufbau ist derselbe wie in der Musterlösung der Korrektur
 * (`composeModelSolution`), nur auf diese eine Aufgabe beschränkt.
 */

/** Überschrift der Kriterien im Bezugstext — im Stil der übrigen Abschnitte. */
export const KRITERIEN_UEBERSCHRIFT = '### Bewertungskriterien ###';

/** Die Kriterien, nach denen die Korrektur einer Rechenaufgabe die Punkte verteilt. */
function kriterienVon(aufgabe: Task): string {
    const kriterien = aufgabe.targetGoal?.criteria;
    if (!Array.isArray(kriterien) || kriterien.length === 0) return '';
    const zeilen = kriterien.map(k => `- ${k.label}: ${k.punktwert} P`);
    return `${KRITERIEN_UEBERSCHRIFT}\n${zeilen.join('\n')}`;
}

/**
 * Rahmen, Stamm, Abschnitt und Kriterien der Aufgabe als ein Text. Leer, wenn es
 * nichts davon gibt — dann setzt der Prompt „Keine Angabe" ein.
 */
export function zweitmeinungsBezug(aufgabe: Task | undefined, rahmen: string): string {
    if (!aufgabe) return '';
    const abschnitt = (aufgabe.content || '').trim();
    const stamm = aufgabe.hauptaufgabe?.stamm.trim() ?? '';
    const kriterien = kriterienVon(aufgabe);
    if (!abschnitt && !stamm && !rahmen.trim() && !kriterien) return '';

    const musterloesung = composeModelSolution(rahmen, [abschnitt], [aufgabe]);
    return kriterien ? `${musterloesung}\n\n${kriterien}` : musterloesung;
}
