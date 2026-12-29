/**
 * Wächter: Abbild des fertigen Prompts
 * 🧾🔍
 *
 * Für eine feste Reihe von Fällen wird der Prompt genau so zusammengesetzt, wie
 * ihn das Modell bekommt, und mit einer Textdatei unter
 * `tests/fixtures/prompt-abbild/` verglichen. Ändert sich auch nur ein Zeichen,
 * schlägt der Test fehl — gleich, ob die Änderung aus einer Vorlage unter
 * `src/prompts/` kommt, aus einem Skill oder aus Text im Programmcode.
 *
 * ANLASS (27.11.2026): An jedem Formel-Kriterium stand seit dem 13.07.2026 ein
 * im Code eingebauter Satz „als ERFÜLLT zu werten, wenn die mathematische
 * Struktur stimmt“. Er überstimmte die Formel-Regel des Skills und gab Punkte
 * für Formeln, die keine waren. Vier Monate lang hat ihn niemand gesehen, weil
 * es keinen Ort gab, an dem der fertige Prompt zu lesen war. Hier ist er jetzt.
 *
 * Vorbild: Hermes Agent („prompt surface“) und OpenClaw („prompt snapshots“)
 * legen den fertigen Prompt ebenfalls als Abbild ins Repo.
 *
 * ABBILD ERNEUERN, wenn eine Änderung gewollt ist:
 *     npm run test:prompt-abbild:erneuern
 * Danach den Unterschied in den Dateien lesen — er IST die Prompt-Änderung —
 * und mit committen.
 *
 * Alle Eingaben sind erfunden. Keine echten Schülerdaten in diese Datei.
 */
import * as fs from 'fs';
import * as path from 'path';
import { buildPromptForAction } from '@/lib/ai/prompt-dispatch';
import { buildCorrectionPrompt } from '@/lib/ai/prompt-builder';
import { zweitmeinungsBezug } from '@/lib/zweitmeinung-bezug';
import { EXPERT_REGISTRY } from '@/prompts/expert-profiles';
import { STANDARD_SKILL_PROFILES, DEFAULT_SKILL_PROFILE_ID } from '@/lib/ai/standard-skills-profiles';
import type { GradingMemoryCase, Task, AppSettings } from '@/types';
import type { StructuredPrompt } from '@/lib/ai/prompt-builder';

jest.mock('@/lib/ai/ollama-logic', () => ({
    executeOllamaRequest: jest.fn(async () => ({ steps: [] })),
}));
// eslint-disable-next-line import/first
import { executeOllamaRequest } from '@/lib/ai/ollama-logic';
// eslint-disable-next-line import/first
import { extractStudentAST } from '@/lib/grading/calc-trace-extraction';

const ORDNER = path.join(process.cwd(), 'tests', 'fixtures', 'prompt-abbild');
const ERNEUERN = process.env.PROMPT_ABBILD_ERNEUERN === '1';

const MINT_SKILLS = STANDARD_SKILL_PROFILES.find(p => p.id === DEFAULT_SKILL_PROFILE_ID)?.activeSkillIds ?? [];
const EXPERTE = EXPERT_REGISTRY['id-standard'].promptSnippet.trim();

const MUSTER = [
    '### Aufgabe 1 ###',
    'Berechne den Strom I durch den Widerstand R = 200 Ω bei U = 10 V.',
    '',
    '**Lösung:**',
    'I = U / R (1 P.)',
    'Einsetzen: I = 10 V / 200 Ω (1 P.)',
    'Ergebnis: I = 0,05 A (1 P.)',
    '',
    '### Aufgabe 2 ###',
    'Nenne zwei Vorteile einer Reihenschaltung.',
    '',
    '**Lösung:** Einfacher Aufbau (1 P.), gleicher Strom durch alle Bauteile (1 P.).',
].join('\n');

