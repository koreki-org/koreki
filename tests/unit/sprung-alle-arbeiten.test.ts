import { sollZuAlleArbeiten } from '../../src/lib/sprung-alle-arbeiten';

const stand = (anzahlArbeiten: number, hatMusterloesung: boolean) => ({ anzahlArbeiten, hatMusterloesung });

describe('Sprung von der Einrichtung zu Alle Arbeiten', () => {
    it('Musterloesung da, Arbeiten kommen dazu: springen', () => {
        expect(sollZuAlleArbeiten(stand(0, true), stand(12, true))).toBe(true);
        // Nachlegen, wenn schon Arbeiten da sind.
        expect(sollZuAlleArbeiten(stand(12, true), stand(15, true))).toBe(true);
    });

    it('Arbeiten zuerst, dann die erste Musterloesung: springen', () => {
        expect(sollZuAlleArbeiten(stand(12, false), stand(12, true))).toBe(true);
    });

    it('ohne Musterloesung: in der Einrichtung bleiben', () => {
        expect(sollZuAlleArbeiten(stand(0, false), stand(12, false))).toBe(false);
    });

    it('nur Musterloesung, keine Arbeiten: bleiben', () => {
        expect(sollZuAlleArbeiten(stand(0, false), stand(0, true))).toBe(false);
    });

    it('Musterloesung ersetzt oder nichts Neues: bleiben (Aufgabenstruktur pruefen)', () => {
        expect(sollZuAlleArbeiten(stand(12, true), stand(12, true))).toBe(false);
    });

    it('Arbeit geloescht oder Neue Korrektur: bleiben', () => {
        expect(sollZuAlleArbeiten(stand(12, true), stand(11, true))).toBe(false);
        expect(sollZuAlleArbeiten(stand(12, true), stand(0, false))).toBe(false);
    });
});
