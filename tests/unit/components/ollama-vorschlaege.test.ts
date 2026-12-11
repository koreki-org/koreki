import { OLLAMA_VORSCHLAEGE, EMPFOHLENES_OLLAMA_MODELL } from '@/components/settings/ollama-vorschlaege';
import { istGepruefteKonfiguration } from '@/lib/ai/gepruefte-konfiguration';

/**
 * Die Empfehlung im Einstellungsmenue ist zugleich die Voreinstellung fuer
 * Nutzer, die noch kein Modell gewaehlt haben (seit 21.10.2026: Qwen 3.8).
 * Sie darf deshalb nur ein geprueftes Modell sein — sonst landet, wer nichts
 * waehlt, unbemerkt auf einer ungemessenen Konfiguration.
 */
describe('Ollama-Vorschlaege', () => {
    it('setzt den ersten Vorschlag als Voreinstellung', () => {
        expect(EMPFOHLENES_OLLAMA_MODELL).toBe(OLLAMA_VORSCHLAEGE[0].id);
    });

    it('empfiehlt genau einen Vorschlag, und zwar den ersten', () => {
        const empfohlen = OLLAMA_VORSCHLAEGE.filter(v => v.desc.startsWith('Empfohlen'));
        expect(empfohlen.map(v => v.id)).toEqual([EMPFOHLENES_OLLAMA_MODELL]);
    });

    /** Qwen 4 steht unter der Empfehlung, nicht davor (11.12.2026): schneller, aber grosszuegiger. */
    it('fuehrt Qwen 4 direkt unter der Empfehlung', () => {
        expect(OLLAMA_VORSCHLAEGE[1].id).toBe('qwen4:35b-a3b-q4_K_M');
        expect(istGepruefteKonfiguration('ollama', OLLAMA_VORSCHLAEGE[1].id)).toBe(true);
    });

    it('empfiehlt nur eine gepruefte Konfiguration', () => {
        expect(istGepruefteKonfiguration('ollama', EMPFOHLENES_OLLAMA_MODELL)).toBe(true);
    });
});