const SCHUELER = [
    '=== TASK: Aufgabe 1 ===',
    'I = U / R = 10 V / 200 Ω = 0,05 A',
    '',
    '=== TASK: Aufgabe 2 ===',
    'Man braucht wenig Kabel. Der Strom ist überall gleich.',
].join('\n');

const ZIEL_MIT_KRITERIEN = {
    targetValue: 0.05,
    unit: 'A',
    maxPoints: 3,
    gradingRubric: '1P Formel, 1P Einsetzen, 1P Ergebnis',
    criteria: [
        { id: 'formel', label: 'Formel I = U / R', punktwert: 1, source: 'llm', targetIndex: 0 },
        { id: 'einsetzen', label: 'Werte eingesetzt', punktwert: 1, source: 'llm', targetIndex: 0 },
        { id: 'ergebnis', label: 'Ergebnis 0,05 A', punktwert: 1, source: 'proofB', targetIndex: 0 },
    ],
};

const SANDBOX_ERGEBNIS = {
    ast: [{ id: 'step_1', formula: '10 V / 200 Ω', result: 0.05, unit: 'A' }],
    sandboxErrors: [],
    isGoalReached: true,
    maxPoints: 3,
    reachedTargets: [0.05],
    missedTargets: [],
    perTargetResult: [{ targetIndex: 0, reached: true, hasCalculationError: false, associatedStepIds: ['step_1'] }],
};

const TEXTAUFGABE = { name: 'Aufgabe 2', maxPoints: 2 };

const layout = (aufgabe1: Record<string, unknown>): Task[] =>
    [{ name: 'Aufgabe 1', maxPoints: 3, ...aufgabe1 }, TEXTAUFGABE] as unknown as Task[];

const ERFAHRUNGSSCHATZ: GradingMemoryCase[] = [
    {
        id: 'fall-1',
        taskName: 'Aufgabe 2',
        studentText: 'Weniger Kabel.',
        expectedCorrection: { pointsObtained: 1, maxPoints: 2, correctionNotes: 'Nur ein Vorteil genannt.', feedback: 'Nenne zwei Vorteile.' },
    },
    {
        id: 'fall-2',
        studentText: 'Strom gleich, Spannung teilt sich.',
        expectedCorrection: { pointsObtained: 2, correctionNotes: 'Beide Aspekte fachlich richtig.' },
    },
];

/** Der Prompt zum Auslesen des Rechenwegs steht in der Extraktion selbst — hier abgefangen. */
async function rechenwegPrompt(): Promise<StructuredPrompt> {
    const mock = executeOllamaRequest as jest.Mock;
    mock.mockClear();
    await extractStudentAST('I = 10 V / 200 Ω = 0,05 A', 'PURE', { provider: 'ollama' } as AppSettings, 'Aufgabe 1');
    const payload = mock.mock.calls[0][1];
    return buildPromptForAction('calc-trace-extraction', payload);
}

