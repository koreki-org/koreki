import { seitenTextAusStuecken, type PdfTextStueck } from '../../src/lib/pdf-textzeilen';

/**
 * Textstuecke wie pdf.js sie liefert. Alle Werte erfunden; Schrifthoehe 12 pt,
 * Grundlinie der ersten Zeile bei y = 700.
 */
const stueck = (str: string, x: number, y: number, width: number, height = 12): PdfTextStueck =>
    ({ str, transform: [height, 0, 0, height, x, y], width, height });

describe('seitenTextAusStuecken', () => {
    /**
     * Anlass (03.12.2026): Ein Index sitzt knapp tiefer als seine Zeile und wurde
     * nach exakter Hoehe hinter die ganze Zeile sortiert — aus "I_B = 4 mA" wurde
     * "I = 4 mA B".
     */
    it('laesst ein tiefgestelltes Zeichen an seiner Stelle in der Zeile', () => {
        const text = seitenTextAusStuecken([
            stueck('I', 50, 700, 4),
            stueck('B', 54, 699.1, 5, 8),
            stueck(' ', 59, 699.1, 3, 0),
            stueck('= 4', 62, 700, 15),
            stueck(' ', 77, 700, 3, 0),
            stueck('mA (2 P)', 80, 700, 40),
        ]);
        expect(text).toBe('IB = 4 mA (2 P)');
    });

    it('laesst ein hochgestelltes Zeichen an seiner Stelle in der Zeile', () => {
        const text = seitenTextAusStuecken([
            stueck('x', 50, 700, 6),
            stueck('2', 56, 703.5, 4, 8),
            stueck('+ 1', 63, 700, 15),
        ]);
        expect(text).toBe('x2 + 1');
    });

    it('setzt zwischen lueckenlos aneinanderstossende Stuecke kein Leerzeichen', () => {
        const text = seitenTextAusStuecken([
            stueck('Ein Schalt', 50, 700, 50),
            stueck('-', 100, 700, 4),
            stueck('Plan', 104, 700, 22),
            stueck(', fertig', 126, 700, 38),
        ]);
        expect(text).toBe('Ein Schalt-Plan, fertig');
    });

    it('trennt wortweise Stuecke an ihrer Luecke', () => {
        const text = seitenTextAusStuecken([
            stueck('Nennen', 50, 700, 38),
            stueck('Sie', 91, 700, 17),
            stueck('zwei', 111, 700, 22),
        ]);
        expect(text).toBe('Nennen Sie zwei');
    });

    it('trennt wie bisher, wenn pdf.js keine Masse liefert', () => {
        const text = seitenTextAusStuecken([
            { str: 'ohne', transform: [1, 0, 0, 1, 50, 700] },
            { str: 'Masse', transform: [1, 0, 0, 1, 70, 700] },
        ]);
        expect(text).toBe('ohne Masse');
    });

    it('beginnt bei groesserem Hoehenabstand eine neue Zeile, von oben nach unten', () => {
        const text = seitenTextAusStuecken([
            stueck('zweite Zeile', 50, 686, 60),
            stueck('erste Zeile', 50, 700, 55),
        ]);
        expect(text).toBe('erste Zeile\nzweite Zeile');
    });

    it('fuegt ein am Zeilenende getrenntes Wort zusammen', () => {
        const text = seitenTextAusStuecken([
            stueck('Wider-', 50, 700, 34),
            stueck('stand', 50, 686, 27),
        ]);
        expect(text).toBe('Widerstand');
    });

    it('ueberspringt Markierungen ohne Text und reine Leerzeichen', () => {
        const text = seitenTextAusStuecken([
            { type: 'beginMarkedContent', id: 'm1' },
            stueck('   ', 40, 700, 10, 0),
            stueck('Text', 50, 700, 20),
            { type: 'endMarkedContent' },
        ]);
        expect(text).toBe('Text');
    });
});
