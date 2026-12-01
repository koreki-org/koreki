import { istFestgefahren, kuerzeSchleife, hinweisUnvollstaendig } from '../../src/lib/ocr-schleife';

// Erfundene Texte — keine Daten aus echten Klassenarbeiten.
const wiederhole = (block: string, n: number) => Array(n).fill(block).join(' ');

describe('Festgefahrene Bilderkennung erkennen', () => {
    it('erkennt eine Marke, die sich endlos wiederholt — auch abgeschnitten am Ende', () => {
        const seite = `Antwortbogen Seite 1\n1a) Ein Netzwerk ist ${wiederhole('[GESTRICHEN]', 500)} [GESTR`;
        expect(istFestgefahren(seite)).toBe(true);
    });

    it('erkennt auch Schleifen aus mehreren Wörtern', () => {
        expect(istFestgefahren(`Text davor ${wiederhole('der Router leitet', 40)}`)).toBe(true);
    });

    it('lässt normale Seiten in Ruhe', () => {
        expect(istFestgefahren('1a) Ein Switch verbindet Geräte im selben Netz.\n1b) Ja, Ja, nein.')).toBe(false);
        // einige Marken sind normal
        expect(istFestgefahren(`Antwort ${wiederhole('[GESTRICHEN]', 6)} richtige Antwort`)).toBe(false);
    });

    it('Tabellen und Zahlenreihen sind kein Fehler', () => {
        expect(istFestgefahren(wiederhole('| |', 60))).toBe(false);
        expect(istFestgefahren(`Maske: ${wiederhole('0', 64)}`)).toBe(false);
    });

    it('kürzt die Wiederholung und lässt den Rest samt Zeilen stehen', () => {
        const seite = `Seite 1\n1a) Cloud ist ${wiederhole('[GESTRICHEN]', 200)}\n1b) Antwort b`;
        expect(kuerzeSchleife(seite)).toBe('Seite 1\n1a) Cloud ist [GESTRICHEN] [GESTRICHEN] [GESTRICHEN] …\n1b) Antwort b');
        expect(kuerzeSchleife('nichts zu tun\nzweite Zeile')).toBe('nichts zu tun\nzweite Zeile');
    });

    it('Hinweis nennt die Seiten ab 1, ohne Seiten kein Hinweis', () => {
        expect(hinweisUnvollstaendig(undefined)).toBeUndefined();
        expect(hinweisUnvollstaendig([])).toBeUndefined();
        expect(hinweisUnvollstaendig([0])).toMatch(/^Seite 1 wurde vermutlich/);
        expect(hinweisUnvollstaendig([0, 2, 3])).toMatch(/^Seiten 1, 3 und 4 wurden vermutlich/);
    });

    it('bleibt bei sehr langen Seiten schnell', () => {
        const seite = `Anfang ${wiederhole('[GESTRICHEN]', 4000)}`;
        const start = Date.now();
        expect(istFestgefahren(seite)).toBe(true);
        kuerzeSchleife(seite);
        expect(istFestgefahren(wiederhole('Ein ganz normaler Satz mit vielen Wörtern.', 400))).toBe(true);
        expect(Date.now() - start).toBeLessThan(1000);
    });
});
