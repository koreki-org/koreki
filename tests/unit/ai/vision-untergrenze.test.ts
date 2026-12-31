/**
 * Waechter: Ein selbst eingetragenes Modell bekommt dieselben Werte wie die vorgeschlagenen.
 *
 * ANLASS (31.12.2026). Temperatur-Untergrenze, Wiederholungsbremse und Zuordnungstemperatur
 * hingen am Modellnamen. Wer ein eigenes Modell eintrug, las und ordnete mit anderen Werten
 * zu, ohne sie eingestellt zu haben. Eine neue Namensregel faellt hier durch.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { berechneSamplingParameter } from '../../../src/lib/ai/ollama-sampling';
import { fuerZweitenVersuch } from '../../../src/lib/ai/extraction-logic';
import { GRUNDWERTE } from '../../../src/lib/ai/ki-vorlagen';
import type { AIAction } from '../../../src/lib/ai/prompt-dispatch';
import type { AppSettings } from '../../../src/types';

const VORGESCHLAGEN = 'qwen3.8:27b-mtp-q4_K_M';
const ANDERE = ['qwen3.6:35b', 'qwen4:35b-a3b-q4_K_M', 'qwen4:latest', 'gemma4:12b', 'gemma4:31b', 'eigenes-lesemodell:latest'];
const AKTIONEN: AIAction[] = ['vision', 'clean-and-map', 'clean-and-analyze', 'correction', 'second-opinion', 'calc-trace-extraction', 'generate-graph'];

const sampling = (model: string, action: AIAction = 'vision', zweiterVersuch = false) => {
    const settings = { ...GRUNDWERTE } as AppSettings;
    const { art: _art, ...werte } = berechneSamplingParameter({
        action,
        model,
        settings: zweiterVersuch ? fuerZweitenVersuch(settings) : settings,
        promptCharCount: 100,
        imageCount: 1,
        hasResponseSchema: false
    });
    return werte;
};

describe('Jedes Modell auf Ollama bekommt dieselben Standardwerte', () => {
    it.each(AKTIONEN.flatMap(aktion => ANDERE.map(modell => [aktion, modell] as const)))('%s mit %s', (aktion, modell) => {
        expect(sampling(modell, aktion)).toEqual(sampling(VORGESCHLAGEN, aktion));
    });

    it('auch im zweiten Leseversuch', () => {
        for (const modell of ANDERE) {
            expect(sampling(modell, 'vision', true)).toEqual(sampling(VORGESCHLAGEN, 'vision', true));
        }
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

describe('Bilderkennung und Zuordnung auf Ollama', () => {
    it('lesen kalt und ohne Wiederholungsbremse', () => {
        expect(sampling(VORGESCHLAGEN)).toMatchObject({ temperature: 0, repeatPenalty: 1.0 });
    });

    it('achten auf einen selbst eingestellten Wert', () => {
        const r = berechneSamplingParameter({
            action: 'vision', model: 'eigenes-lesemodell:latest', settings: { visionTemperature: 0.2 } as AppSettings,
            promptCharCount: 100, imageCount: 1, hasResponseSchema: false
        });
        expect(r.temperature).toBe(0.2);
    });

    /** Bei 0 wirkt ein anderer Startwert nicht — deshalb steigt die Temperatur mit, die Bremse nie. */
    it('der zweite Versuch aendert Startwert und Temperatur, nicht die Bremse', () => {
        expect(sampling(VORGESCHLAGEN, 'vision', true)).toMatchObject({ temperature: 0.3, repeatPenalty: 1.0 });
        expect(fuerZweitenVersuch({}).visionFehlversuche).toBe(1);
    });

    /** 14.12.2026: Mit Bremse fehlten Antworten aus wiederkehrenden Ziffern. */
    it('die Zuordnung schreibt ebenfalls ohne Bremse ab, die Bewertung behaelt sie', () => {
        expect(sampling(VORGESCHLAGEN, 'clean-and-map').repeatPenalty).toBe(1.0);
        expect(sampling(VORGESCHLAGEN, 'correction').repeatPenalty).toBe(1.15);
    });
});
