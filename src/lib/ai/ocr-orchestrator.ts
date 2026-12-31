import { executeMistralRequest } from './mistral-provider';
import { executeOllamaRequest } from './ollama-logic';
import { executeOpenAIRequest } from './openai-provider';
import { promisePool } from './promise-pool';
import { AppSettings } from '../../types';
import { istAbrechenbar } from './billing-gate';
import { logger } from '../logger';
import { apiClient } from '../api-client';
import { DEFAULT_OPENAI_COMPATIBLE_MODEL } from './provider-connection';
import { teileSeite } from '../bild-zuschnitt';
import { istAnfrageAbgelehnt } from './vision-nachricht';
import { einstellungenZumLesen } from './lesemodell';

/**
 * Liest Mistral diese Seite? Im STANDARD-Betrieb entscheidet der Server: Mit
 * `isComplex` geht die Bilderkennung dort an den OpenAI-kompatiblen Anbieter, auch wenn
 * in den Einstellungen Mistral steht (`pages/api/extract-image`).
 */
const liestMistral = (settings: AppSettings, direkt: boolean, isComplex = true): boolean =>
    settings?.provider !== 'ollama' && settings?.provider !== 'openai-compatible' && (direkt || !isComplex);

/**
 * Die Bilder je Seite: gerade gedreht und in zwei Haelften (`lib/bild-zuschnitt`), ausser
 * bei Mistral. Dort brachte es nichts, und der OCR-Endpunkt nimmt nur ein Bild.
 * Der zweite Versuch einer festgefahrenen Seite liest sie ganz: Er soll etwas ANDERES
 * probieren als der erste.
 */
async function bilderJeSeite(buffers: string[], mimeType: string, settings: AppSettings, ganz: boolean): Promise<string[][]> {
    if (ganz || settings?.visionFehlversuche || !mimeType.startsWith('image/')) return buffers.map(b => [b]);
    const seiten: string[][] = [];
    // Nacheinander: Jede Seite belegt beim Zeichnen gut 30 MB.
    for (const base64 of buffers) seiten.push((await teileSeite({ base64, mimeType })).map(b => b.base64));
    return seiten;
}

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
    const seitenBilder = await bilderJeSeite(buffers, mimeType, settings, liestMistral(settings, appMode === 'PURE', isComplex));

    if (appMode === 'PURE') {
        // Im STANDARD-Weg macht das die Route, nachdem sie die Wahl des Administrators eingesetzt hat.
        const leseEinstellungen = einstellungenZumLesen(settings);
        const mistralKey = settings?.mistralKey;
        const openaiKey = settings?.openaiKey;

        if (settings?.provider === 'openai-compatible') {
            if (!openaiKey) throw new Error("OPENAI_KEY_MISSING");
        } else if (settings?.provider !== 'ollama') {
            if (!mistralKey) throw new Error("PURE_KEY_MISSING");
        }

        const liesSeite = async (bilder: string[]): Promise<string> => {
            const payload = { seitenBilder: bilder, mimeType, fehlversuche: settings?.visionFehlversuche };
            if (settings?.provider === 'ollama') {
                const data = await executeOllamaRequest(
                    'vision',
                    payload,
                    leseEinstellungen,
                    signal
                );
                return data.text;
            } else if (settings?.provider === 'openai-compatible') {
                const baseUrl = settings.openaiUrl || '';
                const apiKey = settings.openaiKey || '';
                const model = leseEinstellungen.openaiModel || DEFAULT_OPENAI_COMPATIBLE_MODEL;
                const data = await executeOpenAIRequest(
                    'vision',
                    payload,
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
                    { buffer: bilder[0], mimeType, fehlversuche: settings?.visionFehlversuche },
                    mistralKey,
                    { isScan, model: settings.model, signal }
                );
                return data.text;
            }
        };

        const pageResults = await promisePool(seitenBilder, 1, async (bilder, idx) => {
            if (idx > 0) {
                await new Promise(r => setTimeout(r, 1000));
            }
            try {
                return await liesSeite(bilder);
            } catch (error) {
                if (bilder.length === 1 || !istAnfrageAbgelehnt(error)) throw error;
                logger.warn('[Bilderkennung] Anbieter lehnt geteilte Seite ab, lese sie ganz');
                return liesSeite([buffers[idx]]);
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
        const sende = (seiten: string[][]) => apiClient.fetch('/api/extract-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                // Ein Eintrag je Seite; eine geteilte Seite ist eine Liste ihrer Haelften.
                buffers: seiten.map(bilder => (bilder.length === 1 ? bilder[0] : bilder)),
                mimeType,
                settings,
                isScan,
                isComplex: isComplex ?? true, // Default to true (Aggressive/Large Vision) for SaaS legacy compatibility
                pageCount
            }),
            signal
        });
        let res = await sende(seitenBilder);
        let extractData = await res.json();
        if (!res.ok && extractData.ganzeSeite && seitenBilder.some(bilder => bilder.length > 1)) {
            logger.warn('[Bilderkennung] Anbieter lehnt geteilte Seiten ab, lese sie ganz');
            res = await sende(buffers.map(b => [b]));
            extractData = await res.json();
        }
        if (!res.ok) throw new Error(extractData.error || 'Fehler bei der OCR-Bilderkennung');
        // Aeltere Server liefern nur den Gesamttext — dann eine einzige "Seite".
        return Array.isArray(extractData.seiten) ? extractData.seiten : [extractData.text];
    }
}
