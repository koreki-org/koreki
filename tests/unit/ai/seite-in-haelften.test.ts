/**
 * Geteilte Seiten auf dem Weg zum Anbieter (29.12.2026, außer bei Mistral):
 * Eine Seite bleibt eine Seite, der zweite Leseversuch sieht sie wieder ganz, und ein
 * Anbieter, der zwei Bilder ablehnt, bekommt die ganze Seite.
 */
jest.mock('../../../src/lib/bild-zuschnitt', () => ({
    teileSeite: jest.fn(async (b: { base64: string }) => ['oben', 'unten'].map(teil => ({ base64: `${b.base64}-${teil}`, mimeType: 'image/jpeg' })))
}));
jest.mock('../../../src/lib/ai/ollama-logic', () => ({ executeOllamaRequest: jest.fn(async () => ({ text: 'Text' })) }));
jest.mock('../../../src/lib/ai/openai-provider', () => ({ executeOpenAIRequest: jest.fn(async () => ({ text: 'Text' })) }));
jest.mock('../../../src/lib/ai/mistral-provider', () => ({ executeMistralRequest: jest.fn(async () => ({ text: 'Text' })) }));
jest.mock('../../../src/lib/ai/promise-pool', () => ({
    promisePool: async (liste: unknown[], _: number, f: (x: unknown, i: number) => unknown) => Promise.all(liste.map((x, i) => f(x, i)))
}));
jest.mock('../../../src/lib/api-client', () => ({ apiClient: { fetch: jest.fn() } }));

import { performOCRSeiten } from '../../../src/lib/ai/ocr-orchestrator';
import { executeOllamaRequest } from '../../../src/lib/ai/ollama-logic';
import { executeOpenAIRequest } from '../../../src/lib/ai/openai-provider';
import { executeMistralRequest } from '../../../src/lib/ai/mistral-provider';
import { AIProviderError } from '../../../src/lib/ai/provider-error';
import { apiClient } from '../../../src/lib/api-client';
import { teileSeite } from '../../../src/lib/bild-zuschnitt';

const lies = (modus: 'PURE' | 'STANDARD', settings: Record<string, unknown>, bilder = ['S1'], isComplex?: boolean) =>
    performOCRSeiten(bilder, 'image/jpeg', true, modus, settings as never, true, bilder.length, isComplex);
const gesendet = () => JSON.parse((apiClient.fetch as jest.Mock).mock.calls[0][1].body);

