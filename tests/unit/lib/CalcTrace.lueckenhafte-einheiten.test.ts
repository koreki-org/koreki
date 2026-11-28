/**
 * Lueckenhafte Einheiten im Rechenweg — kein Rechenfehler.
 *
 * Anlass (27.11.2026): Die Sandbox nahm bindend Punkte, wenn in EINER Rechnung
 * manche Zahlen eine Einheit trugen und andere nicht:
 *
 * - „0,25 A · 1000 = 250 mA“ — die uebliche Schulschreibweise der Umrechnung.
 *   Die Sandbox rechnete 0,25 A · 1000 = 250 A = 250 000 mA. Wer
 *   „0,25 · 1000 = 250 mA“ schrieb, behielt den Punkt.
 * - „12 V / 480 = 0,025 A“ — Ω an der 480 vergessen. Ergebnis fuer die Sandbox:
 *   Volt statt Ampere, also Rechenfehler. Damit fiel auch die Folgefehler-
 *   Pruefung weg.
 *
 * Durchgehend MIT oder durchgehend OHNE Einheiten kam beides durch. Bestraft
 * wurde allein die Mischung — eine Grenze unserer Auswertung, nicht ein Fehler
 * des Schuelers. Fehlt einer Zahl die Einheit, kann die Sandbox die Einheiten
 * nicht pruefen und prueft nur noch die Zahlen.
 *
 * Tragen ALLE Zahlen eine Einheit, bleibt die Einheitenpruefung voll bindend —
 * so faellt ein vertauschter Bruch (Ω / V = „A“) weiter auf.
 *
 * Alle Werte sind erfunden.
 */

import { evaluateCalcTrace } from '@/lib/grading/CalcTrace';
import { resolveEngineVerdict } from '@/lib/grading/criterion-source';
import type { StudentASTStep, TargetGoal } from '@/lib/grading/calc-trace-types';

const rechenfehler = (errors: string[]): string[] => errors.filter(e => e.startsWith('Rechenfehler'));

describe('CalcTrace — Zahl ohne Einheit neben Zahl mit Einheit', () => {
    test('Umrechnung „0,25 A · 1000 = 250 mA“ ist kein Rechenfehler', () => {
        const ast: StudentASTStep[] = [
            { id: 'step_1', formula: '12 V / 48 Ω', result: 0.25, unit: 'A' },
            { id: 'step_2', formula: '0.25 A * 1000', result: 250, unit: 'mA' },
        ];
        const target: TargetGoal = { targetValue: 250, unit: 'mA', maxPoints: 4 };

        const r = evaluateCalcTrace(ast, target);

        expect(rechenfehler(r.sandboxErrors)).toEqual([]);
        expect(resolveEngineVerdict('proofB', 0, r).erfuellt).toBe(true);
    });

    test('Umrechnung in die Gegenrichtung „470 Ω / 1000 = 0,47 kΩ“ ebenso', () => {
        const ast: StudentASTStep[] = [
            { id: 'step_1', formula: '470 Ω / 1000', result: 0.47, unit: 'kΩ' },
        ];

        const r = evaluateCalcTrace(ast, { targetValue: 470, unit: 'Ω', maxPoints: 1 });

        expect(rechenfehler(r.sandboxErrors)).toEqual([]);
    });

    test('Vergessenes Ω am Divisor laesst die Folgefehler-Pruefung offen', () => {
        // Eigener Widerstand 480 Ω aus einer Vorteilaufgabe, Zielwert 0,03 A verfehlt.
        const ast: StudentASTStep[] = [
            { id: 'step_1', formula: '12 V / 480', result: 0.025, unit: 'A' },
            { id: 'step_2', formula: '0.025 * 1000', result: 25, unit: 'mA' },
        ];
        const target: TargetGoal = { targetValue: 0.03, unit: 'A', maxPoints: 4 };

        const r = evaluateCalcTrace(ast, target);
        const urteil = resolveEngineVerdict('proofB', 0, r);

        expect(rechenfehler(r.sandboxErrors)).toEqual([]);
        expect(urteil.erfuellt).toBe(false);
        expect(urteil.unentschieden).toBe(true);
    });

    test('Ersatzwiderstand mit dimensionsloser 1 im Bruch', () => {
        const ast: StudentASTStep[] = [
            { id: 'step_1', formula: '1 / (1/100 Ω + 1/300 Ω)', result: 75, unit: 'Ω' },
        ];

        const r = evaluateCalcTrace(ast, { targetValue: 75, unit: 'Ω', maxPoints: 1 });

        expect(rechenfehler(r.sandboxErrors)).toEqual([]);
    });

    test('Stimmen auch die Zahlen nicht, bleibt es ein Rechenfehler', () => {
        const ast: StudentASTStep[] = [
            { id: 'step_1', formula: '12 V / 480', result: 0.25, unit: 'A' },
        ];

        const r = evaluateCalcTrace(ast, { targetValue: 0.025, unit: 'A', maxPoints: 1 });

        expect(rechenfehler(r.sandboxErrors)).toHaveLength(1);
    });
});

describe('CalcTrace — alle Zahlen mit Einheit: Einheitenpruefung bleibt bindend', () => {
    test.each([
        // [Formel, notiertes Ergebnis, notierte Einheit, was falsch ist]
        ['470 Ω / 9.4 V', 50, 'A', 'vertauschter Bruch'],
        ['6 V / 24 mA', 0.25, 'Ω', 'mA nicht umgerechnet'],
        ['5 V / 0.02 mA', 250, 'Ω', 'A gemeint, mA geschrieben'],
    ])('„%s = %s %s“ (%s) ist ein Rechenfehler', (formula, result, unit) => {
        const ast: StudentASTStep[] = [{ id: 'step_1', formula, result, unit }];

        const r = evaluateCalcTrace(ast, { targetValue: 1, maxPoints: 1 });

        expect(rechenfehler(r.sandboxErrors)).toHaveLength(1);
    });
});
