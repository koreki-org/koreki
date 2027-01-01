import { findeModell, meldetFehlendesModell, modellFehlt } from '@/lib/ai/ollama-modell';
import { executeOllamaRequest } from '@/lib/ai/ollama-logic';
import { resolveAiHttpError } from '@/lib/ai/provider-error';
import type { AppSettings } from '@/types';

/**
 * Welches Modell korrigiert (Layer 1)
 * 🦙
 *
 * Bis zum 01.01.2027 pruefte diese Datei das Gegenteil: dass Koreki notfalls ein
 * anderes Modell derselben Marke nimmt. Gedacht war es als Hilfe, tatsaechlich
 * bewertete still ein anderes Modell als das gewaehlte.
 */
describe('findeModell', () => {
    const installiert = ['qwen4:35b-a3b-q4_K_M', 'qwen3.8:latest', 'gemma4:12b', 'llama3:8b', 'mistral:latest'];

    it('nimmt das gewaehlte Modell, unabhaengig von Gross- und Kleinschreibung', () => {
        expect(findeModell('llama3:8b', installiert)).toBe('llama3:8b');
        expect(findeModell('LLAMA3:8B', installiert)).toBe('llama3:8b');
    });

    it('versteht einen Namen ohne Tag wie Ollama als :latest', () => {
        expect(findeModell('mistral', installiert)).toBe('mistral:latest');
        expect(findeModell('llama3', installiert)).toBeUndefined();
    });

    it.each(['qwen3.8:27b-mtp-q4_K_M', 'qwen3.6:35b', 'gemma4:31b', 'mistral:0.1'])('ersetzt %s durch kein anderes', (modell) => {
        expect(findeModell(modell, installiert)).toBeUndefined();
    });
});

describe('Korrektur mit einem fehlenden Modell', () => {
    const settings = { provider: 'ollama', ollamaUrl: 'http://ki:11434', ollamaModel: 'qwen3.8:27b-mtp-q4_K_M' } as AppSettings;
    const altesFetch = global.fetch;
    afterEach(() => { global.fetch = altesFetch; });
    const antworte = (modelle: string[], chat: unknown = {}) => {
        const aufrufe: string[] = [];
        global.fetch = jest.fn(async (url: string) => {
            aufrufe.push(url.replace('http://ki:11434', ''));
            return url.endsWith('/api/tags') ? { ok: true, json: async () => ({ models: modelle.map(name => ({ name })) }) } : chat;
        }) as unknown as typeof fetch;
        return aufrufe;
    };
    const korrigiere = () => executeOllamaRequest('correction', { studentText: 'x', modelSolution: 'y' }, settings);

    it('haelt an, bevor etwas bewertet wird', async () => {
        const aufrufe = antworte(['qwen4:35b-a3b-q4_K_M']);
        await expect(korrigiere()).rejects.toThrow(/qwen3\.8:27b-mtp-q4_K_M“ ist bei Ollama nicht geladen/);
        expect(aufrufe).toEqual(['/api/tags']);
    });

    it('sagt dasselbe, wenn Ollama noch gar kein Modell hat', async () => {
        antworte([], { ok: false, status: 404, text: async () => '{"error":"model \'qwen3.8:27b-mtp-q4_K_M\' not found"}' });
        await expect(korrigiere()).rejects.toThrow(/nicht geladen/);
    });

    it('kommt ueber den Koreki-Server unveraendert bei der Lehrkraft an', () => {
        const fehler = modellFehlt('a:1');
        expect(resolveAiHttpError(fehler, '')).toEqual({ status: 503, message: fehler.message });
        expect(meldetFehlendesModell('connection refused')).toBe(false);
    });
});
