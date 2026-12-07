/**
 * Zeichnungen aus Moodle: was noch zu lesen ist und wie der gelesene Text einzieht (Layer 1). Alle Werte erfunden.
 * Die Umwandlung SVG → PNG braucht ein Canvas und ist im Browser geprüft, nicht hier.
 */
import type { BatchFile } from '@/types';
import { offeneZeichnungen, setzeGeleseneEin, zeichnungPlatzhalter } from '@/lib/moodle/moodle-zeichnung';

const arbeit = (teil: Partial<BatchFile> = {}): BatchFile => ({
    name: 'Schüler #1', status: 'pending', result: null, error: null,
    tasks: [{ name: 'Aufgabe 1', content: 'Antwort' }, { name: 'Aufgabe 2', content: zeichnungPlatzhalter(3) }],
    fileText: `### Aufgabe 1\nAntwort\n\n### Aufgabe 2\n${zeichnungPlatzhalter(3)}`,
    moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1, aufgabe: 'Aufgabe 1' }, { slot: 3, aufgabe: 'Aufgabe 2', zeichnung: '<svg/>' }] },
    ...teil,
});

describe('offeneZeichnungen', () => {
    it('findet Zeichnungen, deren Platzhalter noch steht', () => {
        expect(offeneZeichnungen(arbeit())).toEqual([{ slot: 3, svg: '<svg/>' }]);
    });

    it('nichts mehr offen, wenn gelesen — und nichts ohne Moodle', () => {
        const gelesen = { ...arbeit(), ...setzeGeleseneEin(arbeit(), new Map([[3, 'R = 6']])) };
        expect(offeneZeichnungen(gelesen)).toEqual([]);
        expect(offeneZeichnungen(arbeit({ moodle: undefined }))).toEqual([]);
    });
});

describe('setzeGeleseneEin', () => {
    it('setzt den Text in Aufgabe UND Gesamttext ein', () => {
        const { tasks, fileText } = setzeGeleseneEin(arbeit(), new Map([[3, '  R = U / I = 6  ']]));
        expect(tasks?.[1].content).toBe('R = U / I = 6');
        expect(tasks?.[0].content).toBe('Antwort');
        expect(fileText).toBe('### Aufgabe 1\nAntwort\n\n### Aufgabe 2\nR = U / I = 6');
    });

    it('leer gelesen heißt unbeantwortet', () => {
        expect(setzeGeleseneEin(arbeit(), new Map([[3, ' ']])).tasks?.[1].content).toBe('[unbeantwortet]');
    });

    it('übernimmt Schülertext wörtlich, auch mit Dollarzeichen', () => {
        expect(setzeGeleseneEin(arbeit(), new Map([[3, 'Preis $& und $$']])).tasks?.[1].content).toBe('Preis $& und $$');
    });
});
