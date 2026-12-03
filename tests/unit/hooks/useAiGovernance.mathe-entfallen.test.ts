import { renderHook, waitFor } from '@testing-library/react';
import type { AppSettings } from '@/types';
import { useAiGovernance } from '@/hooks/useAiGovernance';
import { merkeKiProfilWahl } from '@/lib/ki-profil-wahl';
import { meldeHinweis } from '@/lib/notify';
import { standardWerte } from '@/lib/ai/ki-vorlagen';

jest.mock('@/lib/ki-profil-wahl', () => ({ merkeKiProfilWahl: jest.fn() }));
jest.mock('@/lib/notify', () => ({ meldeHinweis: jest.fn() }));
jest.mock('@/lib/env-context', () => ({ isDesktopTarget: () => true }));
jest.mock('@/hooks/store/useDashboardStore', () => ({ useDashboardStore: () => ({ isHydrated: true }) }));

/**
 * „Logik & Mathe“ entfiel am 03.12.2026 (nie gemessen).
 *
 * Wer sie aktiv hatte, landet auf Standard — einmal mit Hinweis, und die alte
 * Wahl wird vergessen, damit sie nicht bei jedem Start wiederkommt.
 */
describe('useAiGovernance — entfallene Vorlage „Logik & Mathe“', () => {
    const qwen38 = { provider: 'ollama', ollamaModel: 'qwen3.8:27b-mtp-q4_K_M', activeAiProfileId: 'system-math' } as AppSettings;

    beforeEach(() => jest.clearAllMocks());

    it('stellt auf Standard, vergisst die Wahl und sagt es einmal', async () => {
        const setSettings = jest.fn();

        const { rerender } = renderHook(() => useAiGovernance({ id: 'lehrkraft' }, false, qwen38, setSettings));
        await waitFor(() => expect(setSettings).toHaveBeenCalled());
        rerender();

        expect(merkeKiProfilWahl).toHaveBeenCalledWith(null);
        expect(meldeHinweis).toHaveBeenCalledTimes(1);

        const aktualisiere = setSettings.mock.calls[0][0] as (prev: AppSettings) => AppSettings;
        const danach = aktualisiere(qwen38);
        expect(danach.activeAiProfileId).toBeUndefined();
        expect(danach.temperature).toBe(standardWerte(qwen38).temperature);
    });
});
