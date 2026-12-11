import type { BatchFile } from '../../src/types';

jest.mock('../../src/lib/ai/extraction-logic', () => ({
    runExtractionStrategy: jest.fn(async () => ({ text: 'aus Datei', pageCount: 1, documentType: 'scanned' })),
    erkenneBilder: jest.fn(async () => ({ text: 'aus geschwärzten Seiten', pageCount: 1, documentType: 'scanned' })),
}));

import { erkenneArbeit, ScanFehltError } from '../../src/lib/ai/bilderkennung-arbeit';
import { runExtractionStrategy, erkenneBilder } from '../../src/lib/ai/extraction-logic';
import { RedactionMissingError } from '../../src/lib/privacy-utils';

const optionen = { appMode: undefined, settings: {} };
const datei = new File(['x'], 'arbeit.pdf', { type: 'application/pdf' });
const arbeit = (teil: Partial<BatchFile>): BatchFile => ({ name: 'Arbeit 1', status: 'pending', error: null, documentType: 'scanned', ...teil } as BatchFile);

describe('Bilderkennung einer Arbeit', () => {
    beforeEach(() => jest.clearAllMocks());

    it('gespeichert „mit geschwärzten Scans“: liest die geschwärzten Seiten, ohne Datei', async () => {
        const ergebnis = await erkenneArbeit(arbeit({ isRedacted: true, redactedDataUrls: ['data:image/jpeg;base64,AAA'] }), optionen);
        expect(ergebnis.text).toBe('aus geschwärzten Seiten');
        expect(erkenneBilder).toHaveBeenCalledWith(expect.objectContaining({ buffers: ['AAA'] }), optionen);
        expect(runExtractionStrategy).not.toHaveBeenCalled();
    });

    it('mit Datei und Schwärzung: die geschwärzten Seiten, nie das Original', async () => {
        await erkenneArbeit(arbeit({ files: [datei], isRedacted: true, redactedDataUrls: ['data:image/jpeg;base64,BBB'] }), optionen);
        expect(erkenneBilder).toHaveBeenCalled();
        expect(runExtractionStrategy).not.toHaveBeenCalled();
    });

    it('ohne Schwärzung: die Datei', async () => {
        const ergebnis = await erkenneArbeit(arbeit({ files: [datei] }), optionen);
        expect(ergebnis.text).toBe('aus Datei');
        expect(runExtractionStrategy).toHaveBeenCalledWith(datei, expect.objectContaining({ isScan: true, needsPreview: true }));
    });

    it('weder Datei noch geschwärzte Seiten: klare Meldung statt Absturz', async () => {
        await expect(erkenneArbeit(arbeit({}), optionen)).rejects.toThrow(ScanFehltError);
        await expect(erkenneArbeit(arbeit({}), optionen)).rejects.toThrow(/Dateien verknüpfen/);
    });

    it('als geschwärzt geführt, aber ohne Seiten: bricht ab, nimmt nie das Original', async () => {
        await expect(erkenneArbeit(arbeit({ files: [datei], isRedacted: true }), optionen)).rejects.toThrow(RedactionMissingError);
        expect(runExtractionStrategy).not.toHaveBeenCalled();
    });
});
