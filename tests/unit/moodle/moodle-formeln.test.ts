/**
 * Formeln aus dem Moodle-Formeleditor (Layer 1). Alle Werte erfunden.
 */
import { formelnAusMoodle } from '@/lib/moodle/moodle-formeln';
import { arbeitenAusMoodle, vorschauAus } from '@/lib/moodle/moodle-import';
import type { MoodleFrageImVersuch, MoodleVersuche } from '@/lib/moodle/moodle-schemas';

describe('formelnAusMoodle', () => {
    it('macht aus \\( … \\) und \\[ … \\] die Schreibweise, die Koreki anzeigt', () => {
        expect(formelnAusMoodle('Es gilt \\( I = \\frac{U}{R} \\) immer.')).toBe('Es gilt $I = \\frac{U}{R}$ immer.');
        expect(formelnAusMoodle('\\[ U_{ges} = U_1 + U_2 \\]')).toBe('$$U_{ges} = U_1 + U_2$$');
        expect(formelnAusMoodle('a) \\(R_1\\)\nb) \\(R_2\\)')).toBe('a) $R_1$\nb) $R_2$');
    });

    it('Hoch- und Tiefstellung, wie das Plugin ab 0.5 sie liefert, wird zur Formel am Wort', () => {
        expect(formelnAusMoodle('1,2 · 10\\(^{2}\\) Ω und R\\(_{ges}\\)')).toBe('1,2 · 10$^{2}$ Ω und R$_{ges}$');
        expect(formelnAusMoodle('e\\(^{\\{x\\}\\_\\$}\\)')).toBe('e$^{\\{x\\}\\_\\$}$');
    });

    it('wertet nichts im Schülertext als Ersatzmuster aus und lässt Text ohne Formel stehen', () => {
        expect(formelnAusMoodle("\\( $& $' $$ \\)")).toBe("$$& $' $$$");
        expect(formelnAusMoodle('Kostet 5 $ und R1 + R2')).toBe('Kostet 5 $ und R1 + R2');
    });

    it('gilt für Antwort, Fragetext und Erwartungshorizont beim Holen', () => {
        const frage: MoodleFrageImVersuch = {
            slot: 1, questionid: 1, qtype: 'essay', autograded: false, name: 'F', questiontext: 'Berechne \\( I \\).',
            graderinfo: '\\( I = \\frac{U}{R} \\) (1 P)', maxmark: 1, mark: null, state: 'needsgrading',
            response: 'Also \\( I = \\frac{24}{120} \\)', attachments: 0, images: 0, drawing: '',
        };
        const daten: MoodleVersuche = { quizname: 'T', attempts: [{ attemptid: 1, attempt: 1, userid: 1, fullname: 'P', timefinish: 0, sumgrades: null, slots: [frage] }] };
        expect(vorschauAus(daten).freitext[0]).toMatchObject({ text: 'Berechne $I$.', erwartung: '$I = \\frac{U}{R}$ (1 P)' });
        expect(arbeitenAusMoodle(7, daten, [{ name: 'Aufgabe 1' }])[0].tasks?.[0].content).toBe('Also $I = \\frac{24}{120}$');
    });
});
