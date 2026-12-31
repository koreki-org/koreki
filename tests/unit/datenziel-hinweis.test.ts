import { datenzielBestaetigung } from '@/lib/datenziel-hinweis';

/**
 * Die Bestätigung vor dem Senden nennt den Empfänger so genau, wie die
 * Einstellung ihn kennt — und nie einen, der nicht stimmt.
 */
describe('datenzielBestaetigung', () => {
    it('nennt bei Ollama, dass die Daten im eigenen Netz bleiben', () => {
        expect(datenzielBestaetigung({ provider: 'ollama' })).toMatch(/lokale KI-Instanz \(Ollama\)/);
    });

    it('nennt Mistral mit Sitz', () => {
        expect(datenzielBestaetigung({ provider: 'mistral' })).toMatch(/Mistral AI \(Paris, Frankreich\)/);
    });

    it('nennt Mittwald, wenn die Adresse auf Mittwald zeigt', () => {
        const text = datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://llm.aihosting.mittwald.de/v1' });
        expect(text).toMatch(/Mittwald CM Service GmbH & Co\. KG/);
    });

    it('nennt DeutschlandGPT mit Sitz und Rechenzentrum', () => {
        const text = datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://api.deutschlandgpt.de/v2', openaiModel: 'qwen3.8-27b' });
        expect(text).toMatch(/DeutschlandGPT GmbH \(Germering, Deutschland\)/);
        expect(text).toMatch(/Open Telekom Cloud der T-Systems in Deutschland/);
    });

    it('nennt bei GPT-6.2 Sol über DeutschlandGPT OpenAI und die Muttergesellschaft in den USA', () => {
        const text = datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://api.deutschlandgpt.de/v2', openaiModel: 'gpt-6.2-sol' });
        expect(text).toMatch(/DeutschlandGPT GmbH/);
        expect(text).toMatch(/OpenAI Ireland Ltd\./);
        expect(text).toMatch(/USA/);
        expect(text).not.toMatch(/Open Telekom Cloud/);
    });

    it('nennt bei einem unbekannten Modell über DeutschlandGPT kein Rechenzentrum', () => {
        const text = datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://api.deutschlandgpt.de/v2', openaiModel: 'anderes-modell' });
        expect(text).toMatch(/DeutschlandGPT GmbH/);
        expect(text).not.toMatch(/Open Telekom Cloud|OpenAI Ireland/);
    });

    it('nennt beide Rechenzentren, wenn ein anderes Modell die Handschrift liest', () => {
        const dgpt = { provider: 'openai-compatible' as const, openaiUrl: 'https://api.deutschlandgpt.de/v2' };
        const zwei = datenzielBestaetigung({ ...dgpt, openaiModel: 'qwen3.8-27b', openaiLesemodell: 'gpt-6.2-sol' });
        expect(zwei).toMatch(/Korrektur: .*Open Telekom Cloud/);
        expect(zwei).toMatch(/Bilderkennung: .*OpenAI Ireland/);
        // Laufen beide am selben Ort, genuegt der eine Satz.
        expect(datenzielBestaetigung({ ...dgpt, openaiModel: 'deepseek-v4.1-flash', openaiLesemodell: 'qwen3.8-27b' })).not.toMatch(/Bilderkennung:/);
    });

    it('nennt Mittwald bei leerer Adresse, weil der Server dann Mittwald nimmt', () => {
        expect(datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: '' })).toMatch(/Mittwald/);
        expect(datenzielBestaetigung({ provider: 'openai-compatible' })).toMatch(/Mittwald/);
    });

    it('nennt bei fremder Adresse keinen Empfänger, der nicht stimmt', () => {
        const fremd = datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://llm.example.org/v1' });
        expect(fremd).not.toMatch(/Mittwald/);
        expect(fremd).toMatch(/innerhalb der Europäischen Union/);
    });

    it('lässt sich nicht von einem Mittwald-Namen im Pfad oder in fremder Domain täuschen', () => {
        expect(datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://mittwald.de.example.org/v1' })).not.toMatch(/Mittwald/);
        expect(datenzielBestaetigung({ provider: 'openai-compatible', openaiUrl: 'https://example.org/mittwald.de' })).not.toMatch(/Mittwald/);
    });

    it('beginnt immer mit derselben Bestätigung', () => {
        for (const provider of ['ollama', 'mistral', 'openai-compatible', undefined] as const) {
            expect(datenzielBestaetigung({ provider })).toMatch(/^Ich bestätige, dass ich die oben hochgeladenen Dokumente anonymisiert habe\./);
        }
    });
});
