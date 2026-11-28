import type { Task } from '../../types';
import { isEngineOwned, resolveEngineVerdict } from '../grading/criterion-source';
import type { GradingCriterion, TargetGoal, PerTargetResult } from '../grading/calc-trace-types';
import type { StepResult } from '../grading/types';
import { shouldDisablePoints } from './prompt-builder';
import { setzeEin, vorlagenText } from '../prompt-placeholder';
import rechenaufgabenKern from '../../prompts/core/default/correction/rechenaufgaben.md';
import mathFallbackInstruction from '../../prompts/core/default/correction/nebenwege/fallback-instruction.md';
import mathAutoInstruction from '../../prompts/core/default/correction/nebenwege/auto-instruction.md';
import calcTraceTemplate from '../../prompts/core/default/correction/nebenwege/calc-trace-template.md';
import mathHybridHeader from '../../prompts/core/default/correction/nebenwege/hybrid-header.md';
import mathAutoHeader from '../../prompts/core/default/correction/nebenwege/auto-header.md';
import graphStatusHybrid from '../../prompts/core/default/correction/nebenwege/graph-status-hybrid.md';
import calcTraceStatusHybrid from '../../prompts/core/default/correction/nebenwege/calc-trace-status-hybrid.md';
import calcTraceFiktiveWerte from '../../prompts/core/default/correction/nebenwege/calc-trace-fiktive-werte.md';

const text = vorlagenText;

/**
 * Was die Engines gerechnet haben — als Bericht für das Modell.
 * 📐➡️💬
 *
 * Wo ein Bewertungsgraph oder eine Rechenkette hinterlegt ist, hat Koreki die
 * Aufgabe bereits deterministisch ausgewertet. Das Ergebnis geht als Vorbefund
 * in den Prompt: das Modell soll begründen, nicht neu rechnen.
 *
 * ABGRENZUNG (prompt-engineering §7): Hier steht nur die AUFBAU-Logik und die
 * Tatsachen je Aufgabe. Die Regeln stehen in `src/prompts/core/default/correction/`:
 * `rechenaufgaben.md` für den Normalweg mit Kriterien, `nebenwege/` für den
 * Rechengraphen und Aufgaben ohne Kriterien.
 *
 * EINMAL STATT JE AUFGABE (27.11.2026): Die Regeln für Rechenaufgaben hingen bis
 * dahin an JEDER Rechenaufgabe — bei vielen Rechenaufgaben entsprechend oft
 * wortgleich, mehr als die Hälfte des Prompts.
 * Je Aufgabe steht jetzt nur, was für sie gilt; die Regeln hängt
 * `rechenaufgabenKernFuer` einmal VOR den Kriterienlisten an (vorn kippten Formel-
 * Urteile seltener als am Ende, gemessen 28.11.2026).
 */

/** Braucht dieser Prompt die Regeln für Rechenaufgaben — und wenn ja, welche? */
export function rechenaufgabenKernFuer(tasksLayout: Task[]): string {
    const braucht = tasksLayout.some(t => !!t.calcTraceResult
        || (!!t.gradingResult && shouldDisablePoints(t.taskType, t.gradingGraph)));
    return braucht ? `\n${rechenaufgabenKern}` : '';
}

/**
 * Bericht der Graph-Engine (PANG) für alle Aufgaben mit Ergebnis.
 *
 * Bei abgeschalteter Punktvergabe bekommt das Modell den Status ohne Punkte
 * (es entscheidet selbst), sonst die verbindliche Punktzahl.
 */
