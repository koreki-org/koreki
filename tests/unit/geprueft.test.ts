import type { BatchFile } from '../../src/types';
import { pruefStand, naechsteUngepruefte, exportRueckfrage, pruefBestaetigung } from '../../src/lib/geprueft';

const arbeit = (status: BatchFile['status'], geprueft?: boolean): BatchFile =>
    ({ name: 'x', status, result: status === 'done' ? { tasks: [] } : null, geprueft } as unknown as BatchFile);

describe('Geprüft je Arbeit', () => {
    it('zaehlt nur korrigierte Arbeiten', () => {
        expect(pruefStand([arbeit('done', true), arbeit('done'), arbeit('pending', true), arbeit('error')]))
            .toEqual({ geprueft: 1, korrigiert: 2 });
    });

    it('springt zur naechsten offenen Arbeit, am Ende wieder vorn', () => {
        const liste = [arbeit('done'), arbeit('done', true), arbeit('pending'), arbeit('done', true), arbeit('done')];
        expect(naechsteUngepruefte(liste, 1)).toBe(4);
        expect(naechsteUngepruefte(liste, 4)).toBe(0);
    });

    it('keine offene Arbeit mehr: null (auch nicht die eigene)', () => {
        expect(naechsteUngepruefte([arbeit('done', true), arbeit('done')], 1)).toBeNull();
        expect(naechsteUngepruefte([arbeit('done', true)], 0)).toBeNull();
    });

    it('Export: alle geprueft -> keine Rueckfrage', () => {
        expect(exportRueckfrage([arbeit('done', true), arbeit('done', true), arbeit('pending')])).toBeNull();
    });

    it('Export: teilweise -> konkret, gar nicht -> Sammelfrage', () => {
        expect(exportRueckfrage([arbeit('done', true), arbeit('done'), arbeit('done')]))
            .toMatch(/^2 von 3 Arbeiten sind noch nicht als geprüft markiert/);
        expect(exportRueckfrage([arbeit('done', true), arbeit('done')]))
            .toMatch(/^1 von 2 Arbeiten ist noch nicht/);
        expect(exportRueckfrage([arbeit('done'), arbeit('done')]))
            .toMatch(/^Du exportierst die Bewertungen von 2 Arbeiten/);
    });

    it('Bestätigung ohne Export-Satz: für „In Moodle eintragen“', () => {
        expect(pruefBestaetigung([arbeit('done', true)])).toBeNull();
        expect(pruefBestaetigung([arbeit('done')])).toMatch(/^Bitte bestätige, dass du sie geprüft hast/);
        expect(pruefBestaetigung([arbeit('done', true), arbeit('done')])).toMatch(/^1 von 2 Arbeiten ist noch nicht/);
    });
});
