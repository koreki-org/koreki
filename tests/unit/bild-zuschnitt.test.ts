import { behalteneStreifen, schieflage, schnittzeile, teileSeiteFuerOllama, tinteJeZeile, type GrauBild } from '../../src/lib/bild-zuschnitt';

/**
 * Seiten für Ollama teilen (29.12.2026). Hintergrund im Kopf von
 * `src/lib/bild-zuschnitt.ts`. Das Wichtigste hier: Es verschwindet nie Schrift.
 */
const BREITE = 600, HOEHE = 848;

function seite(papier: (x: number, y: number) => number = () => 255): GrauBild {
    const werte = new Uint8Array(BREITE * HOEHE);
    for (let y = 0; y < HOEHE; y++) for (let x = 0; x < BREITE; x++) werte[y * BREITE + x] = papier(x, y);
    return { breite: BREITE, hoehe: HOEHE, werte };
}

/** Eine „Schriftzeile": kurze senkrechte Striche, 8 Zeilen hoch, um `grad` gekippt. */
function schreibe(bild: GrauBild, y: number, { farbe = 60, von = 80, bis = 500, grad = 0 } = {}): GrauBild {
    for (let x = von; x < bis; x += 7) {
        const versatz = Math.round((x - BREITE / 2) * Math.tan((grad * Math.PI) / 180));
        for (let d = 0; d < 8; d++) {
            const zeile = y + versatz + d;
            if (zeile >= 0 && zeile < HOEHE) bild.werte.fill(farbe, zeile * BREITE + x, zeile * BREITE + x + 2);
        }
    }
    return bild;
}

/** Obere Hälfte beschrieben: Zeilen bei 100, 140, … 380. */
const obenVoll = (bild: GrauBild): GrauBild => {
    for (let y = 100; y <= 380; y += 40) schreibe(bild, y);
    return bild;
};

const karo = (x: number, y: number) => (x % 14 === 0 || y % 14 === 0 ? 190 : 255);
const streifenVon = (bild: GrauBild) => behalteneStreifen(tinteJeZeile(bild));
const bleibt = (bild: GrauBild, y: number) => streifenVon(bild).some(s => s.von <= y && s.bis >= y + 8);

describe('Leere Flächen herausnehmen', () => {
    it('nimmt die leere untere Hälfte heraus und behält die Fußzeile', () => {
        const bild = schreibe(obenVoll(seite()), 800, { von: 80, bis: 130 });
        const streifen = streifenVon(bild);
        expect(streifen).toHaveLength(2);
        expect(bleibt(bild, 100) && bleibt(bild, 380) && bleibt(bild, 800)).toBe(true);
        expect(streifen.reduce((h, s) => h + s.bis - s.von, 0)).toBeLessThan(HOEHE * 0.6);
    });

    it('erkennt leere Flächen auch auf Karopapier', () => {
        const bild = obenVoll(seite(karo));
        expect(streifenVon(bild).reduce((h, s) => h + s.bis - s.von, 0)).toBeLessThan(HOEHE * 0.6);
        expect(bleibt(bild, 100) && bleibt(bild, 380)).toBe(true);
    });

    it.each([
        ['schwacher Bleistift', 200, seite()],
        ['schwacher Bleistift auf Karopapier', 140, seite(karo)],
    ])('behält ein einzelnes kurzes Wort: %s', (_, farbe, papier) => {
        const bild = schreibe(obenVoll(papier), 640, { farbe, von: 90, bis: 120 });
        expect(streifenVon(bild).length).toBeGreaterThan(1); // Ringsum wurde wirklich geschnitten.
        expect(bleibt(bild, 640)).toBe(true);
    });

    it.each([
        ['ganz links', { von: 0, bis: 8 }, 640],
        ['ganz rechts', { von: 592, bis: 598 }, 640],
        ['in der untersten Zeile', { von: 90, bis: 130 }, HOEHE - 8],
    ])('behält Schrift bis an die Blattkante: %s', (_, lage, y) => {
        expect(bleibt(schreibe(obenVoll(seite()), y, lage), y)).toBe(true);
    });

    it('behält Schrift in der obersten Zeile', () => {
        const bild = seite();
        for (const y of [0, 300, 340, 380, 420, 460, 500]) schreibe(bild, y);
        expect(bleibt(bild, 0)).toBe(true);
    });

    it('behält einen Rahmen, der die ganze Breite füllt', () => {
        const bild = obenVoll(seite());
        for (const y of [600, 601]) bild.werte.fill(40, y * BREITE, (y + 1) * BREITE);
        expect(streifenVon(bild).some(s => s.von <= 600 && s.bis >= 602)).toBe(true);
    });

    it('lässt kleine Lücken zwischen Absätzen stehen', () => {
        const bild = seite();
        for (let y = 20; y < HOEHE - 10; y += 60) schreibe(bild, y);
        expect(streifenVon(bild)).toEqual([{ von: 0, bis: HOEHE }]);
    });

    it('lässt eine leere oder fast leere Seite ganz', () => {
        expect(streifenVon(seite())).toEqual([{ von: 0, bis: HOEHE }]);
        expect(streifenVon(schreibe(seite(), 60))).toEqual([{ von: 0, bis: HOEHE }]);
    });
});

