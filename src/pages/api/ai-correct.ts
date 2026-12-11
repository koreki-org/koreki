import { AIConfigError, resolveAiHttpError } from '@/lib/ai/provider-error';
import type { NextApiResponse } from 'next';
import prisma from '@/lib/prisma';
import { parseCorrectionResult } from '@/lib/ai/ai-orchestrator';
import { runLocalGradingEngines } from '@/lib/ai/local-grading-pass';
import { executeMistralRequest } from '@/lib/ai/mistral-provider';
import { executeOpenAIRequest } from '@/lib/ai/openai-provider';
import { executeOllamaRequest } from '@/lib/ai/ollama-logic';
import { legeRohantwortAb } from '@/lib/ai/rohantwort-mitschnitt';
import { CorrectionSchema } from '@/lib/validation';
import { AppSettings } from '@/types';
import { checkAiBudget, checkCompliance, checkCreditsAvailable, performBillingAction } from '@/lib/billing';
import { sanitizeClientAiSettings } from '@/lib/ai/client-settings-gate';
import { MISTRAL_MEDIUM_MODEL } from '@/lib/ai/constants';
import { logger } from '@/lib/logger';
import { isLocalInstance } from '@/lib/env-context';

import { withSecurity, requireUserId, AuthenticatedRequest } from '@/lib/security';
import { requireOpenAiConnection } from '@/lib/ai/provider-connection';
import { toErrorMessage } from '@/lib/error-message';

