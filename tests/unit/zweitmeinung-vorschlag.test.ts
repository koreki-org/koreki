import { leseVorschlag, aendertBewertung } from '../../src/lib/zweitmeinung-vorschlag';

// Erfundene Antworten — keine Daten aus echten Klassenarbeiten.
describe('Vorschlag der KI-Zweitmeinung lesen', () => {
    it('liest die vorgesehene Form und entfernt das Tag aus dem Text', () => {
        const v = leseVorschlag('Der Ansatz stimmt.\n\n<grading_proposal points="2.5">Gut begründet.</grading_proposal>', 3);
        expect(v).toEqual({ points: 2.5, feedback: 'Gut begründet.', cleanText: 'Der Ansatz stimmt.' });
    });

    it('toleriert Komma, Einheit, Anführungszeichen und Leerzeichen', () => {
        expect(leseVorschlag('<grading_proposal points="2,5 P">x</grading_proposal>', 3)?.points).toBe(2.5);
        expect(leseVorschlag("<grading_proposal points='2'>x</grading_proposal>", 3)?.points).toBe(2);
        expect(leseVorschlag('<grading_proposal points = 1 >x</grading_proposal>', 3)?.points).toBe(1);
        expect(leseVorschlag('<grading_proposal points="3 Punkte">x</grading_proposal>', 3)?.points).toBe(3);
    });

    it('liest auch eine abgeschnittene Antwort ohne Schluss-Tag', () => {
        expect(leseVorschlag('Text <grading_proposal points="1.5">Feedback bricht ab', 3))
            .toMatchObject({ points: 1.5, feedback: 'Feedback bricht ab', cleanText: 'Text' });
    });

    it('setzt Punkte auf 0 bis Höchstpunktzahl', () => {
        expect(leseVorschlag('<grading_proposal points="5">x</grading_proposal>', 3)?.points).toBe(3);
    });

    it('ohne Tag oder ohne Zahl: kein Vorschlag', () => {
        expect(leseVorschlag('Ich würde 2 Punkte geben.', 3)).toBeNull();
        expect(leseVorschlag('<grading_proposal points="EMPFEHLUNG">x</grading_proposal>', 3)).toBeNull();
    });

    it('erkennt, ob der Vorschlag etwas ändert', () => {
        expect(aendertBewertung({ points: 2, feedback: 'Gut.' }, 2, 'Gut.')).toBe(false);
        expect(aendertBewertung({ points: 2, feedback: 'Gut. ' }, 2, 'Gut.')).toBe(false);
        expect(aendertBewertung({ points: 2.5, feedback: 'Gut.' }, 2, 'Gut.')).toBe(true);
        expect(aendertBewertung({ points: 2, feedback: 'Besser.' }, 2, 'Gut.')).toBe(true);
    });
});
