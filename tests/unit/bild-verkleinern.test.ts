import { MAX_BILDKANTE_LOKAL, MAX_BILDKANTE_NEUVERSUCH, zielGroesse, verkleinereFuerLokaleBilderkennung, verkleinereFuerNeuversuch } from '../../src/lib/bild-verkleinern';

/**
 * Bilder fuer lokales Ollama auf Seitengroesse (20.10.2026). Hintergrund und
 * Messwerte im Kopf von `src/lib/bild-verkleinern.ts`.
 */
describe('Bildgroesse fuer die lokale Bilderkennung', () => {
    it('ist so lang wie eine gerenderte A4-Seite — keine zweite Zahl', () => {
        expect(MAX_BILDKANTE_LOKAL).toBe(3368);
    });

    it('der Neuversuch nimmt die Seitenlaenge von frueher (Faktor 2)', () => {
        expect(MAX_BILDKANTE_NEUVERSUCH).toBe(1684);
    });

    it('verkleinert ein grosses Foto auf die Seitenlaenge, Seitenverhaeltnis bleibt', () => {
        expect(zielGroesse(3000, 4000)).toEqual({ breite: 2526, hoehe: 3368 });
        expect(zielGroesse(2304, 3264, MAX_BILDKANTE_NEUVERSUCH)).toEqual({ breite: 1189, hoehe: 1684 });
    });

    it('verkleinert auch ein Querformat an der langen Kante', () => {
        expect(zielGroesse(3264, 2304, MAX_BILDKANTE_NEUVERSUCH)).toEqual({ breite: 1684, hoehe: 1189 });
    });

    it('laesst ein Bild in Seitengroesse unveraendert', () => {
        expect(zielGroesse(2381, 3368)).toBeNull();
        expect(zielGroesse(1190, 1684, MAX_BILDKANTE_NEUVERSUCH)).toBeNull();
        expect(zielGroesse(800, 600)).toBeNull();
    });

    it('gibt das Bild ohne Canvas (Server, Tests) unveraendert zurueck', async () => {
        const bild = { base64: 'QUJD', mimeType: 'image/png' };
        await expect(verkleinereFuerLokaleBilderkennung(bild)).resolves.toBe(bild);
        await expect(verkleinereFuerNeuversuch(bild)).resolves.toBe(bild);
    });
});
