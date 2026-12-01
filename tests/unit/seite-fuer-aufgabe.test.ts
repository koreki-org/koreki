import { seiteFuerAufgabe, seiteFuerReiter } from '../../src/lib/seite-fuer-aufgabe';

// Erfundene Texte — keine Daten aus echten Klassenarbeiten.
const SEITE_1 = 'Aufgabe 1\nDer Widerstand berechnet sich aus Spannung durch Stromstärke, also R gleich U durch I.\n'
    + 'Aufgabe 2\nIn einer Reihenschaltung fließt überall derselbe Strom und die Teilspannungen addieren sich';
const SEITE_2 = 'zur Gesamtspannung, deshalb ist die Schaltung einfach aufzubauen und man braucht wenig Material.\n'
    + 'Aufgabe 3\nDie Leistung ergibt sich als Produkt aus Spannung und Stromstärke, P gleich U mal I.';
const SEITE_3 = 'Aufgabe 4\nEin Kondensator speichert elektrische Ladung zwischen zwei Platten.';
const SEITEN = [SEITE_1, SEITE_2, SEITE_3];

describe('Scan-Seite einer Aufgabe finden', () => {
    it('findet die Seite einer Antwort, die ganz auf einer Seite steht', () => {
        expect(seiteFuerAufgabe('Der Widerstand berechnet sich aus Spannung durch Stromstärke, also R gleich U durch I.', SEITEN)).toBe(0);
        expect(seiteFuerAufgabe('Die Leistung ergibt sich als Produkt aus Spannung und Stromstärke, P gleich U mal I.', SEITEN)).toBe(1);
        expect(seiteFuerAufgabe('Ein Kondensator speichert elektrische Ladung zwischen zwei Platten.', SEITEN)).toBe(2);
    });

    it('über zwei Seiten: die Seite, auf der die Antwort beginnt', () => {
        const antwort = 'In einer Reihenschaltung fließt überall derselbe Strom und die Teilspannungen addieren sich '
            + 'zur Gesamtspannung, deshalb ist die Schaltung einfach aufzubauen und man braucht wenig Material.';
        expect(seiteFuerAufgabe(antwort, SEITEN)).toBe(0);
    });

    it('kurzer Anfang, lange Fortsetzung: trotzdem die Anfangsseite', () => {
        const seiten = [
            'Aufgabe 5\nDer Wirkungsgrad ist',
            'das Verhältnis von nutzbarer zu zugeführter Energie und wird meist in Prozent angegeben, '
            + 'er liegt bei realen Maschinen immer unter hundert Prozent, weil Wärme verloren geht und Reibung auftritt.',
        ];
        const antwort = 'Der Wirkungsgrad ist das Verhältnis von nutzbarer zu zugeführter Energie und wird meist in Prozent angegeben, '
            + 'er liegt bei realen Maschinen immer unter hundert Prozent, weil Wärme verloren geht und Reibung auftritt.';
        expect(seiteFuerAufgabe(antwort, seiten)).toBe(0);
    });

    it('übersteht kleine Abweichungen der Bilderkennung', () => {
        expect(seiteFuerAufgabe('Die Leistung ergibt sich (?) als Produkt aus Spannung und Stromstarke, P = U * I', SEITEN)).toBe(1);
    });

    it('lieber kein Sprung als ein falscher', () => {
        // zu kurz
        expect(seiteFuerAufgabe('x = 5', SEITEN)).toBeNull();
        expect(seiteFuerAufgabe('', SEITEN)).toBeNull();
        // steht auf keiner Seite (z. B. von Hand umgeschrieben)
        expect(seiteFuerAufgabe('Völlig anderer Text ohne jeden Bezug zum Scan hier.', SEITEN)).toBeNull();
        // gleichauf
        expect(seiteFuerAufgabe('Spannung und Strom sind gleich', ['Spannung und Strom sind gleich', 'Spannung und Strom sind gleich'])).toBeNull();
    });

    it('ohne Seitentexte oder bei nur einer Seite: kein Sprung', () => {
        expect(seiteFuerAufgabe('Der Widerstand berechnet sich aus Spannung', undefined)).toBeNull();
        expect(seiteFuerAufgabe('Der Widerstand berechnet sich aus Spannung', [SEITE_1])).toBeNull();
    });

    it('Reiter mit mehreren Aufgaben: die erste, die sich finden lässt', () => {
        expect(seiteFuerReiter(['', 'Die Leistung ergibt sich als Produkt aus Spannung und Stromstärke'], SEITEN)).toBe(1);
        expect(seiteFuerReiter(['', 'x'], SEITEN)).toBeNull();
    });
});
