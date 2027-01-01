/**
 * Waechter der Demo „Fertig korrigiert“ (01.01.2027).
 *
 * Ihre Vorschlaege sind gespeichert und entstehen nicht neu. Aendert sich, worauf sie
 * sich beziehen, stuenden sonst Punkte zu einer Aufgabe auf dem Schirm, die es so nicht
 * mehr gibt — und das saehe jeder, der Koreki gerade zum ersten Mal oeffnet.
 */
import { createHash } from 'crypto';
import { buildDemoScenario } from '@/lib/demo/demoScenario';
import { HANDSCHRIFT_SEITEN } from '@/lib/demo/handschrift-seiten';
import { ladeFertigeArbeiten } from '@/lib/demo/demoFertig';
import { ladeHandschriftArbeiten } from '@/lib/demo/demoHandschrift';
import type { BatchFile } from '@/types';

jest.mock('@/lib/demo/demoHandschrift', () => ({ ladeHandschriftArbeiten: jest.fn() }));

/** Worauf sich der gespeicherte Lauf bezieht: Musterloesung und beide Blaetter. */
const STAND_DES_LAUFS = '7fb4078fbcdb7296d5740d28172e48fea3c71d19e11c763ca32763048d5b333e';

describe('Demo „Fertig korrigiert“', () => {
    const { modelSolution, tasksLayout } = buildDemoScenario();
    let arbeiten: BatchFile[];

    beforeAll(async () => {
        jest.mocked(ladeHandschriftArbeiten).mockResolvedValue(HANDSCHRIFT_SEITEN.map(s => ({
            name: s.name, originalName: s.originalName, status: 'pending' as const, result: null, error: null, previewDataUrls: ['data:']
        })));
        arbeiten = await ladeFertigeArbeiten();
    });

    it('gehoert zur heutigen Musterloesung und zu den heutigen Blaettern', () => {
        const ist = createHash('sha256').update([modelSolution, ...HANDSCHRIFT_SEITEN.map(s => s.bildSha256)].join('\n')).digest('hex');
        if (ist !== STAND_DES_LAUFS) {
            throw new Error(`Musterloesung oder Blaetter der Demo haben sich geaendert (${ist}). Die Handschrift-Demo neu `
                + 'korrigieren lassen, demo-ergebnis.json ersetzen, die Vorschlaege lesen, dann STAND_DES_LAUFS erneuern.');
        }
    });

    it('zeigt beide Arbeiten korrigiert, mit Blatt und erkanntem Text', () => {
        expect(arbeiten.map(a => a.name)).toEqual(HANDSCHRIFT_SEITEN.map(s => s.name));
        for (const a of arbeiten) {
            expect(a).toMatchObject({ status: 'done', ocrDone: true, error: null, previewDataUrls: ['data:'] });
            expect(a.fileText).toContain('Aufgabe 1');
        }
    });

    it('bewertet jede Aufgabe der Musterloesung, mit deren Hoechstpunkten', () => {
        for (const a of arbeiten) {
            expect(a.result!.tasks!.map(t => [t.name, t.maxPoints])).toEqual(tasksLayout.map(t => [t.name, t.maxPoints]));
        }
    });

    it('zeigt die zwei gegenlaeufigen Profile aus demoScenario.ts', () => {
        expect(arbeiten.map(a => a.result!.tasks!.map(t => t.pointsObtained))).toEqual([[3, 0, 6], [2, 6, 0]]);
        for (const a of arbeiten) {
            const punkte = a.result!.tasks!.reduce((summe, t) => summe + Number(t.pointsObtained), 0);
            expect(a.result!.overallMatchPercentage).toBeCloseTo(punkte / 15 * 100);
        }
    });
});
