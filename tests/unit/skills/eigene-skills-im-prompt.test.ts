/**
 * Eigene Skills muessen im Prompt ankommen — bei der Korrektur und bei der Zweitmeinung.
 *
 * Anlass (10.12.2026): Seit einem Umbau am 14.05.2026 schlug der Prompt-Bau nur unter
 * den mitgelieferten Skills nach. Ein von der Lehrkraft angelegter Skill wurde
 * gespeichert, angezeigt, als aktiv markiert und an den Server geschickt — und dann
 * stillschweigend weggelassen. Sieben Monate fiel das nicht auf, weil keine Meldung
 * kam: Die Korrektur war nur nicht so streng, wie die Lehrkraft es eingestellt hatte.
 */
import { buildPromptForAction } from '@/lib/ai/prompt-dispatch';
import type { CustomSkillDefinition } from '@/types';

const EIGENER: Record<string, CustomSkillDefinition> = {
    'skill-custom-streng': {
        id: 'skill-custom-streng',
        name: 'Fachlich genau',
        isCustom: true,
        promptSnippet: 'Vergib Punkte nur fuer ausdruecklich genannte Fachbegriffe.'
    }
};

describe('Eigene Skills im Prompt', () => {
    it('stehen im Korrektur-Prompt, mit Namen und Anweisung', () => {
        const { system } = buildPromptForAction('correction',
            { modelSolution: 'Musterloesung', studentText: 'Antwort', tasksLayout: [{ name: '1', maxPoints: 2, content: '' }] },
            { activeSkillIds: ['skill-marks-classic', 'skill-custom-streng'], customSkills: EIGENER });
        expect(system).toContain('[KORREKTUR-SKILL: Fachlich genau]');
        expect(system).toContain('Vergib Punkte nur fuer ausdruecklich genannte Fachbegriffe.');
    });

    it('stehen im Prompt der Zweitmeinung', () => {
        const { system } = buildPromptForAction('second-opinion',
            { taskName: '1', studentText: 'Antwort', maxPoints: 2, currentPoints: 1 },
            { activeSkillIds: ['skill-custom-streng'], customSkills: EIGENER });
        expect(system).toContain('Vergib Punkte nur fuer ausdruecklich genannte Fachbegriffe.');
    });

    it('lesen auch die aeltere Schreibweise `prompt` aus importierten Dateien', () => {
        const alt = { 'skill-custom-alt': { id: 'skill-custom-alt', name: 'Alt', prompt: 'Alte Anweisung.' } };
        const { system } = buildPromptForAction('correction',
            { modelSolution: 'M', studentText: 'A', tasksLayout: [{ name: '1', maxPoints: 1, content: '' }] },
            { activeSkillIds: ['skill-custom-alt'], customSkills: alt });
        expect(system).toContain('Alte Anweisung.');
    });

    it('fallen weg, wenn sie nicht aktiv sind oder leer', () => {
        const { system } = buildPromptForAction('correction',
            { modelSolution: 'M', studentText: 'A', tasksLayout: [{ name: '1', maxPoints: 1, content: '' }] },
            { activeSkillIds: ['skill-custom-leer'], customSkills: { ...EIGENER, 'skill-custom-leer': { id: 'skill-custom-leer', name: 'Leer', promptSnippet: '  ' } } });
        expect(system).not.toContain('Fachlich genau');
        expect(system).not.toContain('[KORREKTUR-SKILL: Leer]');
    });
});
