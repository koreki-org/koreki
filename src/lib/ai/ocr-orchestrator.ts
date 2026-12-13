import { executeMistralRequest } from './mistral-provider';
import { executeOllamaRequest } from './ollama-logic';
import { executeOpenAIRequest } from './openai-provider';
import { promisePool } from './promise-pool';
import { AppSettings } from '../../types';
import { istAbrechenbar } from './billing-gate';
import { logger } from '../logger';
import { apiClient } from '../api-client';
import { DEFAULT_OPENAI_COMPATIBLE_MODEL } from './provider-connection';

/**
 * Orchestrates OCR requests, choosing between direct Mistral API (PURE) or Koreki Backend (STANDARD).
 * Industrial Parallel Architecture (Tier-1 Safe Concurrency: 2)
 */
export async function performOCRRequest(
    ...args: Parameters<typeof performOCRSeiten>
): Promise<string> {
    return (await performOCRSeiten(...args)).join('\n\n');
}

/**
 * Wie `performOCRRequest`, aber der Text je Seite einzeln (01.12.2026): Daraus
 * findet die Pruefansicht die Scan-Seite einer Aufgabe (`lib/seite-fuer-aufgabe`).
 * Dieselben Anbieter-Aufrufe — nur das Zusammenkleben entfaellt.
 */
export async function performOCRSeiten(
    bufferOrBuffers: string | string[],
    mimeType: string,
    isRedacted: boolean,
    appMode: 'PURE' | 'STANDARD' | 'TRIAL' | undefined,
    settings: AppSettings,
    isScan: boolean = false,
    pageCount?: number,
    isComplex?: boolean,
    signal?: AbortSignal
): Promise<string[]> {
    const buffers = Array.isArray(bufferOrBuffers) ? bufferOrBuffers : [bufferOrBuffers];

    if (appMode === 'PURE') {
        const mistralKey = settings?.mistralKey;
        const openaiKey = settings?.openaiKey;

        if (settings?.provider === 'openai-compatible') {
            if (!openaiKey) throw new Error("OPENAI_KEY_MISSING");
        } else if (settings?.provider !== 'ollama') {
            if (!mistralKey) throw new Error("PURE_KEY_MISSING");
        }

        const pageResults = await promisePool(buffers, 1, async (b64, idx) => {
            if (idx > 0) {
                await new Promise(r => setTimeout(r, 1000));
            }
            if (settings?.provider === 'ollama') {
                const data = await executeOllamaRequest(
                    'vision',
                    { buffer: b64, mimeType, fehlversuche: settings?.visionFehlversuche },
                    settings,
                    signal
                );
                return data.text;
            } else if (settings?.provider === 'openai-compatible') {
                const baseUrl = settings.openaiUrl || '';
                const apiKey = settings.openaiKey || '';
                const model = settings.openaiModel || DEFAULT_OPENAI_COMPATIBLE_MODEL;
                const data = await executeOpenAIRequest(
                    'vision',
                    { buffer: b64, mimeType, fehlversuche: settings?.visionFehlversuche },
                    baseUrl,
                    apiKey,
                    {
                        model,
                        temperature: settings?.visionTemperature,
                        topP: settings?.visionTopP,
                        maxTokens: settings?.visionMaxTokens,
                        presencePenalty: settings?.visionPresencePenalty,
                        signal
                    }
                );
                return data.text;
            } else {
                // INDUSTRIAL SIDING: Use Vision if isComplex is forced or Large model is selected
                const forceComplex = isComplex === true;
                const isLargeModel = settings.model?.toLowerCase().includes('large');
                const action = (forceComplex || isLargeModel) ? 'vision' : 'ocr';
                
                // If isComplex is explicitly false, force 'ocr' action
                const finalAction = isComplex === false ? 'ocr' : action;

                // Die Pruefung oben deckt diesen Zweig ab; hier lokal wiederholt,
                // damit die Zusicherung am Aufrufort sichtbar und geprueft ist.
                if (!mistralKey) throw new Error("PURE_KEY_MISSING");

                const data = await executeMistralRequest(
                    finalAction,
                    { buffer: b64, mimeType, fehlversuche: settings?.visionFehlversuche },
                    mistralKey,
                    { isScan, model: settings.model, signal }
                );
                return data.text;
            }
        });

        const seiten = pageResults.map(t => t ?? '');

        // Billing for PURE mode (Ping only, no data) - Skipped on Local/Desktop to prevent Network/CSP errors
        // und bei lokalem Ollama: dieselbe Bedingung wie im ai-orchestrator.
        // Sie stand hier frueher ohne den Ollama-Teil — wer im PURE-Modus ein
        // lokales Modell betrieb, zahlte fuer OCR-Seiten, aber nicht fuer
        // Korrekturen (18.08.2026).
        if (istAbrechenbar(settings)) {
            await apiClient.fetch('/api/billing/pure-deduct', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pageCount: buffers.length,
                    action: 'ocr',
                    isScan: isScan
                })
            }).catch(e => logger.error("Billing ping failed", e));
        }

        return seiten;
    } else {
        const res = await apiClient.fetch('/api/extract-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                buffers,
                mimeType,
                settings,
                isScan,
                isComplex: isComplex ?? true, // Default to true (Aggressive/Large Vision) for SaaS legacy compatibility
                pageCount
            }),
            signal
        });
        const extractData = await res.json();
        if (!res.ok) throw new Error(extractData.error || 'Fehler bei der OCR-Bilderkennung');
        // Aeltere Server liefern nur den Gesamttext — dann eine einzige "Seite".
        return Array.isArray(extractData.seiten) ? extractData.seiten : [extractData.text];
    }
}
