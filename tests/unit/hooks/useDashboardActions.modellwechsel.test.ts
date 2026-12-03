import { renderHook, act } from '@testing-library/react';
import type { AppSettings } from '@/types';
import { useDashboardActions } from '@/hooks/useDashboardActions';
import { merkeKiProfilWahl } from '@/lib/ki-profil-wahl';
import { meldeHinweis } from '@/lib/notify';

jest.mock('@/lib/ki-profil-wahl', () => ({ merkeKiProfilWahl: jest.fn() }));
jest.mock('@/lib/notify', () => ({ meldeHinweis: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ apiClient: { post: jest.fn() } }));

/**
 * Modellwechsel in den Einstellungen → „Intelligenz“ steht auf Standard (03.12.2026).
 *
 * Wichtig ist nicht nur die Sitzung: Ohne die dauerhafte Ablage kaeme beim
 * naechsten Start das alte eigene Profil zurueck (`useAiGovernance` liest sie).
 */
describe('useDashboardActions — Modellwechsel', () => {
    const qwen38 = { provider: 'ollama', ollamaModel: 'qwen3.8:27b-mtp-q4_K_M' } as AppSettings;

    const bauen = (settings: AppSettings) => {
        const setSettings = jest.fn();
        const setUserData = jest.fn();
        const { result } = renderHook(() => useDashboardActions(null, setUserData, settings, setSettings, jest.fn()));
        return { saveSettings: result.current.saveSettings, setSettings, setUserData };
    };

    beforeEach(() => jest.clearAllMocks());

    it('speichert wie bisher, solange das Modell bleibt', () => {
        const { saveSettings, setSettings } = bauen(qwen38);
        const neu = { ...qwen38, temperature: 0.7 };

        act(() => saveSettings(neu));

        expect(setSettings).toHaveBeenCalledWith(neu);
        expect(merkeKiProfilWahl).not.toHaveBeenCalled();
    });

    it('stellt nach einem Wechsel dauerhaft auf Standard und sagt es', () => {
        const { saveSettings, setSettings, setUserData } = bauen({ ...qwen38, activeAiProfileId: 'local-ai-1' });

        act(() => saveSettings({ ...qwen38, activeAiProfileId: 'local-ai-1', ollamaModel: 'qwen3.6:35b' }));

        expect(setSettings).toHaveBeenCalledWith(expect.objectContaining({ activeAiProfileId: undefined, ollamaModel: 'qwen3.6:35b' }));
        expect(merkeKiProfilWahl).toHaveBeenCalledWith(null);
        expect(setUserData).toHaveBeenCalled();
        expect(meldeHinweis).toHaveBeenCalledWith(expect.stringContaining('Qwen 3.6'));
    });

    it('wechselt still, wenn vorher schon Standard aktiv war', () => {
        const { saveSettings } = bauen(qwen38);

        act(() => saveSettings({ ...qwen38, ollamaModel: 'qwen3.6:35b' }));

        expect(merkeKiProfilWahl).toHaveBeenCalledWith(null);
        expect(meldeHinweis).not.toHaveBeenCalled();
    });
});
