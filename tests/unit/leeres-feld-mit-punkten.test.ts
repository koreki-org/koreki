import { leeresFeldMitPunkten, HINWEIS_LEERES_FELD } from '../../src/lib/leeres-feld-mit-punkten';
import { baueSchuelertext } from '../../src/lib/schuelertext';
import { mapLayoutTask } from '../../src/lib/ai/correction-mapping';
import type { Task, AITask } from '../../src/types';

// Erfundene Texte — keine Daten aus echten Klassenarbeiten.
const text = baueSchuelertext([
    { name: 'Aufgabe 2a', content: 'Ein Hypervisor verteilt Ressourcen. Typ 1 läuft auf dem Server.' },
    { name: 'Aufgabe 2b', content: '[unbeantwortet]' },
    { name: 'Aufgabe 2c', content: '' },
] as Task[]);

describe('Leeres Antwortfeld, aber Punkte', () => {
    it('erkennt [unbeantwortet] und leere Felder mit Punkten', () => {
        expect(leeresFeldMitPunkten(text, 'Aufgabe 2b', 2)).toBe(true);
        expect(leeresFeldMitPunkten(text, 'Aufgabe 2c', 0.5)).toBe(true);
    });

    it('kein Widerspruch: Feld leer und 0 Punkte, oder Feld befüllt', () => {
        expect(leeresFeldMitPunkten(text, 'Aufgabe 2b', 0)).toBe(false);
        expect(leeresFeldMitPunkten(text, 'Aufgabe 2a', 2)).toBe(false);
    });

    it('ohne Aufgaben-Köpfe nicht feststellbar', () => {
        expect(leeresFeldMitPunkten('roher Text ohne Köpfe', 'Aufgabe 2b', 2)).toBe(false);
        expect(leeresFeldMitPunkten(undefined, 'Aufgabe 2b', 2)).toBe(false);
    });

    it('in der Auswertung: Vertrauen gedeckelt und Hinweis gesetzt', () => {
        const layout = { name: 'Aufgabe 2b', maxPoints: 2 } as Task;
        const ki = { name: 'Aufgabe 2b', pointsObtained: 2, confidence: 95, feedback: '[r] Gut.' } as AITask;
        const { task } = mapLayoutTask(layout, [ki], [layout], text);
        expect(task.confidence).toBeLessThan(90);
        expect(task.zuordnungsHinweis).toBe(HINWEIS_LEERES_FELD);
        // Punkte und Feedback bleiben — die Lehrkraft entscheidet.
        expect(task.pointsObtained).toBe(2);
        expect(task.feedback).toBe('[r] Gut.');
    });

    it('in der Auswertung: befülltes Feld bleibt unberührt', () => {
        const layout = { name: 'Aufgabe 2a', maxPoints: 2 } as Task;
        const ki = { name: 'Aufgabe 2a', pointsObtained: 2, confidence: 95, feedback: '[r] Gut.' } as AITask;
        const { task } = mapLayoutTask(layout, [ki], [layout], text);
        expect(task.confidence).toBe(95);
        expect(task.zuordnungsHinweis).toBeUndefined();
    });
});
