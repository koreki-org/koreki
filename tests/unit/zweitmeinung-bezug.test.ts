import { zweitmeinungsBezug, KRITERIEN_UEBERSCHRIFT } from '../../src/lib/zweitmeinung-bezug';
import { MODEL_SOLUTION_CONTEXT_HEADING } from '../../src/lib/task-utils';
import type { Task } from '../../src/types';

// Erfundene Aufgaben — keine Daten aus echten Klassenarbeiten.
describe('Massstab der KI-Zweitmeinung', () => {
    const teilaufgabe: Task = {
        name: 'Aufgabe 3b',
        content: 'Lösung: 12 Ohm',
        hauptaufgabe: { name: 'Aufgabe 3', stamm: 'Zwei Widerstände liegen in Reihe.' },
    };

    it('nimmt Rahmen, Stamm und Abschnitt der Aufgabe mit', () => {
        const bezug = zweitmeinungsBezug(teilaufgabe, 'Leitungen sind verlustfrei.');
        expect(bezug).toContain(`${MODEL_SOLUTION_CONTEXT_HEADING}\nLeitungen sind verlustfrei.`);
        expect(bezug).toContain('Zwei Widerstände liegen in Reihe.');
        expect(bezug).toContain('### Aufgabe 3b ###\nLösung: 12 Ohm');
        // Rahmen vor Stamm vor Abschnitt — wie in der Musterlösung der Korrektur.
        expect(bezug.indexOf('verlustfrei')).toBeLessThan(bezug.indexOf('in Reihe'));
        expect(bezug.indexOf('in Reihe')).toBeLessThan(bezug.indexOf('12 Ohm'));
    });

    it('hängt die Bewertungskriterien einer Rechenaufgabe an', () => {
        const bezug = zweitmeinungsBezug({
            ...teilaufgabe,
            targetGoal: {
                targetValue: 12, maxPoints: 3, unit: 'Ohm',
                criteria: [
                    { id: 'f', label: 'Formel', punktwert: 1, source: 'llm', targetIndex: 0 },
                    { id: 'e', label: 'Ergebnis mit Einheit', punktwert: 2, source: 'llm', targetIndex: 0 },
                ],
            },
        }, '');
        expect(bezug).toContain(`${KRITERIEN_UEBERSCHRIFT}\n- Formel: 1 P\n- Ergebnis mit Einheit: 2 P`);
        expect(bezug).not.toContain(MODEL_SOLUTION_CONTEXT_HEADING);
    });

    it('bleibt leer, wenn es keinen Massstab gibt', () => {
        expect(zweitmeinungsBezug(undefined, 'Rahmen')).toBe('');
        expect(zweitmeinungsBezug({ name: 'Aufgabe 1' }, '  ')).toBe('');
    });
});