export function buildGraphEngineReport(tasksLayout: Task[]): string {
    let vorevaluierungBlock = '';
    tasksLayout.forEach(t => {
        if (t.gradingResult) {
            const disablePointsActive = shouldDisablePoints(t.taskType, t.gradingGraph);

            vorevaluierungBlock += `\n\n### MATHEMATISCH-DETERMINISTISCHE VOREVALUIERUNG FÜR "${t.name}":\n`;
            vorevaluierungBlock += (disablePointsActive ? mathHybridHeader : mathAutoHeader) + `\n\n`;
            vorevaluierungBlock += mathFallbackInstruction + `\n\n`;
            
            if (disablePointsActive) {
                vorevaluierungBlock += text(graphStatusHybrid) + `\n`;
            } else {
                vorevaluierungBlock += `- ZU VERGEBENDE PUNKTE: ${t.gradingResult.totalPoints} von max ${t.gradingResult.maxPoints} Punkten.\n`;
            }

            vorevaluierungBlock += `- DETAIL-ERGEBNISSE DER EINZELNEN SCHRITTE:\n`;
            t.gradingResult.stepResults.forEach((step: StepResult) => {
                const statusStr = step.status === 'correct' ? 'Korrekt' : 
                                step.status === 'consecutive_correct' ? 'Folgefehler-Kompensiert (Korrekt gewertet)' : 
                                'Fehlerhaft';
                vorevaluierungBlock += `  * Schritt/Variable "${step.variableId}": Schülerwert: "${step.studentValue !== undefined && step.studentValue !== null ? step.studentValue : 'nicht angegeben'}", Erwartet: "${step.expectedValue}", Status: ${statusStr}. ${step.note}\n`;
            });

            if (!disablePointsActive) {
                vorevaluierungBlock += `\n` + setzeEin(mathAutoInstruction, '{{POINTS}}', String(t.gradingResult.totalPoints));
            }
        }
    });
    return vorevaluierungBlock;
}

/**
 * Bericht der Rechenketten-Engine (CalcTrace) für alle Aufgaben mit Ergebnis.
 *
 * Liegen strukturierte Kriterien vor, wird jedes einzeln aufgeführt — mit dem
 * Hinweis, welche die Sandbox bereits entschieden hat und welche das Modell
 * beurteilen muss.
 */
