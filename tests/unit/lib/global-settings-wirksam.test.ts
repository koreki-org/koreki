/**
 * @jest-environment node
 */
import { GlobalSettingsService } from '@/lib/services/global-settings-service';
import { readJsonObject } from '@/lib/services/json-vault';
import { resolveOpenAiConnection } from '@/lib/ai/provider-connection';

jest.mock('@/lib/services/json-vault', () => ({
    readJsonObject: jest.fn(),
    withFileMutex: jest.fn(),
    writeJsonAtomic: jest.fn()
}));
// Kein Ordner auf der Platte anlegen.
jest.mock('fs', () => ({ ...jest.requireActual('fs'), existsSync: () => true, mkdirSync: jest.fn() }));

/**
 * Angezeigt wird, was beim Senden gilt (03.12.2026).
 *
 * Anlass: Im Einstellungsfenster stand „kein Modell“, obwohl korrigiert wurde.
 * Modell und Adresse standen leer in der Datei; erst beim Senden setzte der
 * Server `.env` oder den Vorgabewert ein.
 */
describe('GlobalSettingsService — leere Felder zeigen den wirksamen Wert', () => {
    const gespeichert = readJsonObject as jest.Mock;
    const umgebung = { ...process.env };

    afterEach(() => { process.env = { ...umgebung }; });

    it('fuellt ein leer gespeichertes Modell mit dem Wert aus der .env', () => {
        process.env.OPENAI_API_MODEL = 'modell-aus-env';
        gespeichert.mockReturnValue({ provider: 'openai-compatible', openaiModel: '', openaiUrl: '' });

        const s = GlobalSettingsService.getSettingsSync();

        expect(s.openaiModel).toBe('modell-aus-env');
    });

    it('fuellt ohne .env mit dem eingebauten Vorgabewert — genau dem, der gesendet wird', () => {
        delete process.env.OPENAI_API_MODEL;
        delete process.env.OPENAI_MODEL;
        gespeichert.mockReturnValue({ provider: 'openai-compatible', openaiModel: '' });

        expect(GlobalSettingsService.getSettingsSync().openaiModel).toBe(resolveOpenAiConnection({}).model);
    });

    it('laesst gespeicherte Werte stehen', () => {
        process.env.OPENAI_API_MODEL = 'modell-aus-env';
        gespeichert.mockReturnValue({ provider: 'openai-compatible', openaiModel: 'mein-modell' });

        expect(GlobalSettingsService.getSettingsSync().openaiModel).toBe('mein-modell');
    });

    /**
     * Fehlt das Feld ganz, nimmt der Browser seinen eigenen gespeicherten Wert.
     * Den darf ein Vorgabewert des Servers nicht ueberschreiben.
     */
    it('fuellt ein FEHLENDES Feld nicht', () => {
        process.env.OPENAI_API_MODEL = 'modell-aus-env';
        gespeichert.mockReturnValue({ provider: 'openai-compatible' });

        expect(GlobalSettingsService.getSettingsSync()).not.toHaveProperty('openaiModel');
    });

    it('fuellt Ollama nur, wenn die .env etwas hergibt', () => {
        process.env.OLLAMA_MODEL = 'qwen3.6:35b';
        gespeichert.mockReturnValue({ provider: 'ollama', ollamaModel: '' });
        expect(GlobalSettingsService.getSettingsSync().ollamaModel).toBe('qwen3.6:35b');

        delete process.env.OLLAMA_MODEL;
        gespeichert.mockReturnValue({ provider: 'ollama', ollamaModel: '' });
        expect(GlobalSettingsService.getSettingsSync().ollamaModel).toBe('');
    });
});
