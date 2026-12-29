/**
 * Geteilte Seiten auf dem Weg zu Ollama (29.12.2026): Nur Ollama bekommt Hälften,
 * eine Seite bleibt eine Seite, und der zweite Leseversuch sieht sie wieder ganz.
 */
jest.mock('../../../src/lib/bild-zuschnitt', () => ({
    teileSeiteFuerOllama: jest.fn(async (b: { base64: string }) => ['oben', 'unten'].map(teil => ({ base64: `${b.base64}-${teil}`, mimeType: 'image/jpeg' })))
}));
jest.mock('../../../src/lib/ai/ollama-logic', () => ({ executeOllamaRequest: jest.fn(async () => ({ text: 'Text' })) }));
jest.mock('../../../src/lib/ai/openai-provider', () => ({ executeOpenAIRequest: jest.fn(async () => ({ text: 'Text' })) }));
jest.mock('../../../src/lib/ai/promise-pool', () => ({
    promisePool: async (liste: unknown[], _: number, f: (x: unknown, i: number) => unknown) => Promise.all(liste.map((x, i) => f(x, i)))
}));
jest.mock('../../../src/lib/api-client', () => ({ apiClient: { fetch: jest.fn() } }));

import { performOCRSeiten } from '../../../src/lib/ai/ocr-orchestrator';
import { executeOllamaRequest } from '../../../src/lib/ai/ollama-logic';
import { executeOpenAIRequest } from '../../../src/lib/ai/openai-provider';
import { apiClient } from '../../../src/lib/api-client';
import { teileSeiteFuerOllama } from '../../../src/lib/bild-zuschnitt';

const lies = (modus: 'PURE' | 'STANDARD', settings: Record<string, unknown>, bilder = ['S1']) =>
    performOCRSeiten(bilder, 'image/jpeg', true, modus, settings as never, true, bilder.length);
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

    it.each(['mistral', 'openai-compatible'])('lässt die Seite für %s ganz', async provider => {
        await lies('STANDARD', { provider });
        expect(gesendet().buffers).toEqual(['S1']);
        expect(teileSeiteFuerOllama).not.toHaveBeenCalled();
    });

    it('lässt die Seite auch auf dem direkten Weg zu anderen Anbietern ganz', async () => {
        await lies('PURE', { provider: 'openai-compatible', openaiKey: 'k', openaiUrl: 'http://localhost' });
        expect((executeOpenAIRequest as jest.Mock).mock.calls[0][1].buffer).toBe('S1');
    });

    it('liest beim zweiten Versuch die ganze Seite', async () => {
        await lies('STANDARD', { provider: 'ollama', visionFehlversuche: 1 });
        expect(gesendet().buffers).toEqual(['S1']);
    });
});