export function buildCalcTraceEngineReport(tasksLayout: Task[]): string {
    let calcTraceVorevaluierungBlock = '';
    tasksLayout.forEach(t => {
        if (t.calcTraceResult) {
            const calcTraceResult = t.calcTraceResult; // const: Verengung gilt sonst nicht im Callback
            const targetGoal: Partial<TargetGoal> = t.targetGoal || {};
            const criteria = targetGoal.criteria;

            if (criteria && Array.isArray(criteria) && criteria.length > 0) {
                // Structured criteria path
                let criteriaBlock = `\n### STRUKTURIERTE BEWERTUNGSKRITERIEN FÜR "${t.name}":\n`;

                // Nur Kriterien, die tatsaechlich das Modell entscheidet. Alles andere ist
                // bereits entschieden und wird nur noch mitgeteilt — es waere sinnlos, dafuer
                // eine Punktzahl anzufordern, die anschliessend verworfen wird.
                const zuBeurteilendeIds: string[] = [];

                criteria.forEach((crit: GradingCriterion) => {
                    const idx = (crit.targetIndex !== undefined && crit.targetIndex !== null) ? crit.targetIndex : 0;
                    const pt = calcTraceResult.perTargetResult?.find((r: PerTargetResult) => r.targetIndex === idx);
                    let statusText = '';

                    const engineVerdict = isEngineOwned(crit.source)
                        ? resolveEngineVerdict(crit.source, idx, calcTraceResult)
                        : undefined;

                    if (engineVerdict?.unentschieden) {
                        // Die Sandbox legt sich nicht fest (siehe `EngineVerdict.unentschieden`).
                        // Das Kriterium wandert zu den zu beurteilenden — sonst bliebe es ohne
                        // Punktzahl: Das Modell liefert nur fuer angeforderte Kriterien eine.
                        zuBeurteilendeIds.push(crit.id);
                        statusText = `[von dir zu beurteilen — ${engineVerdict.begruendung}]`;
                    } else if (engineVerdict) {
                        statusText = engineVerdict.erfuellt
                            ? `✓ ERFÜLLT — ${crit.punktwert} Punkte, bereits von der Sandbox entschieden (${engineVerdict.begruendung})`
                            : `✗ NICHT ERFÜLLT — 0 Punkte, bereits von der Sandbox entschieden (${engineVerdict.begruendung})`;
                    } else {
                        zuBeurteilendeIds.push(crit.id);

                        if (!pt || pt.associatedStepIds.length === 0) {
                            statusText = `[von dir zu beurteilen — Achtung: Für diesen Zielwert wurden keine Schritte im Schülertext gefunden]`;
                        } else {
                            const stepsStr = ` anhand der Schritte: ${pt.associatedStepIds.join(', ')}`;
                            // Hier stand bis 27.11.2026 an jedem Formel-Kriterium ein HINWEIS
                            // "als ERFUELLT zu werten, wenn die mathematische Struktur stimmt".
                            // Was er erlaubte, regelt der Skill `math-formula-concept` — dort
                            // mit Grenzen, die dem Hinweis fehlten. Im Mitschnitt wandte qwen3.8
                            // die Skill-Regel "Einheit statt Groesse = 0 P." zuerst an und
                            // verwarf sie dann, weil der Hinweis direkt am Kriterium stand.
                            statusText = `[von dir zu beurteilen${stepsStr}]`;
                        }
                    }

                    criteriaBlock += `- Kriterium "${crit.id}" (${crit.label} - ${crit.punktwert} Punkte max): ${statusText}\n`;
                });

                criteriaBlock += zuBeurteilendeIds.length > 0
                    ? `Von dir zu beurteilen: ${zuBeurteilendeIds.map(id => `"${id}"`).join(', ')}\n`
                    : `Von dir zu beurteilen: keines (alle von der Sandbox entschieden)\n`;

                calcTraceVorevaluierungBlock += `\n` + criteriaBlock;
            } else {
                // Legacy path fallback
                const disablePointsActive = shouldDisablePoints(t.taskType, t.targetGoal);

                let templateStr = calcTraceTemplate;
                templateStr = setzeEin(templateStr, '{{TASK_NAME}}', t.name ?? '');
                templateStr = setzeEin(templateStr, '{{MATH_FALLBACK_INSTRUCTION}}', disablePointsActive ? mathHybridHeader : `${text(mathAutoHeader)}\n\n${mathFallbackInstruction}`);

                if (disablePointsActive) {
                    templateStr = setzeEin(templateStr, '{{ENGINE_STATUS_TEXT}}', text(calcTraceStatusHybrid));
                } else {
                    templateStr = setzeEin(templateStr, '{{ENGINE_STATUS_TEXT}}', `Endziel erreicht: ${t.calcTraceResult.isGoalReached ? 'JA' : 'NEIN'}.`);
                }

                templateStr = setzeEin(templateStr, '{{POINTS_TEXT}}', `[Muss durch LLM auf Basis der Sandbox-Ergebnisse ermittelt werden (max ${t.calcTraceResult.maxPoints} P)]`);
                
                let detailsStr = '';
                if (t.calcTraceResult.reachedTargets && t.calcTraceResult.reachedTargets.length > 0) {
                    if (t.calcTraceResult.sandboxErrors && t.calcTraceResult.sandboxErrors.length > 0) {
                        detailsStr += `  * ` + setzeEin(text(calcTraceFiktiveWerte), '{{WERTE}}', t.calcTraceResult.reachedTargets.join(', ')) + `\n`;
                    } else {
                        detailsStr += `  * ERREICHTE MEILENSTEINE: ${t.calcTraceResult.reachedTargets.join(', ')}\n`;
                    }
                }
                if (t.calcTraceResult.missedTargets && t.calcTraceResult.missedTargets.length > 0) {
                    detailsStr += `  * VERFEHLTE ODER ÜBERSPRUNGENE MEILENSTEINE: ${t.calcTraceResult.missedTargets.join(', ')}\n`;
                }
                if (t.calcTraceResult.sandboxErrors && t.calcTraceResult.sandboxErrors.length > 0) {
                    detailsStr += `  * Sandbox Fehler: ${t.calcTraceResult.sandboxErrors.join(', ')}\n`;
                }
                templateStr = templateStr.replace('</engine_status>', `${detailsStr}</engine_status>`);

                calcTraceVorevaluierungBlock += `\n` + templateStr;
            }
        }
    });
    return calcTraceVorevaluierungBlock;
}
