import { expertenAbschnitt, type StructuredPrompt } from './prompt-builder';
import { skillsAbschnitt, type EigeneSkills } from './skills-abschnitt';
import { setzeEin } from '../prompt-placeholder';
import gesamtfeedbackSystem from '../../prompts/gesamtfeedback/system.md';
import gesamtfeedbackUser from '../../prompts/gesamtfeedback/user.md';

/**
 * Das Gesamtfeedback an die Aenderungen der Lehrkraft anpassen lassen.
 *
 * ANLASS (21.12.2026, Andreas): Nach geaenderten Aufgaben passte das Gesamtfeedback
 * nicht mehr. Neu schreiben lassen haette anders geklungen als bei den anderen
 * Arbeiten; deshalb bekommt das Modell den bisherigen Text und passt nur an, was
 * nicht mehr stimmt (Regeln in `prompts/gesamtfeedback/system.md`).
 *
 * Die Schuelerantworten gehen bewusst NICHT mit: Mit ihnen bildet sich das Modell
 * ein eigenes Urteil und kann der Lehrkraft widersprechen — genau der Fehler, der
 * hier behoben werden soll. Grundlage ist, was sie freigegeben hat.
 *
 * Expertise und Skills gehen mit wie bei der Korrektur, damit Anrede und
 * Feedback-Stil dieselben bleiben.
 */

/** Eine Aufgabe, wie die Lehrkraft sie stehen hat. Der Code setzt nur Tatsachen ein. */
export interface GesamtfeedbackAufgabe {
    name: string;
    punkte: number;
    maxPunkte: number;
    /** Nur, wenn die Lehrkraft vom Vorschlag der KI abweicht. */
    kiPunkte?: number;
    /** Ohne den Engine-Block (`stripPangBlock`) — der gehoert nicht zum Schueler-Feedback. */
    feedback: string;
    geaendert: boolean;
}

const deutsch = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });

function aufgabenText(aufgaben: GesamtfeedbackAufgabe[]): string {
    return aufgaben.map(a => {
        const marke = a.geaendert ? ' [geändert]' : '';
        const ki = a.kiPunkte !== undefined ? ` (Vorschlag der KI: ${deutsch(a.kiPunkte)} P)` : '';
        return `- ${a.name}${marke}: ${deutsch(a.punkte)} von ${deutsch(a.maxPunkte)} P${ki}\n  Feedback: """${a.feedback.trim()}"""`;
    }).join('\n');
}

export function buildGesamtfeedbackPrompt(
    gesamtfeedback: string,
    aufgaben: GesamtfeedbackAufgabe[],
    customPrompt?: string,
    activeSkillIds?: string[],
    customSkills?: EigeneSkills
): StructuredPrompt {
    let system = setzeEin(gesamtfeedbackSystem, '{{expertInstructions}}', expertenAbschnitt(customPrompt));
    system = setzeEin(system, '{{activeSkills}}', skillsAbschnitt(activeSkillIds, customSkills));
    let user = setzeEin(gesamtfeedbackUser, '{{gesamtfeedback}}', gesamtfeedback.trim());
    user = setzeEin(user, '{{aufgaben}}', aufgabenText(aufgaben));
    return { system, user };
}