describe('Gerade drehen', () => {
    const beschrieben = (grad: number) => {
        const bild = seite();
        for (let y = 120; y < 780; y += 30) schreibe(bild, y, { grad });
        return bild;
    };

    it.each([-2.5, -1, 1, 2.5])('erkennt eine Schieflage von %s Grad', grad => {
        expect(Math.abs(schieflage(beschrieben(grad)) - grad)).toBeLessThan(0.3);
    });

    it('dreht eine gerade und eine leere Seite nicht', () => {
        expect(schieflage(beschrieben(0))).toBe(0);
        expect(schieflage(seite())).toBe(0);
    });

    it('dreht nicht, wenn die Zeilen keine Richtung zeigen (Rauschen, Foto)', () => {
        let zufall = 7;
        expect(schieflage(seite(() => (zufall = (zufall * 1103515245 + 12345) % 2147483648) % 90 + 150))).toBe(0);
    });

    it('dreht nicht bei mehr als 3 Grad — das ist kein schiefer Scan', () => {
        expect(schieflage(beschrieben(3.8))).toBe(0);
    });
});

describe('Halbieren', () => {
    it('schneidet zwischen den Zeilen, nahe der Mitte', () => {
        const bild = seite();
        for (let y = 20; y < HOEHE - 10; y += 40) schreibe(bild, y);
        const schnitt = schnittzeile(tinteJeZeile(bild));
        expect(Math.abs(schnitt - HOEHE / 2)).toBeLessThan(40);
        expect((schnitt - 20) % 40).toBeGreaterThanOrEqual(8);
    });

    it('schneidet eine leere Seite genau in der Mitte', () => {
        expect(schnittzeile(new Array(100).fill(0))).toBe(50);
    });
});

describe('teileSeiteFuerOllama', () => {
    const bild = { base64: 'QUJD', mimeType: 'image/png' };
    const setze = (bitmap: unknown) => Object.assign(globalThis, { createImageBitmap: bitmap });
    afterEach(() => { delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap; });

    it('gibt das Bild ohne Zeichenfläche (Server, Tests) unverändert zurück', async () => {
        await expect(teileSeiteFuerOllama(bild)).resolves.toEqual([bild]);
    });

    it.each([['kleine Zeichnung', 800, 600], ['Querformat', 3368, 2381]])('teilt nicht: %s', async (_, width, height) => {
        const close = jest.fn();
        setze(async () => ({ width, height, close }));
        await expect(teileSeiteFuerOllama(bild)).resolves.toEqual([bild]);
        expect(close).toHaveBeenCalled();
    });

    it('liest die Seite ganz, wenn das Zeichnen scheitert', async () => {
        setze(async () => { throw new Error('kaputtes Bild'); });
        await expect(teileSeiteFuerOllama(bild)).resolves.toEqual([bild]);
    });
});