const FAELLE: Record<string, () => StructuredPrompt | Promise<StructuredPrompt>> = {
    'korrektur-mit-kriterien': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({ taskType: 'calc-trace', targetGoal: ZIEL_MIT_KRITERIEN, calcTraceResult: SANDBOX_ERGEBNIS }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-aelterer-weg': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({ taskType: 'calc-trace', targetGoal: { targetValue: 0.05, unit: 'A', maxPoints: 3, gradingRubric: '1P Formel, 1P Einsetzen, 1P Ergebnis' }, calcTraceResult: SANDBOX_ERGEBNIS }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-graph': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({
            gradingResult: {
                totalPoints: 3, maxPoints: 3,
                stepResults: [{ variableId: 'I', status: 'correct', expectedValue: 0.05, studentValue: 0.05, computedValueBasedOnErrors: 0.05, points: 3, maxPoints: 3, note: '' }],
            },
        }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-kriterien-alle-entschieden': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({
            taskType: 'calc-trace',
            targetGoal: { ...ZIEL_MIT_KRITERIEN, criteria: [{ id: 'ergebnis', label: 'Ergebnis 0,05 A', punktwert: 3, source: 'proofB', targetIndex: 0 }] },
            calcTraceResult: SANDBOX_ERGEBNIS,
        }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-aelterer-weg-rechenfehler': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({
            taskType: 'calc-trace',
            targetGoal: { targetValue: 0.05, unit: 'A', maxPoints: 3, gradingRubric: '1P Formel, 1P Einsetzen, 1P Ergebnis' },
            calcTraceResult: { ...SANDBOX_ERGEBNIS, sandboxErrors: ['Rechenfehler in step_1: Formel ergibt 0.06 A, aber Schüler notierte 0.05 A'] },
        }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    // Netzwerk-Aufgaben: Punkte sind NICHT abgeschaltet (shouldDisablePoints), anderer Kopf.
    'korrektur-aelterer-weg-vlsm': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({
            taskType: 'vlsm',
            targetGoal: { targetValue: 0.05, unit: 'A', maxPoints: 3, gradingRubric: '1P Formel, 1P Einsetzen, 1P Ergebnis' },
            calcTraceResult: SANDBOX_ERGEBNIS,
        }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-graph-vlsm': () => buildCorrectionPrompt(
        MUSTER, SCHUELER,
        layout({
            taskType: 'vlsm',
            gradingResult: {
                totalPoints: 2, maxPoints: 3,
                stepResults: [{ variableId: 'I', status: 'primary_error', expectedValue: 0.05, studentValue: 0.06, computedValueBasedOnErrors: 0.05, points: 2, maxPoints: 3, note: '' }],
            },
        }),
        EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-erfahrungsschatz': () => buildCorrectionPrompt(
        MUSTER, SCHUELER, layout({}), EXPERTE, 'qwen3.8', ERFAHRUNGSSCHATZ, MINT_SKILLS),
    'korrektur-eintragung': () => buildCorrectionPrompt(
        MUSTER, `${SCHUELER}\n[EINTRAGUNG] Linie bei U = 10 V eingezeichnet`, layout({}), EXPERTE, 'qwen3.8', null, MINT_SKILLS),
    'korrektur-gemma': () => buildCorrectionPrompt(
        MUSTER, SCHUELER, layout({}), EXPERTE, 'gemma4:31b', null, MINT_SKILLS),
    'rechenweg-auslesen': rechenwegPrompt,
    'variablen-auslesen': () => buildPromptForAction('calc-trace-extraction', {
        studentText: 'I = 0,05 A', taskName: 'Aufgabe 1',
        expectedValues: [{ id: 'strom', label: 'Strom I', unit: 'A' }],
    }),
    'musterloesung-analysieren': () => buildPromptForAction('clean-and-analyze', { modelSolution: MUSTER }, { model: 'qwen3.8' }),
    'musterloesung-rechenziel': () => buildPromptForAction('generate-calc-trace', {
        taskText: MUSTER.split('### Aufgabe 2')[0], discipline: 'math', maxPoints: 3,
    }),
    'zuordnung': () => buildPromptForAction('clean-and-map', { studentText: SCHUELER, tasksLayout: layout({}) }, { model: 'qwen3.8' }),
    'zuordnung-gemma': () => buildPromptForAction('clean-and-map', { studentText: SCHUELER, tasksLayout: layout({}) }, { model: 'gemma4:31b' }),
    'bilderkennung': () => buildPromptForAction('vision', {}),
    'bilderkennung-haelften': () => buildPromptForAction('vision', { seitenBilder: ['oben', 'unten'] }),
    'anonymisieren': () => buildPromptForAction('anonymize', { studentText: SCHUELER }),
    'zweitmeinung': () => buildPromptForAction('second-opinion', {
        taskName: 'Aufgabe 2b',
        sampleSolution: zweitmeinungsBezug({
            name: 'Aufgabe 2b',
            content: 'Nenne zwei Vorteile einer Reihenschaltung.\nLösung: Einfacher Aufbau, gleicher Strom.',
            hauptaufgabe: { name: 'Aufgabe 2', stamm: 'Eine Lichterkette mit zehn Lämpchen hängt an 230 V.' },
        }, 'Alle Bauteile gelten als ideal.'), maxPoints: 2,
        studentText: 'Man braucht wenig Kabel.', currentPoints: 1, currentFeedback: 'Ein Vorteil fehlt.',
        teacherDoubt: 'Ist „wenig Kabel“ nicht dasselbe wie einfacher Aufbau?', chatHistory: [],
    }, { customPrompt: EXPERTE, activeSkillIds: MINT_SKILLS }),
    'gesamtfeedback': () => buildPromptForAction('gesamtfeedback', {
        gesamtfeedback: 'Solide Arbeit. Die Formeln stimmen, bei Aufgabe 2 fehlt die Einheit.',
        aufgaben: [
            { name: 'Aufgabe 1', punkte: 3, maxPunkte: 3, feedback: '[r] Richtig gerechnet.', geaendert: false },
            { name: 'Aufgabe 2', punkte: 2, maxPunkte: 2, kiPunkte: 1.5, feedback: '[r] Ansatz und Ergebnis stimmen.', geaendert: true }
        ]
    }),
    'graph-erzeugen': () => buildPromptForAction('generate-graph', { taskText: MUSTER.split('### Aufgabe 2')[0], discipline: 'math' }),
    'graph-verfeinern': () => buildPromptForAction('refine-graph', {
        taskText: MUSTER.split('### Aufgabe 2')[0],
        currentGraph: { taskId: 'aufgabe-1', discipline: 'math', variables: [] },
        userInstruction: 'Folgefehler beim Einsetzen anerkennen.',
    }),
    'schueler-simulator': () => buildPromptForAction('student-simulator', {
        modelSolution: MUSTER, tasksLayout: layout({}), selectedTasks: ['Aufgabe 1'],
    }),
};

