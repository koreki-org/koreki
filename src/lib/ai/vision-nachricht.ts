/**
 * Eine Seite als Nachricht für die Bilderkennung (29.12.2026).
 * 🖼️
 *
 * Koreki schickt eine Seite in zwei Hälften (`lib/bild-zuschnitt`), außer an Mistral. Wie daraus eine
 * Anfrage wird, stand für Mistral und die OpenAI-kompatiblen Anbieter doppelt da.
 */
import { buildVisionPrompt, type StructuredPrompt } from './prompt-builder';
import type { PromptPayload } from './prompt-dispatch';
import type { ChatNachricht } from './chat-types';
import { isAIProviderError } from './provider-error';
import { toErrorMessage } from '../error-message';

/** Die Bilder einer Seite als Daten-URL, von oben nach unten. Hälften zeichnet Koreki immer als JPEG. */
export function bildUrls(payload: PromptPayload): string[] {
    const bilder = payload.seitenBilder ?? [payload.buffer ?? ''];
    const mimeType = bilder.length > 1 ? 'image/jpeg' : payload.mimeType || 'image/jpeg';
    return bilder.map(bild => `data:${mimeType};base64,${bild}`);
}

/** Anweisung samt Bildern für Anbieter mit Chat-Schnittstelle. */
export function baueVisionNachrichten(payload: PromptPayload): { promptObj: StructuredPrompt; messages: ChatNachricht[] } {
    const urls = bildUrls(payload);
    const promptObj = buildVisionPrompt(urls.length > 1);
    return {
        promptObj,
        messages: [
            { role: 'system', content: promptObj.system },
            {
                role: 'user',
                content: [
                    { type: 'text', text: promptObj.user },
                    ...urls.map(url => ({ type: 'image_url' as const, image_url: { url } }))
                ]
            }
        ]
    };
}

/**
 * Hat der Anbieter die Anfrage selbst abgelehnt? Manche Server nehmen nur ein Bild je
 * Anfrage an. Dann liest Koreki die ganze Seite, statt die Bilderkennung abzubrechen.
 * Der Desktop-Proxy trägt den Status nur im Text.
 */
export function istAnfrageAbgelehnt(error: unknown): boolean {
    if (isAIProviderError(error)) return [400, 413, 422].includes(error.upstreamStatus);
    return /\bHTTP (400|413|422)\b/.test(toErrorMessage(error));
}
