/**
 * CalcTrace Extraction — AI-Assisted Extraction of Student AST
 *
 * Extract student mathematical steps into an AST for Sandbox evaluation.
 * Pure logic module (no React, no State).
 */

import { executeMistralRequest } from '../ai/mistral-provider';
import { MISTRAL_MEDIUM_MODEL } from '../ai/constants';
import { executeOllamaRequest } from '../ai/ollama-logic';
import { executeOpenAIRequest } from '../ai/openai-provider';
import { isDesktopTarget } from '@/lib/env-context';
import { logger } from '@/lib/logger';
import type { StudentASTStep } from './calc-trace-types';
import type { AppSettings } from '../../types';
import { requireOpenAiConnection } from '../ai/provider-connection';
import { vorlagenText } from '../prompt-placeholder';
import rechenwegAuslesen from '../../prompts/calc-trace/rechenweg-auslesen.md';

/**
 * Signalisiert, dass die Extraktion technisch fehlgeschlagen ist (API-Fehler, unlesbare
 * Antwort, fehlender Key) — im Unterschied zu einer erfolgreichen Extraktion ohne Schritte.
 *
 * Die Unterscheidung ist bewertungsrelevant: Ein leerer AST heisst "der Schueler hat nichts
 * gerechnet" und fuehrt zu 0 Punkten. Ein Fehler heisst "nicht pruefbar" und muss in die
 * manuelle Nachkontrolle laufen, statt als Schuelerversagen ausgewertet zu werden.
 */
export class CalcTraceExtractionError extends Error {
  constructor(message: string, public readonly originalError?: unknown) {
    super(message);
    this.name = 'CalcTraceExtractionError';
    // tsconfig target ist es5 — ohne das schlaegt `instanceof` bei Error-Subklassen fehl.
    Object.setPrototypeOf(this, CalcTraceExtractionError.prototype);
  }
}

export const STUDENT_AST_SCHEMA = {
  type: "object",
  properties: {
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "step_1, step_2, etc." },
          original_text: { type: "string", description: "The EXACT raw text the student wrote for this step (e.g. '23 V x 10 A = 2300 W'). MUST be extracted 1:1." },
          formula: { type: "string", description: "mathjs compatible formula string, referencing previous step ids if needed" },
          result: { type: "number", description: "the actual number the student wrote down as the result for this step" },
          unit: { type: "string", description: "the physical unit the student wrote next to the result (e.g. 'mA', 'kΩ', 'W', 'V'). Omit if no unit was written." },
          formulaUnit: { type: "string", description: "The unit of the numeric result of 'formula' BEFORE converting to 'unit'. Required if formula is unitless but has different scale than result. E.g. 'A' for formula '12/6500' yielding 0.001846, where result is 1.846 mA." }
        },
        required: ["id", "original_text", "formula", "result"]
      }
    }
  },
  required: ["steps"]
};

/**
 * Eine Zahl, die eindeutig als solche gemeint ist.
 *
 * Das Schema verlangt `result` als JSON-Zahl. Modelle liefern sie trotzdem
 * gelegentlich als Text — und dann wird es gefährlich: „2,300" ist im Deutschen
 * ZWEIDEUTIG (2,3 oder 2300). Wer hier rät, rät gegen die Schülerin.
 *
 * Deshalb nur, was unmissverständlich ist: eine Zahl, oder eine Zeichenkette
 * aus Ziffern mit höchstens einem Punkt. Alles andere gilt als nicht prüfbar.
 */
function alsEindeutigeZahl(wert: unknown): number | null {
  if (typeof wert === 'number') return Number.isFinite(wert) ? wert : null;
  if (typeof wert !== 'string') return null;

  const knapp = wert.trim();
  return /^-?\d+(\.\d+)?$/.test(knapp) ? parseFloat(knapp) : null;
}

/**
 * Prüft die Schritte, bevor die Engine sie bewertet.
 *
 * WARUM DAS HIER STEHT — und nicht in der Engine:
 *
 * Diese Datei unterscheidet als einzige zwischen „der Schüler hat nichts
 * gerechnet" (leeres Ergebnis, 0 Punkte) und „nicht prüfbar" (Fehler, manuelle
 * Nachkontrolle). Genau diese Unterscheidung ging verloren, sobald ein Schritt
 * unbrauchbar war: die Engine meldete dann einen RECHENFEHLER DES SCHÜLERS
 * (18.08.2026 nachgestellt).
 *
 *   result: "2,300"   -> „Formel ergibt 2300, aber Schüler notierte …"
 *   result fehlt      -> dieselbe Meldung
 *   formula fehlt     -> „Syntax-Fehler … Cannot read properties of undefined"
 *
 * In allen drei Fällen hatte die Schülerin richtig gerechnet. Ein Fehler der
 * Extraktion darf nicht zu ihren Lasten gehen — das steht im Kopf dieser Datei
 * und galt für den Weg dorthin, nicht für das, was ankam.
 */