describe('Seite in Hälften', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (apiClient.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({ text: 'Text', seiten: ['Text'] }) });
    });

    it('schickt direkt an Ollama beide Hälften in EINEM Aufruf', async () => {
        await expect(lies('PURE', { provider: 'ollama' })).resolves.toEqual(['Text']);
        expect(executeOllamaRequest).toHaveBeenCalledTimes(1);
        expect((executeOllamaRequest as jest.Mock).mock.calls[0][1].seitenBilder).toEqual(['S1-oben', 'S1-unten']);
    });

    it('meldet dem Server einen Eintrag je Seite', async () => {
        await lies('STANDARD', { provider: 'ollama' }, ['S1', 'S2']);
        expect(gesendet().buffers).toEqual([['S1-oben', 'S1-unten'], ['S2-oben', 'S2-unten']]);
        expect(gesendet().pageCount).toBe(2);
    });

    // Der Server liest mit `isComplex` ueber den OpenAI-kompatiblen Anbieter, auch wenn Mistral eingestellt ist.
    it.each([
        ['openai-compatible', false, true],
        ['mistral', true, true],
        ['mistral', undefined, true],
        ['mistral', false, false]
    ])('Server-Betrieb: %s mit isComplex %s wird geteilt: %s', async (provider, isComplex, geteilt) => {
        await lies('STANDARD', { provider }, ['S1'], isComplex);
        expect(gesendet().buffers).toEqual(geteilt ? [['S1-oben', 'S1-unten']] : ['S1']);
    });

    it('teilt die Seite auch auf dem direkten Weg zu OpenAI-kompatiblen Anbietern', async () => {
        await lies('PURE', { provider: 'openai-compatible', openaiKey: 'k', openaiUrl: 'http://localhost' });
        expect((executeOpenAIRequest as jest.Mock).mock.calls.map(c => c[1].seitenBilder)).toEqual([['S1-oben', 'S1-unten']]);
    });

    it('nimmt auf dem direkten Weg das eigene Lesemodell', async () => {
        await lies('PURE', { provider: 'ollama', ollamaModel: 'korrektur', ollamaLesemodell: 'leser' });
        expect((executeOllamaRequest as jest.Mock).mock.calls[0][2].ollamaModel).toBe('leser');
        await lies('PURE', { provider: 'openai-compatible', openaiKey: 'k', openaiUrl: 'http://localhost', openaiModel: 'korrektur', openaiLesemodell: 'leser' });
        expect((executeOpenAIRequest as jest.Mock).mock.calls[0][4].model).toBe('leser');
    });

    it.each([true, false])('schickt Mistral direkt die ganze Seite (isComplex %s)', async isComplex => {
        await lies('PURE', { provider: 'mistral', mistralKey: 'k' }, ['S1'], isComplex);
        expect(teileSeite).not.toHaveBeenCalled();
        expect((executeMistralRequest as jest.Mock).mock.calls.map(c => c[1].buffer)).toEqual(['S1']);
    });

    it('lässt ein PDF unangetastet', async () => {
        await performOCRSeiten(['PDF'], 'application/pdf', true, 'STANDARD', { provider: 'openai-compatible' } as never, true, 1);
        expect(teileSeite).not.toHaveBeenCalled();
        expect(gesendet().buffers).toEqual(['PDF']);
    });

    const direkt = { provider: 'openai-compatible', openaiKey: 'k', openaiUrl: 'http://localhost' };

    it.each([
        ['mit Status', new AIProviderError('KI', 400, 'At most 1 image(s) may be provided')],
        ['aus dem Desktop-Proxy', new Error('Desktop Proxy Fehler: Proxy HTTP 422: too many images')]
    ])('liest die ganze Seite, wenn der Anbieter zwei Bilder ablehnt (%s)', async (_, fehler) => {
        (executeOpenAIRequest as jest.Mock).mockRejectedValueOnce(fehler);
        await expect(lies('PURE', direkt)).resolves.toEqual(['Text']);
        expect((executeOpenAIRequest as jest.Mock).mock.calls.map(c => c[1].seitenBilder)).toEqual([['S1-oben', 'S1-unten'], ['S1']]);
    });

    it.each([401, 402, 429, 500])('wiederholt bei HTTP %i nicht', async status => {
        (executeOpenAIRequest as jest.Mock).mockRejectedValueOnce(new AIProviderError('KI', status));
        await expect(lies('PURE', direkt)).rejects.toThrow();
        expect(executeOpenAIRequest).toHaveBeenCalledTimes(1);
    });

    it('schickt dem Server die ganze Seite nach, wenn er es verlangt', async () => {
        (apiClient.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'abgelehnt', ganzeSeite: true }) });
        await expect(lies('STANDARD', { provider: 'openai-compatible' })).resolves.toEqual(['Text']);
        const mengen = (apiClient.fetch as jest.Mock).mock.calls.map(c => JSON.parse(c[1].body).buffers);
        expect(mengen).toEqual([[['S1-oben', 'S1-unten']], ['S1']]);
    });

    it('gibt auf, wenn auch die ganze Seite abgelehnt wird', async () => {
        (apiClient.fetch as jest.Mock).mockResolvedValue({ ok: false, json: async () => ({ error: 'abgelehnt', ganzeSeite: true }) });
        await expect(lies('STANDARD', { provider: 'openai-compatible' })).rejects.toThrow('abgelehnt');
        expect(apiClient.fetch).toHaveBeenCalledTimes(2);
    });

    it('liest beim zweiten Versuch die ganze Seite', async () => {
        await lies('STANDARD', { provider: 'ollama', visionFehlversuche: 1 });
        expect(gesendet().buffers).toEqual(['S1']);
    });
});
