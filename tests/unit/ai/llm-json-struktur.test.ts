import { LlmJsonParseError, parseLlmJson } from '@/lib/ai/llm-json';

/**
 * Drei Strukturfehler, an denen am 22.12.2026 ganze Korrekturen scheiterten.
 * Die Texte sind erfunden, nur die Fehlerform ist nachgebildet.
 */
interface Antwort { tasks: { name: string; criteriaScores?: unknown[]; pointsObtained: number; feedback?: string }[] }

const aufgabe = (name: string, punkte: number) => `    {
      "name": "${name}",
      "criteriaScores": [
        { "id": "a", "score": 1 },
        { "id": "b", "score": 0 }
      ],
      "pointsObtained": ${punkte},
      "feedback": "Der Begriff „Beispiel" passt."
    }`;
const antwort = (...aufgaben: string[]) => `{\n  "tasks": [\n${aufgaben.join(',\n')}\n  ]\n}`;
const punkte = (json: string) => parseLlmJson<Antwort>(json).tasks.map(t => [t.name, t.pointsObtained]);

describe('Strukturfehler in KI-Antworten', () => {
    it('ergaenzt das fehlende Anfuehrungszeichen vor einem Schluessel', () => {
        const kaputt = antwort(aufgabe('1a', 2), aufgabe('1b', 3).replace('"name"', 'name"'), aufgabe('1c', 1));
        expect(punkte(kaputt)).toEqual([['1a', 2], ['1b', 3], ['1c', 1]]);
    });

    it('schliesst eine Liste richtig, die mit } endet', () => {
        const kaputt = antwort(aufgabe('1a', 2).replace('],', '},'), aufgabe('1b', 3));
        expect(punkte(kaputt)).toEqual([['1a', 2], ['1b', 3]]);
        expect(parseLlmJson<Antwort>(kaputt).tasks[0].criteriaScores).toHaveLength(2);
    });

    it('repariert beide Fehler in derselben Antwort', () => {
        const kaputt = antwort(
            aufgabe('1a', 2).replace('"name"', 'name"'), aufgabe('1b', 3).replace('],', '},'), aufgabe('1c', 1)
        );
        expect(punkte(kaputt)).toEqual([['1a', 2], ['1b', 3], ['1c', 1]]);
    });

    it('entfernt ein leeres Objekt im Objekt und erfindet dabei keine Aufgabe', () => {
        const kaputt = antwort(aufgabe('1a', 2), aufgabe('1b', 3), '    {\n      {\n      }\n    }');
        expect(punkte(kaputt)).toEqual([['1a', 2], ['1b', 3]]);
    });

    it('laesst dieselben Zeichen im Feedback unberuehrt', () => {
        const text = 'Code: if (a) { b[0] }, { { } } ist leer';
        const kaputt = antwort(
            aufgabe('1a', 2).replace(/"feedback": .*/, `"feedback": "${text}"`),
            aufgabe('1b', 3).replace('],', '},')
        );
        expect(parseLlmJson<Antwort>(kaputt).tasks[0].feedback).toBe(text);
    });

    it('meldet weiter einen Fehler, wenn sich die Struktur nicht eindeutig deuten laesst', () => {
        const kaputt = antwort(aufgabe('1a', 2).replace('],', '}},'), aufgabe('1b', 3));
        expect(() => parseLlmJson(kaputt)).toThrow(LlmJsonParseError);
    });
});
