/**
 * Text geliefert, aber keiner Aufgabe zugeordnet — das darf nicht still verschwinden.
 *
 * ANLASS (24.12.2026): Ein Modell schrieb die Antwort in das Feld fuer den Aufgabennamen.
 * Jede Aufgabe stand danach auf "[unbeantwortet]", ohne Hinweis. Alle Texte hier sind erfunden.
 */
import { act, renderHook } from '@testing-library/react';
import { parseMappingResult, type MappingResult } from '../../src/lib/ai/zuordnung-lesen';
import { HINWEIS_NICHT_ZUGEORDNET as HINWEIS, mitNeuemText, mitVerlustHinweis } from '../../src/lib/nicht-zugeordnet';
import { brauchtPruefung } from '../../src/lib/vertrauen';
import { useBatchItemDerivations } from '../../src/hooks/useBatchItemDerivations';
import { useCorrectionRun } from '../../src/hooks/file-processor/useCorrectionRun';
import { useBatchStore } from '../../src/hooks/store/useBatchStore';
import { performAIRequest } from '../../src/lib/ai/ai-orchestrator';
import type { AppSettings, BatchFile, Task, User } from '../../src/types';

jest.mock('../../src/lib/ai/ai-orchestrator', () => ({ performAIRequest: jest.fn() }));
jest.mock('../../src/lib/grading-memory-sync', () => ({ ensureActiveGradingMemorySynced: jest.fn().mockResolvedValue(undefined) }));

const LEER = '[unbeantwortet]';
const layout = (...namen: string[]) => namen.map(name => ({ name, maxPoints: 2 } as Task));
const ordne = (paare: [string, string][], ...namen: string[]) =>
    parseMappingResult({ tasks: paare.map(([name, content]) => ({ name, content })) } as MappingResult, layout(...namen)).tasks!;

describe('Zuordnung', () => {
    it('Antwort im Namensfeld: jede leere Aufgabe bekommt den Hinweis', () => {
        const tasks = ordne([['x = 5 m', 'x = 5 m'], ['Der Baum ist hoch.', 'Der Baum ist hoch.']], 'Aufgabe 1a', 'Aufgabe 1b');

        expect(tasks).toEqual(['Aufgabe 1a', 'Aufgabe 1b'].map(name => ({ name, content: LEER, zuordnungsHinweis: HINWEIS })));
    });

    it('nur die leere Aufgabe bekommt ihn, auch wenn das Modell sie selbst als leer meldet', () => {
        const tasks = ordne([['Aufgabe 1', 'eins'], ['Aufgabe 2', LEER], ['Blatt', 'zwei']], 'Aufgabe 1', 'Aufgabe 2');

        expect(tasks[0].zuordnungsHinweis).toBeUndefined();
        expect(tasks[1].zuordnungsHinweis).toBe(HINWEIS);
    });

    it('kein Fehlalarm: wirklich nicht bearbeitet, oder die fremde Aufgabe ist selbst leer', () => {
        expect(ordne([['Aufgabe 1', 'eins']], 'Aufgabe 1', 'Aufgabe 2')[1].zuordnungsHinweis).toBeUndefined();
        expect(ordne([['Aufgabe 1', 'eins'], ['Aufgabe 9', LEER]], 'Aufgabe 1', 'Aufgabe 2')[1].zuordnungsHinweis).toBeUndefined();
    });
});

describe('Bearbeiten und Auswertung', () => {
    const feld = { content: LEER, zuordnungsHinweis: HINWEIS };

    it('der Hinweis verschwindet, sobald etwas im Feld steht — andere Hinweise bleiben', () => {
        expect(mitNeuemText(feld, 'nachgetragen').zuordnungsHinweis).toBeUndefined();
        expect(mitNeuemText(feld, ' ').zuordnungsHinweis).toBe(HINWEIS);
        expect(mitNeuemText({ content: 'a', zuordnungsHinweis: 'anderer Name' }, 'b').zuordnungsHinweis).toBe('anderer Name');
    });

    it('ein genauerer Hinweis aus der Bewertung wird nicht ueberschrieben', () => {
        expect(mitVerlustHinweis({ zuordnungsHinweis: 'Punkte trotz leerem Feld' }, feld).zuordnungsHinweis).toBe('Punkte trotz leerem Feld');
    });
});

const arbeit = (task: Partial<Task>): BatchFile => ({
    name: 'Schüler #1', status: 'pending', result: null, error: null, selected: true, pageCount: 1, fileText: 'x = 5 m',
    tasks: [{ name: 'Aufgabe 1', maxPoints: 2, ...task }]
} as BatchFile);

it('die Arbeitsliste meldet die Arbeit, bis das Feld gefuellt ist', () => {
    const warnt = (task: Partial<Task>) => renderHook(() => useBatchItemDerivations({
        item: arbeit(task), idx: 0, tasksLayout: layout('Aufgabe 1'), currentProcessingIndex: null, loading: false
    })).result.current.itemHasWarnings;

    expect(warnt({ content: LEER, zuordnungsHinweis: HINWEIS })).toBe(true);
    expect(warnt({ content: 'nachgetragen', zuordnungsHinweis: HINWEIS })).toBeFalsy();
    expect(warnt({ content: LEER })).toBeFalsy();
});

describe('Korrektur-Lauf', () => {
    const korrigiere = async (datei: BatchFile) => {
        (performAIRequest as jest.Mock).mockResolvedValue({
            tasks: [{ name: 'Aufgabe 1', pointsObtained: 0, confidence: 100, content: LEER }], overallMatchPercentage: 0
        });
        useBatchStore.setState({ batchFiles: [datei] });
        const setBatchFiles = jest.fn();
        const { result } = renderHook(() => useCorrectionRun({
            setBatchFiles, setCurrentProcessingIndex: jest.fn(), setIsLoadingBatch: jest.fn(), setUserData: jest.fn(),
            userData: { id: 'u1', credits: 9, appMode: 'PURE' } as User, settings: { provider: 'ollama' } as AppSettings,
            modelSolution: 'Lösung', tasksLayout: layout('Aufgabe 1')
        }));
        await act(async () => { await result.current.internalCorrectionPipeline(0, undefined, true); });
        return setBatchFiles.mock.calls.at(-1)![0]([datei])[0].result.tasks[0];
    };

    it('0 Punkte fuer ein verlorenes Feld: Hinweis steht in der Auswertung, „KI unsicher“', async () => {
        const task = await korrigiere(arbeit({ content: LEER, zuordnungsHinweis: HINWEIS }));

        expect(task.zuordnungsHinweis).toBe(HINWEIS);
        expect(brauchtPruefung(task.confidence)).toBe(true);
    });

    it('nachgetragen und neu korrigiert: kein veralteter Hinweis', async () => {
        const vorher = arbeit({ content: LEER, zuordnungsHinweis: HINWEIS });
        const task = await korrigiere({
            ...vorher, status: 'done',
            result: { tasks: [{ name: 'Aufgabe 1', pointsObtained: 0, content: 'nachgetragen', zuordnungsHinweis: HINWEIS }] }
        } as BatchFile);

        expect(task.zuordnungsHinweis).toBeUndefined();
        expect(task.confidence).toBe(100);
    });
});
