import type { AppSettings } from '@/types';
import {
    GRUNDWERTE,
    JE_MODELL,
    geprueftesModell,
    modellAnzeige,
    anbieterAnzeige,
    verbindungAnzeige,
    kiStatusAnzeige,
    standardWerte,
    standardVorlage,
    kiStatus,
    nachModellwechsel
} from '@/lib/ai/ki-vorlagen';

/**
 * Die Vorlage „Standard“ je Modell (03.12.2026).
 * 🧭
 *
 * Geprueft wird, was die Lehrkraft spaeter sieht und worauf sie sich verlaesst:
 * welche Werte die Vorlage traegt, wann „geprüft“ dasteht und was ein
 * Modellwechsel mit „Intelligenz“ macht.
 */
const qwen38 = { provider: 'ollama', ollamaModel: 'qwen3.8:27b-mtp-q4_K_M' } as AppSettings;
const qwen36 = { provider: 'ollama', ollamaModel: 'qwen3.6:35b' } as AppSettings;
const mistral = { provider: 'mistral', model: 'mistral-medium-latest' } as AppSettings;

describe('geprueftesModell', () => {
    it('erkennt die gemessenen Modelle nur ueber lokales Ollama', () => {
        expect(geprueftesModell(qwen38)).toBe('qwen3.8:27b-mtp-q4_k_m');
        expect(geprueftesModell(qwen36)).toBe('qwen3.6');
        // Dasselbe Modell ueber einen anderen Weg ist eine andere Konfiguration.
        expect(geprueftesModell({ provider: 'openai-compatible', openaiModel: 'qwen3.8:27b-mtp-q4_K_M' } as AppSettings)).toBeNull();
        expect(geprueftesModell(mistral)).toBeNull();
    });
});

describe('standardWerte', () => {
    it('setzt je gemessenem Modell Grundwerte plus seine eigene Abweichung', () => {
        expect(standardWerte(qwen38)).toEqual({ ...GRUNDWERTE, ...JE_MODELL['qwen3.8:27b-mtp-q4_k_m'].abweichung });
        expect(standardWerte(qwen36)).toEqual({ ...GRUNDWERTE, ...JE_MODELL['qwen3.6'].abweichung });
    });

    it('nimmt fuer ungepruefte Modelle die Grundwerte', () => {
        expect(standardWerte(mistral)).toEqual(GRUNDWERTE);
    });

    it('behaelt Kennung und Namen der Vorlage — die Betriebsanleitung nennt sie so', () => {
        const vorlage = standardVorlage(qwen38);
        expect(vorlage.id).toBe('system-standard');
        expect(vorlage.name).toBe('Standard');
        expect(vorlage.isSystem).toBe(true);
    });
});

describe('modellAnzeige', () => {
    it('nennt gemessene Modelle beim Namen, andere bei ihrer Kennung', () => {
        expect(modellAnzeige(qwen38)).toBe('Qwen 3.8');
        expect(modellAnzeige(mistral)).toBe('mistral-medium-latest');
        expect(modellAnzeige({ provider: 'ollama' } as AppSettings)).toBe('kein Modell');
    });
});

describe('kiStatus', () => {
    it('nennt die gemessene Konfiguration „geprueft“', () => {
        expect(kiStatus(standardWerte(qwen38), qwen38)).toBe('geprueft');
    });

    it('erkennt abweichende Werte bei einem geprueften Modell', () => {
        expect(kiStatus({ ...standardWerte(qwen38), temperature: 0.7 }, qwen38)).toBe('eigene-werte');
        expect(kiStatus({ ...standardWerte(qwen38), enableThinking: false }, qwen38)).toBe('eigene-werte');
    });

    /** Gemessen wurde an getipptem Text — die Bilderkennung war nicht Teil der Messung. */
    it('laesst Werte der Bilderkennung aussen vor', () => {
        expect(kiStatus({ ...standardWerte(qwen38), visionTemperature: 0.6 }, qwen38)).toBe('geprueft');
    });

    it('nennt jedes ungepruefte Modell „experimentell“, auch mit Standard-Werten', () => {
        expect(kiStatus(standardWerte(mistral), mistral)).toBe('experimentell');
    });
});