export default withSecurity(async (req: AuthenticatedRequest, res: NextApiResponse) => {
    try {
        const validation = CorrectionSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: validation.error.issues[0].message });
        }

        const {
            modelSolution,
            studentText,
            settings: clientSettings,
            tasksLayout,
            pageCount,
            expertProfileName,
            gradingMemory,
            fehlversuche
        } = validation.data;

        // Im SaaS stammen Anbieter-Endpunkt und -Schluessel ausschliesslich aus
        // der Server-Env; lokale Instanzen behalten ihre eigene Konfiguration.
        const settings = sanitizeClientAiSettings(clientSettings, req.url);

        const logtoId = requireUserId(req);

        logger.info('[API:ai-correct] Received correction request', {
            hasModelSolution: !!modelSolution,
            studentTextLength: studentText?.length || 0,
            tasksCount: tasksLayout?.length || 0,
            expertProfileName,
            hasGradingMemory: !!gradingMemory,
            gradingMemoryCasesCount: gradingMemory?.length || 0
        });



        // --- COMPLIANCE EARLY GATEKEEPER ---
        //
        // GEFUNDEN BEIM LESEN, 19.08.2026: Hier stand `resolveActiveWorkspace`.
        // Diese Funktion prueft die AVV-Zustimmung gar nicht und wirft nie —
        // sie schlaegt nur einen Workspace nach. Die Ueberschrift stimmte
        // also nicht: Der Riegel war an dieser Stelle wirkungslos, und die
        // einzige echte Pruefung lief in `performBillingAction`, also NACH
        // dem Anbieter-Aufruf. Schuelertext ging raus, und erst danach fiel
        // auf, dass die Schule nie zugestimmt hatte.
        const komplianzFehler = await checkCompliance(logtoId);
        if (komplianzFehler) {
            return res.status(403).json({ error: komplianzFehler });
        }

        const effectivePageCount = Math.max(1, pageCount || 1);
        const requiredCredits = effectivePageCount * 1;

        if (!settings) {
            return res.status(400).json({ error: 'Einstellungen fehlen.' });
        }

        // Guthaben VOR dem Anbieter-Aufruf pruefen — die Abrechnung unten laeuft
        // erst danach und wuerde die Kosten sonst bereits ausgeloest haben.
        //
        // GEFUNDEN BEIM LESEN, 18.08.2026: Genau das stimmte nicht. Diese beiden
        // Sperren standen HINTER `runLocalGradingEngines` — und dieser Lauf ruft
        // selbst den Anbieter, einmal je Rechenketten- oder Graph-Aufgabe, plus
        // Nachbesserungsversuche. Eine Lehrkraft ohne Guthaben loeste damit die
        // gesamte Extraktion aus und bekam ERST DANACH die 402. Die
        // Kostenbremse der Instanz (Saeule 7) war fuer dieselben Aufrufe
        // ebenfalls wirkungslos, obwohl sie als absoluter Monatsdeckel gedacht
        // ist.
        //
        // Das Geschwister-Modul `clean-and-analyze.ts` hatte die Reihenfolge von
        // Anfang an richtig. Wieder dieselbe Klasse: die Regel galt an einer
        // Stelle und an der Nachbarstelle nicht.
        const creditError = await checkCreditsAvailable(logtoId!, requiredCredits);
        if (creditError) {
            return res.status(402).json({ error: creditError });
        }

        // --- AI Cost Brake (Saeule 7): absoluter Monatsdeckel der Instanz ---
        const budgetError = await checkAiBudget('correction');
        if (budgetError) {
            return res.status(429).json({ error: budgetError });
        }

        // Wo Graph oder Rechenkette hinterlegt sind, rechnet Koreki selbst — vor dem
        // KI-Aufruf. Denselben Lauf macht der Client-Weg im ai-orchestrator.
        //
        // Steht BEWUSST hinter den beiden Sperren: Der Lauf kostet echte
        // Anbieter-Aufrufe (siehe oben).
        if (tasksLayout && Array.isArray(tasksLayout)) {
            await runLocalGradingEngines({
                tasksLayout,
                studentText,
                appMode: 'STANDARD',
                settings: settings as unknown as AppSettings,
                herkunft: 'Server'
            });
        }

        let analysis: any;

        const isComplex = validation.data.isComplex === true;
        
        // In local instances (Desktop/Community), the "High Accuracy" toggle (isComplex)
        // should stay on Mistral (if Mistral is selected) but switch to the pinned MISTRAL_MEDIUM_MODEL.
        // In SaaS mode (where we manage centralized billing/scaling), we keep the default behavior of routing isComplex to OpenAI/Qwen.
        const useOpenAI = settings.provider === 'openai-compatible' || (isComplex && !isLocalInstance());

        if (settings.provider === 'ollama') {
            analysis = await executeOllamaRequest(
                'correction',
                { modelSolution, studentText, tasksLayout, expertProfileName, gradingMemory, fehlversuche },
                settings as AppSettings
            );
        } else if (!useOpenAI) {
            const apiKey = settings.mistralKey || process.env.MISTRAL_API_KEY;
            if (!apiKey) throw new AIConfigError('Mistral API-Key fehlt.');

            // Eine Zeichenkette an dieser Stelle lief an der Pinnung in constants.ts vorbei.
            const mistralModel = MISTRAL_MEDIUM_MODEL;

            analysis = await executeMistralRequest(
                'correction',
                { modelSolution, studentText, tasksLayout, expertProfileName, fehlversuche },
                apiKey,
                { 
                    customPrompt: settings.correctionPrompt,
                    model: mistralModel,
                    enableThinking: settings.enableThinking,
                    temperature: settings.temperature,
                    topP: settings.topP,
                    maxTokens: settings.maxTokens,
                    gradingMemory,
                    activeSkillIds: settings.activeSkillIds,
                    customSkills: settings.customSkills
                }
            );
        } else {
            const { baseUrl, apiKey, model } = requireOpenAiConnection(settings);

            analysis = await executeOpenAIRequest(
                'correction',
                { modelSolution, studentText, tasksLayout, expertProfileName, fehlversuche },
                baseUrl,
                apiKey,
                { 
                    model,
                    enableThinking: settings.enableThinking,
                    temperature: settings.temperature,
                    topP: settings.topP,
                    maxTokens: settings.maxTokens,
                    customPrompt: settings.correctionPrompt,
                    gradingMemory,
                    activeSkillIds: settings.activeSkillIds,
                    customSkills: settings.customSkills
                }
            );
        }

        // --- ATOMIC BILLING & TRACKING ---
        await performBillingAction({
            logtoId,
            module: 'correction',
            inputTokens: analysis.usage?.prompt_tokens || 0,
            outputTokens: analysis.usage?.completion_tokens || 0,
            creditCost: requiredCredits
        });

        // Cleanup usage from response before returning to client if desired
        delete analysis.usage;

        // Apply task mapping
        analysis = parseCorrectionResult(analysis, tasksLayout, studentText);
        if (expertProfileName) {
            analysis.expertProfile = expertProfileName;
        }
        res.status(200).json(analysis);

    } catch (error) {
        logger.error('AI Correct Error', { endpoint: req.url, message: toErrorMessage(error) });
        await legeRohantwortAb(error, 'ai-correct');
        const { status, message } = resolveAiHttpError(error, 'Fehler bei der KI-Analyse.');
        res.status(status).json({ error: message });
    }
}, { isAi: true });
