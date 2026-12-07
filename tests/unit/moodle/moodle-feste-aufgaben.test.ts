/**
 * Feste Aufgaben aus Moodle im Korrekturergebnis (Layer 1). Alle Werte erfunden.
 */
import { festeAufgabeIn, layoutMitFesten, mitFestenAufgaben, mitFestenImErgebnis, ohneFeste } from '@/lib/moodle/moodle-feste-aufgaben';
import type { BatchFile } from '@/types';
import type { Task } from '@/lib/logic';

const fest = (nummer: number, punkte: number | null, max = 2): Task => punkte === null
    ? { name: `Aufgabe ${nummer}`, content: 'B', vonMoodle: { frage: `Frage ${nummer}?`, max, offen: true } }
    : { name: `Aufgabe ${nummer}`, content: 'B', pointsObtained: punkte, maxPoints: max, vonMoodle: { frage: `Frage ${nummer}?`, max } };

const ki = (name: string, punkte: number, max: number, haupt?: string): Task =>
    ({ name, pointsObtained: punkte, maxPoints: max, ...(haupt ? { hauptaufgabe: { name: haupt, stamm: '' } } : {}) });

describe('mitFestenAufgaben', () => {
    it('stellt die festen Aufgaben nach der Moodle-Nummer zwischen die der KI', () => {
        const tasks = [ki('Aufgabe 2a', 1, 2, 'Aufgabe 2'), ki('Aufgabe 2b', 1, 2, 'Aufgabe 2'), ki('Aufgabe 4', 3, 4)];
        expect(mitFestenAufgaben(tasks, [fest(1, 2), fest(3, 0), fest(5, 1)]).map(t => t.name))
            .toEqual(['Aufgabe 1', 'Aufgabe 2a', 'Aufgabe 2b', 'Aufgabe 3', 'Aufgabe 4', 'Aufgabe 5']);
    });

    it('ohne Nummern bei der KI stehen die festen am Ende, die Reihenfolge der KI bleibt', () => {
        expect(mitFestenAufgaben([ki('Zweite', 1, 2), ki('Erste', 1, 2)], [fest(1, 2)]).map(t => t.name))
            .toEqual(['Zweite', 'Erste', 'Aufgabe 1']);
    });

    it('ersetzt feste Aufgaben, die schon im Ergebnis stehen, statt sie zu verdoppeln', () => {
        const schonDa = mitFestenAufgaben([ki('Aufgabe 2', 1, 2)], [fest(1, 2)]);
        expect(mitFestenAufgaben(schonDa, [fest(1, 2)]).map(t => t.name)).toEqual(['Aufgabe 1', 'Aufgabe 2']);
        expect(ohneFeste(schonDa).map(t => t.name)).toEqual(['Aufgabe 2']);
    });

    it('gleicher Name bei der KI (eigene Musterlösung): Die feste bekommt einen Zusatz', () => {
        expect(mitFestenAufgaben([ki('Aufgabe 1', 1, 2)], [fest(1, 2)]).map(t => t.name)).toEqual(['Aufgabe 1', 'Aufgabe 1 (Moodle)']);
    });
});

describe('mitFestenImErgebnis', () => {
    it('rechnet Prozent über den ganzen Test', () => {
        const analyse = { tasks: [ki('Aufgabe 2', 3, 6)], overallMatchPercentage: 50 };
        expect(mitFestenImErgebnis(analyse, [fest(1, 2, 2)]).overallMatchPercentage).toBeCloseTo(62.5);
    });

    it('eine in Moodle nicht bewertete Frage zählt weder bei Punkten noch beim Maximum', () => {
        const analyse = { tasks: [ki('Aufgabe 2', 3, 6)], overallMatchPercentage: 50 };
        const ergebnis = mitFestenImErgebnis(analyse, [fest(1, null, 4)]);
        expect(ergebnis.overallMatchPercentage).toBeCloseTo(50);
        expect(ergebnis.tasks?.[0].vonMoodle?.offen).toBe(true);
    });

    it('ohne feste Aufgaben bleibt das Ergebnis, wie es ist', () => {
        const analyse = { tasks: [ki('Aufgabe 1', 3, 6)], overallMatchPercentage: 49 };
        expect(mitFestenImErgebnis(analyse, undefined)).toBe(analyse);
        expect(mitFestenImErgebnis(analyse, [])).toBe(analyse);
    });
});

describe('Prüfansicht', () => {
    const arbeit = (feste: Task[], p: Partial<BatchFile> = {}): BatchFile => ({
        name: 'Schüler #1', status: 'pending', result: null, error: null,
        moodle: { cmid: 7, attemptid: 1, slots: [{ slot: 2, aufgabe: 'Aufgabe 2' }], feste }, ...p,
    });

    it('die Reiter bekommen die festen Aufgaben der ersten Arbeit, die welche hat', () => {
        const layout = [ki('Aufgabe 2', 0, 6)];
        const arbeiten = [{ ...arbeit([]), moodle: undefined }, arbeit([fest(1, 2)]), arbeit([fest(1, 0)])];
        expect(layoutMitFesten(layout, arbeiten).map(t => t.name)).toEqual(['Aufgabe 1', 'Aufgabe 2']);
        expect(layoutMitFesten(layout, [])).toEqual(layout);
    });

    it('jede Arbeit zeigt ihre eigenen Punkte — vor der Korrektur aus der Kennung, danach aus dem Ergebnis', () => {
        const vorher = arbeit([fest(1, 0.5)]);
        expect(festeAufgabeIn(vorher, 'Aufgabe 1')?.pointsObtained).toBe(0.5);
        const nachher = arbeit([fest(1, 0.5)], { status: 'done', result: { tasks: [{ ...fest(1, 0.5), name: 'Aufgabe 1' }, ki('Aufgabe 2', 1, 6)] } });
        expect(festeAufgabeIn(nachher, 'Aufgabe 1')?.vonMoodle).toBeDefined();
        expect(festeAufgabeIn(nachher, 'Aufgabe 2')).toBeUndefined();
    });
});