describe('nachModellwechsel', () => {
    it('tut nichts, solange das Modell dasselbe bleibt', () => {
        expect(nachModellwechsel(qwen38, { ...qwen38, temperature: 0.7 })).toBeNull();
    });

    it('aktiviert nach dem Wechsel die Standard-Vorlage des neuen Modells', () => {
        const alt = { ...qwen38, activeAiProfileId: 'local-ai-1', temperature: 0.7, ollamaUrl: 'http://ki:11434' } as AppSettings;
        const neu = { ...alt, ollamaModel: 'qwen3.6:35b' };

        const wechsel = nachModellwechsel(alt, neu)!;

        expect(wechsel.settings.activeAiProfileId).toBeUndefined();
        expect(wechsel.settings.temperature).toBe(standardWerte(qwen36).temperature);
        // Alles andere an der Verbindung bleibt, wie es eingestellt wurde.
        expect(wechsel.settings.ollamaUrl).toBe('http://ki:11434');
        expect(wechsel.warStandard).toBe(false);
    });

    it('meldet, wenn vorher schon Standard aktiv war — dann folgen die Werte still', () => {
        expect(nachModellwechsel(qwen38, qwen36)!.warStandard).toBe(true);
    });

    it('zaehlt auch den Wechsel des Anbieters als Modellwechsel', () => {
        expect(nachModellwechsel(qwen38, { ...qwen38, provider: 'openai-compatible' } as AppSettings)).not.toBeNull();
    });
});

describe('verbindungAnzeige', () => {
    it('nennt neben dem Modell den Anbieter, ueber den korrigiert wird', () => {
        expect(verbindungAnzeige(qwen38)).toBe('Qwen 3.8 lokal über Ollama');
        expect(verbindungAnzeige({ provider: 'openai-compatible', openaiUrl: 'https://api.deutschlandgpt.de/v2', openaiModel: 'gpt-6.2-sol' } as AppSettings))
            .toBe('GPT-6.2 Sol über DeutschlandGPT');
        expect(verbindungAnzeige({ provider: 'openai-compatible', openaiUrl: 'https://llm.aihosting.mittwald.de/v1/', openaiModel: 'Qwen3.8-27B-NVFP4' } as AppSettings))
            .toBe('Qwen3.8-27B-NVFP4 über Mittwald');
        expect(verbindungAnzeige(mistral)).toBe('mistral-medium-latest über Mistral AI');
    });

    it('nimmt bei leerer Adresse die Server-Vorgabe Mittwald — wie die Bestaetigung vor dem Senden', () => {
        expect(anbieterAnzeige({ provider: 'openai-compatible', openaiUrl: '' })).toBe('über Mittwald');
        expect(anbieterAnzeige({ provider: 'openai-compatible' })).toBe('über Mittwald');
    });

    it('erfindet keinen Namen fuer eine eigene Adresse oder eine Einstellung ohne Anbieter', () => {
        const eigene = { provider: 'openai-compatible', openaiUrl: 'https://ki.meine-schule.example/v1', openaiModel: 'qwen3.8' } as AppSettings;
        expect(anbieterAnzeige(eigene)).toBeUndefined();
        expect(verbindungAnzeige(eigene)).toBe('qwen3.8');
        expect(anbieterAnzeige({})).toBeUndefined();
    });
});

describe('kiStatusAnzeige', () => {
    it('nennt fuer den Tooltip der Seitenleiste dieselbe Verbindung wie das Fenster', () => {
        expect(kiStatusAnzeige(qwen38).verbindung).toBe('Qwen 3.8 lokal über Ollama');
    });

    it('nennt keine Verbindung, solange kein Modell gewaehlt ist', () => {
        expect(kiStatusAnzeige({ provider: 'ollama' } as AppSettings).verbindung).toBeUndefined();
    });
});