function pruefeSchritte(rohe: unknown[]): StudentASTStep[] {
  return rohe.map((roh, i) => {
    const stelle = `Schritt ${i + 1}`;
    if (!roh || typeof roh !== 'object') {
      throw new CalcTraceExtractionError(`${stelle} der Extraktion ist kein Objekt.`);
    }

    const s = roh as Record<string, unknown>;

    if (typeof s.formula !== 'string' || !s.formula.trim()) {
      throw new CalcTraceExtractionError(`${stelle} der Extraktion hat keine Formel.`);
    }

    const ergebnis = alsEindeutigeZahl(s.result);
    if (ergebnis === null) {
      throw new CalcTraceExtractionError(
        `${stelle} der Extraktion hat kein eindeutiges Ergebnis (${JSON.stringify(s.result)}).`
      );
    }

    return {
      ...(s as unknown as StudentASTStep),
      id: typeof s.id === 'string' && s.id.trim() ? s.id : `step_${i + 1}`,
      result: ergebnis
    };
  });
}

/**
 * Extracts student answers into an AST.
 */
export async function extractStudentAST(
  studentText: string,
  appMode: 'PURE' | 'STANDARD' | 'TRIAL' | undefined,
  settings: AppSettings,
  taskName?: string,
  previousAST?: StudentASTStep[],
  correctionInstruction?: string
): Promise<StudentASTStep[]> {
  try {
    const systemPrompt = vorlagenText(rechenwegAuslesen);

    const payload = {
      studentText,
      taskName,
      systemPrompt,
      previousAST,
      correctionInstruction
    };

    let extracted: any = { steps: [] };

    const isClientSide = appMode === 'PURE' || isDesktopTarget();

    if (isClientSide) {
      if (settings?.provider === 'ollama') {
        extracted = await executeOllamaRequest('calc-trace-extraction', payload, settings, undefined, { responseSchema: STUDENT_AST_SCHEMA });
      } else if (settings?.provider === 'openai-compatible') {
        const baseUrl = settings.openaiUrl || '';
        const apiKey = settings.openaiKey || '';
        extracted = await executeOpenAIRequest('calc-trace-extraction', payload, baseUrl, apiKey, {
          model: settings.openaiModel,
          temperature: 0.0,
          topP: 0.1,
          maxTokens: 4000,
          responseSchema: STUDENT_AST_SCHEMA
        });
      } else {
        const mistralKey = settings?.mistralKey;
        if (!mistralKey) throw new Error('PURE_KEY_MISSING');
        extracted = await executeMistralRequest('calc-trace-extraction', payload, mistralKey, {
          model: settings?.model || MISTRAL_MEDIUM_MODEL,
          temperature: 0.0,
          topP: 0.1,
          maxTokens: 1000,
          responseSchema: STUDENT_AST_SCHEMA
        });
      }
    } else {
      // Server-Side execution logic
      if (typeof window === 'undefined') {
        if (settings.provider === 'ollama') {
          extracted = await executeOllamaRequest('calc-trace-extraction', payload, settings, undefined, { responseSchema: STUDENT_AST_SCHEMA });
        } else if (settings.provider === 'mistral') {
          const apiKey = settings.mistralKey || process.env.MISTRAL_API_KEY;
          if (!apiKey) throw new Error('Mistral API-Key fehlt.');
          extracted = await executeMistralRequest('calc-trace-extraction', payload, apiKey, {
            model: settings?.model || MISTRAL_MEDIUM_MODEL, // Always use the highly capable medium model for extraction by default
            temperature: 0.0,
            topP: 0.1,
            maxTokens: 1000,
            responseSchema: STUDENT_AST_SCHEMA
          });
        } else {
          const { baseUrl, apiKey, model } = requireOpenAiConnection(settings);

          extracted = await executeOpenAIRequest('calc-trace-extraction', payload, baseUrl, apiKey, {
            model,
            temperature: 0.0,
            topP: 0.1,
            maxTokens: 4000,
            responseSchema: STUDENT_AST_SCHEMA
          });
        }
      } else {
        throw new CalcTraceExtractionError('Serverseitige Extraktion wurde im Browser aufgerufen.');
      }
    }

    if (typeof extracted === 'string') {
        try {
            extracted = JSON.parse(extracted);
        } catch (e) {
            throw new CalcTraceExtractionError('Antwort der Extraktions-KI ist kein gueltiges JSON.', e);
        }
    }

    // Ein leeres steps-Array ist ein gueltiges Ergebnis (Schueler hat nicht gerechnet).
    // Eine Antwort ohne steps-Array ist dagegen kaputt und darf nicht als solches gelten.
    if (!extracted || !Array.isArray(extracted.steps)) {
      throw new CalcTraceExtractionError('Antwort der Extraktions-KI enthaelt kein "steps"-Array.');
    }

    return pruefeSchritte(extracted.steps);
  } catch (err) {
    logger.error('[CalcTrace AST Extraction] LLM failed:', err);
    throw err instanceof CalcTraceExtractionError
      ? err
      : new CalcTraceExtractionError('Die Extraktion des Rechenwegs ist fehlgeschlagen.', err);
  }
}
