import { eigenesLesemodell, einstellungenZumLesen, wechseltModell } from '../../../src/lib/ai/lesemodell';

describe('Lesemodell', () => {
    it('leer oder gleich heisst: dasselbe Modell liest und korrigiert', () => {
        const ohne = { provider: 'ollama' as const, ollamaModel: 'qwen' };
        expect(eigenesLesemodell(ohne)).toBeUndefined();
        expect(einstellungenZumLesen(ohne)).toBe(ohne);
        expect(eigenesLesemodell({ ...ohne, ollamaLesemodell: '  ' })).toBeUndefined();
        expect(wechseltModell({ ...ohne, ollamaLesemodell: 'qwen' })).toBe(false);
    });

    it('setzt beim Lesen nur das Modell um, alle anderen Werte bleiben', () => {
        const s = { provider: 'ollama' as const, ollamaModel: 'qwen', ollamaLesemodell: 'leser', visionTemperature: 0, ollamaUrl: 'http://x' };
        expect(einstellungenZumLesen(s)).toEqual({ ...s, ollamaModel: 'leser' });
        expect(wechseltModell(s)).toBe(true);
    });

    it('jeder Anbieter hat sein eigenes Feld — die Kennung des einen geht nie an den anderen', () => {
        const s = { provider: 'openai-compatible' as const, openaiModel: 'gross', ollamaLesemodell: 'leser' };
        expect(einstellungenZumLesen(s)).toBe(s);
        expect(einstellungenZumLesen({ ...s, openaiLesemodell: 'klein' }).openaiModel).toBe('klein');
        // Im Netz kostet der Wechsel nichts: jede Arbeit darf gleich ganz durchlaufen.
        expect(wechseltModell({ ...s, openaiLesemodell: 'klein' })).toBe(false);
    });
});
