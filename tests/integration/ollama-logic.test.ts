import { executeOllamaRequest } from '../../src/lib/ai/ollama-logic';
import { istFestgefahren } from '../../src/lib/ocr-schleife';
import { invoke } from '@tauri-apps/api/core';
import { isDesktopTarget } from '../../src/lib/env-context';
import { buildVisionPrompt } from '../../src/lib/ai/prompt-builder';
import { TOKEN_PRO_BILD, ZEICHEN_PRO_TOKEN } from '../../src/lib/ai/ollama-sampling';

// Mock Tauri invoke
jest.mock('@tauri-apps/api/core', () => ({
    invoke: jest.fn()
}));

// Mock env context
jest.mock('../../src/lib/env-context', () => ({
    isDesktopTarget: jest.fn()
}));

const mockInvoke = invoke as jest.Mock;
const mockIsDesktopTarget = isDesktopTarget as jest.Mock;

describe('Ollama Provider - Layer 2 Integration Tests', () => {
    const mockSettings = {
        ollamaUrl: 'http://localhost:11434',
        ollamaModel: 'mistral:7b-instruct-q4_K_M'
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockIsDesktopTarget.mockReturnValue(true);
    });

    /** 30.10.2026: Der Desktop-Weg trug die Bremse nicht — die Messung haette dort nicht gegolten. */
    it('schickt die Wiederholungsbremse auf dem Desktop nur beim Lesen mit', async () => {
        mockInvoke.mockResolvedValue('{"status": "success"}');
        const qwen = { ...mockSettings, ollamaModel: 'qwen3.8:27b-mtp-q4_K_M' };

        await executeOllamaRequest('vision', { promptText: 'Test', images: ['aGFsbG8='] } as any, qwen as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            repeatPenalty: 1.0
        }));

        await executeOllamaRequest('correction', { promptText: 'Test' } as any, qwen as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            repeatPenalty: undefined
        }));
    });

    /** 29.12.2026: Eine Seite in zwei Haelften (`lib/bild-zuschnitt`) — eine Seite, ein Aufruf, ein Platzbedarf. */
    it('schickt beide Haelften samt Hinweis in einem Aufruf und plant Platz fuer EINE Seite', async () => {
        mockInvoke.mockResolvedValue('Text');
        const settings = { ...mockSettings, visionMaxTokens: 4000 };

        await executeOllamaRequest('vision', { buffer: 'ganz' }, settings as any);
        const ganz = mockInvoke.mock.calls.at(-1)![1];
        await executeOllamaRequest('vision', { seitenBilder: ['oben', 'unten'] }, settings as any);
        const geteilt = mockInvoke.mock.calls.at(-1)![1];

        expect(ganz.images).toEqual(['ganz']);
        expect(geteilt.images).toEqual(['oben', 'unten']);
        expect(ganz.prompt).not.toContain('zwei Bilder');
        expect(geteilt.prompt).toContain('zwei Bilder');
        expect(geteilt.numCtx).toBe(ganz.numCtx);
    });

    /** 12.12.2026: Auch auf dem Desktop soll eine festgefahrene Seite ein zweites Mal gelesen werden. */
    it('meldet einen Schleifen-Abbruch beim Lesen als festgefahrene Seite, sonst als Fehler', async () => {
        const abbruch = 'Ollama HTTP Error 500: {"error":"prediction aborted, token repeat limit reached"}';
        mockInvoke.mockRejectedValueOnce(abbruch);
        const { text } = await executeOllamaRequest('vision', { buffer: 'base64_data' } as any, mockSettings as any);
        expect(istFestgefahren(text)).toBe(true);

        mockInvoke.mockRejectedValueOnce(abbruch);
        await expect(executeOllamaRequest('correction', { promptText: 'Test' } as any, mockSettings as any))
            .rejects.toThrow(/token repeat limit/);
    });

    /**
     * 11.12.2026: Der Desktop-Weg sendete GAR KEINEN Startwert — der Rust-Befehl kannte
     * das Feld nicht, und der Waechter `sampling-seed-parity` prueft nur den Web-Weg.
     * Koreki Desktop mit Ollama wuerfelte damit bei jedem Aufruf neu, obwohl die
     * Betriebsanleitung einen festen Startwert zusichert.
     */
    it('schickt den Startwert auch auf dem Desktop mit', async () => {
        mockInvoke.mockResolvedValue('{"status": "success"}');

        await executeOllamaRequest('correction', { promptText: 'Test' } as any, mockSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({ seed: 42 }));

        await executeOllamaRequest('correction', { promptText: 'Test', fehlversuche: 2 } as any, mockSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({ seed: 44 }));

        // Zweiter Leseversuch einer festgefahrenen Seite (13.12.2026).
        await executeOllamaRequest('vision', { buffer: 'base64_data', fehlversuche: 1 } as any, mockSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({ seed: 43 }));

        await executeOllamaRequest('second-opinion', { promptText: 'Test' } as any, mockSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({ seed: undefined }));
    });

    it('should correctly map the Mistral Instruct model and enable JSON mode', async () => {
        mockInvoke.mockResolvedValueOnce('{"status": "success"}');

        const payload = { promptText: 'Test Prompt', action: 'correction' };
        await executeOllamaRequest('correction', payload as any, mockSettings as any);

        // Verify that invoke was called with correct payload (flat structure matching Rust bridge)
        expect(mockInvoke).toHaveBeenCalledWith('execute_ollama_command', expect.objectContaining({
            url: mockSettings.ollamaUrl,
            model: 'mistral:7b-instruct-q4_K_M',
            format: 'json',
            prompt: expect.any(String)
        }));
    });

    /**
     * Seit 09.09.2026 loest `requireOllamaConnection` Adresse und Modell auf —
     * inklusive Env-Rueckfall auf dem Server. Die Meldung ist deshalb nicht mehr
     * an "in den Einstellungen" gebunden, und der Fehler ist ein AIConfigError
     * (→ 503) statt eines nackten Errors (→ 500, ununterscheidbar vom Absturz).
     *
     * Die Env wird hier bewusst geleert: Sonst haenge das Ergebnis davon ab, ob
     * auf der Maschine des Entwicklers zufaellig OLLAMA_BASE_URL gesetzt ist.
     */
    describe('fehlende Konfiguration', () => {
        const ENV_KEYS = ['OLLAMA_BASE_URL', 'OLLAMA_URL', 'OLLAMA_MODEL'] as const;
        const gesichert: Record<string, string | undefined> = {};

        beforeEach(() => {
            ENV_KEYS.forEach(key => {
                gesichert[key] = process.env[key];
                delete process.env[key];
            });
        });

        afterEach(() => {
            ENV_KEYS.forEach(key => {
                if (gesichert[key] === undefined) delete process.env[key];
                else process.env[key] = gesichert[key];
            });
        });

        it('should throw an error if no model is provided', async () => {
            const emptySettings = { ollamaUrl: 'http://localhost:11434' };
            const payload = { promptText: 'Fallback Test', action: 'correction' };
            await expect(executeOllamaRequest('correction', payload as any, emptySettings as any))
                .rejects.toThrow(/Kein Ollama-Modell konfiguriert/);
        });

        it('should throw an error if no url is provided', async () => {
            const emptySettings = { ollamaModel: 'gemma4:latest' };
            const payload = { promptText: 'Fallback Test', action: 'correction' };
            await expect(executeOllamaRequest('correction', payload as any, emptySettings as any))
                .rejects.toThrow(/Keine Ollama-URL konfiguriert/);
        });
    });

    it('should respect custom maxTokens for standard actions', async () => {
        mockInvoke.mockResolvedValueOnce('{"status": "success"}');

        const customSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'gemma4:latest', maxTokens: 5000 };
        const payload = { promptText: 'Test', action: 'correction' };
        await executeOllamaRequest('correction', payload as any, customSettings as any);

        expect(mockInvoke).toHaveBeenCalledWith('execute_ollama_command', expect.objectContaining({
            numPredict: 5000
        }));
    });

    it('should respect default and custom visionMaxTokens for vision action', async () => {
        mockInvoke.mockResolvedValue('{"status": "success"}');

        const payload = { buffer: 'base64_data', action: 'vision' };
        
        // 1. Default visionMaxTokens — seit 07.09.2026 32768 statt 16000, damit die
        // Vorgabe in allen Familien dieselbe Zahl ist (Profil, Zod-Schema, Regler).
        //
        // Bei Ollama kommt sie nicht ungekuerzt an, und das ist richtig so: Das
        // Kontextfenster traegt das Seitenbild und den Vision-Prompt mit; was uebrig
        // bleibt, ist die Obergrenze der Antwort.
        //
        // Die Laenge wird aus der Quelle GERECHNET, nicht hingeschrieben. Eine feste
        // Zahl war genau einen Build lang gruen: Auf Windows liegen die Prompt-Dateien
        // mit CRLF auf der Platte, im CI mit LF — 2665 gegen 2637 Zeichen und damit
        // 23816 gegen 23826. `.gitattributes` erzwingt LF nur fuer Shell- und
        // Docker-Dateien, fuer `.md` gilt `core.autocrlf`.
        const vision = buildVisionPrompt();
        const promptTokens = Math.ceil((vision.system.length + vision.user.length) / ZEICHEN_PRO_TOKEN);
        const erwartet = 32768 - TOKEN_PRO_BILD - promptTokens;

        const defaultSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'gemma4:latest', ollamaNumCtx: 32768 };
        await executeOllamaRequest('vision', payload as any, defaultSettings as any);
        expect(erwartet).toBeLessThan(32768); // die Vorgabe wird tatsaechlich gekuerzt
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            numPredict: erwartet
        }));

        // 2. Custom visionMaxTokens
        const customSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'gemma4:latest', visionMaxTokens: 8000 };
        await executeOllamaRequest('vision', payload as any, customSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            numPredict: 8000
        }));
    });

    it('should clamp temperature to 0.1 if 0 is passed to prevent local GPU loops for non-Gemma models', async () => {
        mockInvoke.mockResolvedValueOnce('{"status": "success"}');

        const zeroSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'mistral:latest', temperature: 0.0 };
        const payload = { promptText: 'Test', action: 'correction' };
        await executeOllamaRequest('correction', payload as any, zeroSettings as any);

        expect(mockInvoke).toHaveBeenCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.1
        }));
    });

    /**
     * Bis zum 24.08.2026 hob Gemma/MoE jede Temperatur unter 0.5 an — als Schutz vor
     * Wiederholungsschleifen. Der Schutz traf aber auch die strukturierte Korrektur,
     * wo eine Schleife nicht entstehen kann: Das JSON zwingt die Antwort zum Ende.
     * Jetzt gilt eine Untergrenze fuer alle Modelle, und ein eingestellter Wert
     * darueber bleibt stehen.
     */
    it('laesst Gemma/MoE bei der Korrektur den eingestellten Wert behalten', async () => {
        mockInvoke.mockResolvedValueOnce('{"status": "success"}');

        const lowSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'gemma4:26b-a4b-it-qat', temperature: 0.2 };
        const payload = { promptText: 'Test', action: 'correction' };
        await executeOllamaRequest('correction', payload as any, lowSettings as any);

        expect(mockInvoke).toHaveBeenCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.2
        }));
    });

    it('should use default temperatures (Gemma -> 0.5, Qwen -> 0.3, Others -> 0.2, 31b -> 0.2) when no settings temperature is defined', async () => {
        mockInvoke.mockResolvedValue('{"tasks": [{"name": "Aufgabe 1", "maxPoints": 10}]}');

        const baseSettings = { ollamaUrl: 'http://localhost:11434' };
        const payload = { promptText: 'Test' };

        // Gemma -> 0.5
        await executeOllamaRequest('clean-and-analyze', payload as any, { ...baseSettings, ollamaModel: 'gemma4:latest' } as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.5
        }));

        // 31b (dense) -> 0.2
        await executeOllamaRequest('clean-and-analyze', payload as any, { ...baseSettings, ollamaModel: 'my-custom-31b-model' } as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.2
        }));

        // gemma4:31b (dense) -> 0.2 (even though it contains 'gemma')
        await executeOllamaRequest('clean-and-analyze', payload as any, { ...baseSettings, ollamaModel: 'gemma4:31b' } as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.2
        }));

        // Qwen -> 0.3
        await executeOllamaRequest('clean-and-analyze', payload as any, { ...baseSettings, ollamaModel: 'qwen2.5:7b' } as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.3
        }));

        // Others -> 0.2 for clean-and-analyze
        await executeOllamaRequest('clean-and-analyze', payload as any, { ...baseSettings, ollamaModel: 'mistral:latest' } as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.2
        }));
    });

    it('should dynamically scale context size (numCtx) based on prompt size and vision images', async () => {
        mockInvoke.mockResolvedValueOnce('{"status": "success"}');

        // 1. Text only (small) => 8192
        const smallSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'gemma4:latest', ollamaNumCtx: 0 };
        const payload = { promptText: 'Short prompt', action: 'correction' };
        await executeOllamaRequest('correction', payload as any, smallSettings as any);

        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            numCtx: 8192
        }));

        // 2. Vision (large, 1 image * 8000 + buffer) => 16384
        const visionPayload = { buffer: 'img_data_base64', action: 'vision' };
        await executeOllamaRequest('vision', visionPayload as any, smallSettings as any);

        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            numCtx: 16384
        }));

        // 3. Explicit manual context size => respects manual setting
        const manualSettings = { ollamaUrl: 'http://localhost:11434', ollamaModel: 'gemma4:latest', ollamaNumCtx: 4096 };
        await executeOllamaRequest('correction', payload as any, manualSettings as any);

        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            numCtx: 4096
        }));
    });

    it('should ignore settings temperature and topP for clean-and-map and clean-and-analyze and use fixed defaults', async () => {
        mockInvoke.mockResolvedValue('{"tasks": [{"name": "Aufgabe 1", "maxPoints": 10}]}');

        const customSettings = { 
            ollamaUrl: 'http://localhost:11434', 
            ollamaModel: 'gemma4:latest', 
            temperature: 0.8,
            topP: 0.2
        };
        const payload = { promptText: 'Test' };

        // 1. clean-and-map
        await executeOllamaRequest('clean-and-map', payload as any, customSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.5, // Gemma default instead of settings.temperature (0.8)
            topP: 0.9        // System default topP instead of settings.topP (0.2)
        }));

        // 2. clean-and-analyze
        await executeOllamaRequest('clean-and-analyze', payload as any, customSettings as any);
        expect(mockInvoke).toHaveBeenLastCalledWith('execute_ollama_command', expect.objectContaining({
            temperature: 0.5, // Gemma default instead of settings.temperature (0.8)
            topP: 0.9        // System default topP instead of settings.topP (0.2)
        }));
    });

    it('should throw an explicit structure validation error if clean-and-analyze response is missing task names', async () => {
        mockInvoke.mockResolvedValueOnce(JSON.stringify({
            tasks: [
                { name: 'Aufgabe 1', maxPoints: 5 },
                { maxPoints: 10 } // missing name!
            ]
        }));

        const payload = { modelSolution: 'some text' };
        await expect(executeOllamaRequest('clean-and-analyze', payload as any, mockSettings as any))
            .rejects.toThrow('Ungültige KI-Struktur: Aufgabe an Index 1 besitzt keinen gültigen Namen (Punkte: 10)');
    });
});
