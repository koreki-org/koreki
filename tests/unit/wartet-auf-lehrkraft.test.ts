import { wartetAufLehrkraft } from '../../src/lib/wartet-auf-lehrkraft';
import { HINWEIS_NICHT_ZUGEORDNET } from '../../src/lib/nicht-zugeordnet';
import type { BatchFile } from '../../src/types';

const arbeit = (p: Partial<BatchFile> = {}): BatchFile => ({ name: 'A', status: 'pending', result: null, error: null, ocrDone: true, ...p });

describe('Welche gelesene Arbeit auf die Lehrkraft wartet', () => {
    it('eine unvollstaendig gelesene Seite', () => {
        expect(wartetAufLehrkraft(arbeit({ unvollstaendigeSeiten: [2] }))).toBe(true);
    });

    it('Text, der zu keiner Aufgabe passt — bis das Feld gefuellt ist', () => {
        const mit = (content: string) => arbeit({ tasks: [{ name: 'Aufgabe 1', content, zuordnungsHinweis: HINWEIS_NICHT_ZUGEORDNET }] });
        expect(wartetAufLehrkraft(mit(''))).toBe(true);
        expect(wartetAufLehrkraft(mit('nachgetragen'))).toBe(false);
    });

    it('nicht wegen unsicherer Woerter, und nie fertige oder ungelesene Arbeiten', () => {
        expect(wartetAufLehrkraft(arbeit({ tasks: [{ name: 'Aufgabe 1', content: 'Relais(?)' }] }))).toBe(false);
        expect(wartetAufLehrkraft(arbeit({ status: 'done', unvollstaendigeSeiten: [1] }))).toBe(false);
        expect(wartetAufLehrkraft(arbeit({ ocrDone: false, unvollstaendigeSeiten: [1] }))).toBe(false);
        expect(wartetAufLehrkraft(undefined)).toBe(false);
    });
});
