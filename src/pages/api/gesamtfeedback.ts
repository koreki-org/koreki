import { AIConfigError, resolveAiHttpError } from '@/lib/ai/provider-error';
import type { NextApiResponse } from 'next';
import { z } from 'zod';
import { anbieterEinstellungenSchema } from '@/lib/ai/settings-schema';
import { executeMistralRequest } from '@/lib/ai/mistral-provider';
import { executeOpenAIRequest } from '@/lib/ai/openai-provider';
import { executeOllamaRequest } from '@/lib/ai/ollama-logic';
import { logger } from '@/lib/logger';
import { withSecurity, AuthenticatedRequest } from '@/lib/security';
import { sanitizeClientAiSettings } from '@/lib/ai/client-settings-gate';
import { checkAiBudget, checkAndDeductCredits, checkCompliance } from '@/lib/billing';
import { isLocalInstance } from '@/lib/env-context';
import { requireOpenAiConnection } from '@/lib/ai/provider-connection';
import { toErrorMessage } from '@/lib/error-message';

/**
 * Gesamtfeedback an die Aenderungen der Lehrkraft anpassen (Reiter „Gesamt“).
 * Ein Aufruf, 1 Credit im gehosteten Dienst. Was das Modell bekommt und warum
 * keine Schuelerantworten: `lib/ai/gesamtfeedback-prompt.ts`.
 */

const gesamtfeedbackSchema = z.object({
    gesamtfeedback: z.string().min(1, 'Es gibt noch kein Gesamtfeedback, das sich anpassen ließe.'),
    aufgaben: z.array(z.object({
        name: z.string(),
        punkte: z.number(),
        maxPunkte: z.number(),
        kiPunkte: z.number().optional(),
        feedback: z.string(),
        geaendert: z.boolean()
    })).min(1, 'Die Arbeit hat keine Aufgaben.'),
    settings: anbieterEinstellungenSchema
});

export default withSecurity(async (req: AuthenticatedRequest, res: NextApiResponse) => {
    if (req.method !== 'POST') {
        return res.status(405).json({ message: 'Method not allowed' });
    }

    try {
        const validation = gesamtfeedbackSchema.safeParse(req.body);
        if (!validation.success) {
            return res.status(400).json({ error: validation.error.issues[0].message });
        }
        const { gesamtfeedback, aufgaben, settings: clientSettings } = validation.data;

        // Im SaaS stammen Anbieter-Endpunkt und -Schluessel ausschliesslich aus der Server-Env.
        const settings = sanitizeClientAiSettings(clientSettings, req.url);
        const userId = req.user.claims?.sub;

        // Das Feedback der Lehrkraft handelt von einer Schuelerin oder einem Schueler —
        // derselbe Riegel wie bei der Zweitmeinung.
        const komplianzFehler = await checkCompliance(userId ?? '');
        if (komplianzFehler) {
            return res.status(403).json({ error: komplianzFehler });
        }
        const budgetError = await checkAiBudget('correction');
        if (budgetError) {
            return res.status(429).json({ error: budgetError });
        }
        if (!isLocalInstance()) {
            if (!userId) throw new Error('Nutzer-ID fehlt.');
            await checkAndDeductCredits(userId, 1);
        }

        const payload = { gesamtfeedback, aufgaben };
        const lehrkraftRegeln = {
            customPrompt: settings.correctionPrompt,
            activeSkillIds: settings.activeSkillIds
        };

        let ergebnis: Record<string, unknown>;
        if (settings.provider === 'ollama') {
            ergebnis = await executeOllamaRequest('gesamtfeedback', payload, settings);
        } else if (settings.provider === 'openai-compatible') {
            const verbindung = requireOpenAiConnection(settings);
            ergebnis = await executeOpenAIRequest('gesamtfeedback', payload, verbindung.baseUrl, verbindung.apiKey, {
                model: verbindung.model, enableThinking: settings.enableThinking, ...lehrkraftRegeln
            });
        } else {
            const mistralKey = settings.mistralKey || process.env.MISTRAL_API_KEY;
            if (!mistralKey) throw new AIConfigError('Mistral API-Key fehlt.');
            ergebnis = await executeMistralRequest('gesamtfeedback', payload, mistralKey, { model: settings.model, ...lehrkraftRegeln });
        }

        const text = typeof ergebnis.overallFeedback === 'string' ? ergebnis.overallFeedback.trim() : '';
        if (!text) {
            return res.status(502).json({ error: 'Die KI hat kein Gesamtfeedback zurückgegeben. Versuch es noch einmal.' });
        }
        return res.status(200).json({ overallFeedback: text });
    } catch (error) {
        logger.error('[API:Gesamtfeedback] Error', { endpoint: req.url, message: toErrorMessage(error) });
        const { status, message } = resolveAiHttpError(error, 'Fehler beim Anpassen des Gesamtfeedbacks.');
        return res.status(status).json({ error: message });
    }
}, { isAi: true });
