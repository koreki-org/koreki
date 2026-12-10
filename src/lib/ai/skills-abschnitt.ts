/**
 * Der Abschnitt "Aktivierte Bewertungs-Skills" im Korrektur- und Zweitmeinungs-Prompt.
 */
import type { CustomSkillDefinition } from '../../types';
import { SKILL_REGISTRY } from '@/prompts/skills';
import { PromptLibraryEntry, splitSkillSnippet } from './prompt-library';

export type EigeneSkills = Record<string, CustomSkillDefinition | PromptLibraryEntry>;

/**
 * Name und Anweisung eines aktiven Skills — mitgeliefert ODER von der Lehrkraft
 * angelegt. Bis 10.12.2026 schlug der Prompt nur unter den mitgelieferten nach:
 * Eigene Skills wurden gespeichert, angezeigt und mitgeschickt, kamen aber seit
 * dem Umbau vom 14.05.2026 nie bei der KI an — ohne Fehler, ohne Hinweis.
 */
function skillEintrag(id: string, eigene?: EigeneSkills): { name: string; text: string } | null {
    const mitgeliefert = SKILL_REGISTRY[id];
    if (mitgeliefert) return { name: mitgeliefert.metadata.name, text: mitgeliefert.promptSnippet };
    const eigen = eigene?.[id];
    if (!eigen) return null;
    const definition = eigen as CustomSkillDefinition;
    const text = eigen.promptSnippet || definition.prompt || '';
    if (!text.trim()) return null;
    return { name: definition.name || eigen.metadata?.name || id, text };
}

export function skillsAbschnitt(activeSkillIds?: string[], eigeneSkills?: EigeneSkills): string {
    if (!activeSkillIds || activeSkillIds.length === 0) return '';
    let skillsSection = '\n\n### AKTIVIERTE BEWERTUNGS-SKILLS (STRIKT BEFOLGEN):\n';
    activeSkillIds.forEach(id => {
        const skill = skillEintrag(id, eigeneSkills);
        if (skill) {
            const { correctionSnippet } = splitSkillSnippet(skill.text);
            skillsSection += `\n--- [KORREKTUR-SKILL: ${skill.name}] ---\n${correctionSnippet.trim()}\n`;
        }
    });
    return skillsSection + '\n--------------------------------------------\n';
}
