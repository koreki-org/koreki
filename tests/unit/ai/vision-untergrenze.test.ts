/**
 * Waechter: Eine Untergrenze fuer die Bilderkennung — Qwen frei, andere lokal 0.4.
 *
 * ANLASS (30.10.2026). Temperatur 0.4 und `repeat_penalty` 1.2 kosteten Qwen messbar
 * Lesequalitaet; Gemma blieb ohne Untergrenze aber haengen. Berechnung, Hook und
 * Regler im Modal lesen deshalb dieselbe Funktion — die Lehrkraft soll keine Zahl
 * sehen, mit der nicht gerechnet wird.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { berechneSamplingParameter } from '../../../src/lib/ai/ollama-sampling';
import { VISION_TEMPERATURE_MINIMUM, visionTemperaturUntergrenze } from '../../../src/lib/ai/temperature-guidance';
import { fuerZweitenVersuch } from '../../../src/lib/ai/extraction-logic';
import type { AppSettings } from '../../../src/types';

const sampling = (model: string, action: 'vision' | 'correction' | 'clean-and-map' = 'vision', zweiterVersuch = false) => berechneSamplingParameter({
    action,
    model,
    settings: (zweiterVersuch ? fuerZweitenVersuch : (s: AppSettings) => s)({ visionTemperature: 0, temperature: 0.1 } as AppSettings),
    promptCharCount: 100,
    imageCount: 1,
    hasResponseSchema: false
});

describe('visionTemperaturUntergrenze', () => {
    it('ist fuer Qwen auf Ollama und OpenAI-kompatibel 0', () => {
        expect(visionTemperaturUntergrenze('ollama', 'qwen3.8:27b-mtp-q4_K_M')).toBe(0);
        expect(visionTemperaturUntergrenze('openai-compatible', 'Qwen3.8-27B-NVFP4')).toBe(0);
    });

    it('bleibt fuer andere lokale Modelle', () => {
        expect(visionTemperaturUntergrenze('ollama', 'gemma4:12b')).toBe(VISION_TEMPERATURE_MINIMUM);
    });

    /** 13.12.2026: gemessen mit der am Wort klebenden Marke `Wort(?)` — 1 Haenger auf 260 Seiten. */
    it('entfaellt fuer Qwen 4 nur in der gemessenen Fassung', () => {
        expect(visionTemperaturUntergrenze('ollama', 'qwen4:35b-a3b-q4_K_M')).toBe(0);
        expect(sampling('qwen4:35b-a3b-q4_K_M')).toMatchObject({ temperature: 0, repeatPenalty: 1.0 });
    });

    /** 04.12.2026: Qwen 4 lief ohne Untergrenze in eine Schleife — die Regel gilt nur fuer gemessene Fassungen. */
    it('gilt nicht fuer ungemessene Qwen-Fassungen', () => {
        expect(visionTemperaturUntergrenze('ollama', 'qwen4:latest')).toBe(VISION_TEMPERATURE_MINIMUM);
        expect(visionTemperaturUntergrenze('openai-compatible', 'Qwen4-35B-A3B')).toBe(VISION_TEMPERATURE_MINIMUM);
    });

    it('gilt nicht fuer Mistral', () => {
        expect(visionTemperaturUntergrenze('mistral', 'mistral-medium-2604')).toBe(0);
    });
});

describe('Marke fuer unsichere Woerter in der Leseanweisung', () => {
    /** 13.12.2026: Das frei stehende „ (?)" wiederholte Qwen 4 ohne Ende. Ohne diese Schreibweise gilt die Messung nicht. */
    it('klebt am Wort und wird nicht „lieber zu viel" verlangt', () => {
        const anweisung = readFileSync(join(__dirname, '../../../src/prompts/core/default/vision/system.md'), 'utf8');
        expect(anweisung).toContain('Festpult(?) ausfüllen(?)');
        expect(anweisung).toContain('höchstens EIN "(?)"');
        expect(anweisung).not.toMatch(/lieber einmal zu viel/);
    });
});

describe('Bilderkennung auf Ollama', () => {
    it('Qwen liest kalt und ohne Wiederholungsbremse', () => {
        const s = sampling('qwen3.8:27b-mtp-q4_K_M');
        expect(s.temperature).toBe(0);
        expect(s.repeatPenalty).toBe(1.0);
    });

    /**
     * 29.12.2026: Die Bremse hing am Modellnamen — `qwen4:latest` las mit 1.2, dasselbe Modell
     * unter seinem vollen Namen mit 1.0. Beim Lesen ist sie jetzt fuer jedes Modell aus.
     */
    it.each(['gemma4:12b', 'qwen4:latest', 'eigenes-lesemodell:latest'])('%s behaelt die Untergrenze, liest aber ohne Bremse', modell => {
        expect(sampling(modell)).toMatchObject({ temperature: VISION_TEMPERATURE_MINIMUM, repeatPenalty: 1.0 });
    });

    /** Bei 0 wirkt ein anderer Startwert nicht — deshalb steigt die Temperatur mit, die Bremse nie. */
    it('der zweite Versuch aendert Startwert und Temperatur, nicht die Bremse', () => {
        for (const modell of ['qwen3.8:27b-mtp-q4_K_M', 'qwen4:35b-a3b-q4_K_M']) {
            expect(sampling(modell, 'vision', true)).toMatchObject({ temperature: 0.3, repeatPenalty: 1.0 });
        }
        expect(sampling('gemma4:12b', 'vision', true)).toMatchObject({ temperature: VISION_TEMPERATURE_MINIMUM, repeatPenalty: 1.0 });
        expect(fuerZweitenVersuch({}).visionFehlversuche).toBe(1);
    });

    /** 14.12.2026: Mit Bremse fehlten Antworten aus wiederkehrenden Ziffern. */
    it('die Zuordnung schreibt ebenfalls ohne Bremse ab, wo das gemessen ist', () => {
        expect(sampling('qwen4:35b-a3b-q4_K_M', 'clean-and-map').repeatPenalty).toBe(1.0);
        expect(sampling('gemma4:12b', 'clean-and-map').repeatPenalty).toBe(1.15);
    });

    it('die Bewertung bleibt unberuehrt', () => {
        expect(sampling('qwen3.8:27b-mtp-q4_K_M', 'correction').repeatPenalty).toBe(1.15);
    });
});
