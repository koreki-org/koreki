import { laufAnkuendigung } from '../../src/lib/lauf-ankuendigung';
import type { BatchFile } from '../../src/types';

const arbeit = (p: Partial<BatchFile> = {}): BatchFile => ({ name: 'A', status: 'pending', result: null, error: null, documentType: 'scanned', ...p });
const mal = (n: number, p?: Partial<BatchFile>) => Array.from({ length: n }, () => arbeit(p));

describe('Ankuendigung vor „Korrigieren“', () => {
    it('sagt, dass gelesen und korrigiert wird', () => {
        expect(laufAnkuendigung(mal(12))?.lauf).toBe('12 Arbeiten werden gelesen und korrigiert.');
        expect(laufAnkuendigung(mal(1))?.lauf).toBe('Eine Arbeit wird gelesen und korrigiert.');
    });

    it('nennt schon gelesene Arbeiten eigens', () => {
        expect(laufAnkuendigung([...mal(3), ...mal(2, { ocrDone: true })])?.lauf)
            .toBe('3 Arbeiten werden gelesen und korrigiert, 2 sind schon gelesen und werden nur korrigiert.');
    });

    it('schweigt, wenn nur korrigiert wird — und zaehlt fertige und abgewaehlte nicht mit', () => {
        expect(laufAnkuendigung(mal(3, { ocrDone: true }))).toBeNull();
        expect(laufAnkuendigung([...mal(2), arbeit({ status: 'done' }), arbeit({ selected: false })])?.lauf).toMatch(/^2 Arbeiten/);
    });

    it('warnt vor Arbeiten, in denen Text fehlt', () => {
        const fehlt = { ocrDone: true, unvollstaendigeSeiten: [0] };
        expect(laufAnkuendigung([...mal(3), ...mal(2, fehlt)])?.wartend).toMatch(/^Bei 2 davon fehlt/);
        expect(laufAnkuendigung([...mal(3), ...mal(1, fehlt)])?.wartend).toMatch(/^Bei einer davon fehlt/);
        expect(laufAnkuendigung(mal(1, fehlt))?.wartend).toMatch(/^Dort fehlt/);
    });
});
