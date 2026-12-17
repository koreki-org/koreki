/**
 * Neuversuch einer festgefahrenen Seite mit kleinerem Bild (17.12.2026).
 *
 * Seit dem Renderfaktor 4 liest Koreki die erste Fassung gross. Faehrt sich eine
 * Seite fest, geht der Neuversuch mit der alten Seitengroesse hinaus: Gross fuhr
 * sich dieselbe Seite in 7 von 20 Neuversuchen wieder fest, klein in keinem.
 * Hintergrund im Kopf von `src/lib/bild-verkleinern.ts`.
 */
jest.mock('../../../src/lib/ai/ocr-orchestrator', () => ({ performOCRSeiten: jest.fn() }));
jest.mock('../../../src/lib/ai-logic', () => ({ performOCRRequest: jest.fn() }));
jest.mock('../../../src/lib/bild-verkleinern', () => ({
    verkleinereFuerLokaleBilderkennung: jest.fn(async (b: unknown) => b),
    verkleinereFuerNeuversuch: jest.fn(async () => ({ base64: 'KLEIN', mimeType: 'image/jpeg' }))
}));

import { erkenneBilder } from '../../../src/lib/ai/extraction-logic';
import { performOCRSeiten } from '../../../src/lib/ai/ocr-orchestrator';
import { performOCRRequest } from '../../../src/lib/ai-logic';
import { verkleinereFuerNeuversuch } from '../../../src/lib/bild-verkleinern';

const FESTGEFAHREN = `Antwort a)\n${'[GESTRICHEN]\n'.repeat(40)}`;
const optionen = { appMode: 'school' as never, settings: { provider: 'openai', visionTemperature: 0 } as never };

describe('Neuversuch einer festgefahrenen Seite', () => {
    beforeEach(() => jest.clearAllMocks());

    it('liest die festgefahrene Seite mit dem verkleinerten Bild neu', async () => {
        (performOCRSeiten as jest.Mock).mockResolvedValue(['Seite 1 sauber', FESTGEFAHREN]);
        (performOCRRequest as jest.Mock).mockResolvedValue('Seite 2 sauber');

        const ergebnis = await erkenneBilder({ buffers: ['GROSS1', 'GROSS2'], mimeType: 'image/jpeg', isScanned: true }, optionen);

        expect(verkleinereFuerNeuversuch).toHaveBeenCalledTimes(1);
        expect(verkleinereFuerNeuversuch).toHaveBeenCalledWith({ base64: 'GROSS2', mimeType: 'image/jpeg' });
        const [bilder, , , , settings] = (performOCRRequest as jest.Mock).mock.calls[0];
        expect(bilder).toEqual(['KLEIN']);
        expect(settings.visionTemperature).toBeGreaterThanOrEqual(0.3);
        expect(ergebnis.seitenTexte).toEqual(['Seite 1 sauber', 'Seite 2 sauber']);
        expect(ergebnis.unvollstaendigeSeiten).toBeUndefined();
    });

    it('verkleinert nichts, wenn keine Seite festgefahren ist', async () => {
        (performOCRSeiten as jest.Mock).mockResolvedValue(['sauber']);

        await erkenneBilder({ buffers: ['GROSS'], mimeType: 'image/jpeg', isScanned: true }, optionen);

        expect(verkleinereFuerNeuversuch).not.toHaveBeenCalled();
        expect(performOCRRequest).not.toHaveBeenCalled();
    });

    it('meldet die Seite, wenn auch der Neuversuch festfaehrt', async () => {
        (performOCRSeiten as jest.Mock).mockResolvedValue([FESTGEFAHREN]);
        (performOCRRequest as jest.Mock).mockResolvedValue(FESTGEFAHREN);

        const ergebnis = await erkenneBilder({ buffers: ['GROSS'], mimeType: 'image/jpeg', isScanned: true }, optionen);

        expect(ergebnis.unvollstaendigeSeiten).toEqual([0]);
    });
});