// Zeilenenden vereinheitlicht: Unter Windows checkt git die Vorlagen mit CRLF aus,
// unter Linux mit LF. Das Abbild soll den Inhalt festhalten, nicht den Rechner.
const alsText = (p: StructuredPrompt): string => [
    '=== SYSTEM ===', p.system ?? '', '',
    '=== USER ===', p.user ?? '', '',
    '=== OPTIONEN ===', JSON.stringify(p.options ?? {}, null, 2), '',
].join('\n').replace(/\r\n/g, '\n');

describe('Prompt-Abbild', () => {
    beforeAll(() => {
        if (ERNEUERN) fs.mkdirSync(ORDNER, { recursive: true });
    });

    it.each(Object.keys(FAELLE))('%s entspricht dem Abbild', async fall => {
        const ist = alsText(await FAELLE[fall]());
        const datei = path.join(ORDNER, `${fall}.txt`);

        if (ERNEUERN) {
            fs.writeFileSync(datei, ist, 'utf8');
            return;
        }
        if (!fs.existsSync(datei)) {
            throw new Error(`Kein Abbild für „${fall}“. Erzeugen mit: npm run test:prompt-abbild:erneuern`);
        }
        const soll = fs.readFileSync(datei, 'utf8').replace(/\r\n/g, '\n');
        if (ist !== soll) {
            throw new Error(
                `PROMPT-ABBILD: Der fertige Prompt für „${fall}“ hat sich geändert.\n`
                + 'Ist die Änderung gewollt: npm run test:prompt-abbild:erneuern — und den Unterschied in\n'
                + `tests/fixtures/prompt-abbild/${fall}.txt lesen, bevor er committet wird.`
            );
        }
    });

    it('hat kein Abbild ohne zugehörigen Fall', () => {
        if (ERNEUERN || !fs.existsSync(ORDNER)) return;
        const verwaist = fs.readdirSync(ORDNER)
            .filter(d => d.endsWith('.txt'))
            .map(d => d.replace(/\.txt$/, ''))
            .filter(name => !(name in FAELLE));
        expect(verwaist).toEqual([]);
    });
});
