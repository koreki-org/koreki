import { schuetzeZitate, stelleZitateHer } from '../../../src/lib/ai/zitatzeichen-schutz';
import { parseMappingResult } from '../../../src/lib/ai/zuordnung-lesen';
import type { Task } from '../../../src/types';

const hinUndZurueck = (t: string) => stelleZitateHer(schuetzeZitate(t) ?? t, t);

describe('Zitatzeichen-Schutz der Zuordnung', () => {
    it('das Modell sieht kein Zeichen, das JSON beenden koennte', () => {
        expect(schuetzeZitate('Er sagt „Hallo" und "Tschüss".')).toBe('Er sagt «Hallo» und «Tschüss».');
    });

    it('stellt gerade Zeichen, Code und deutsche Paare unveraendert wieder her', () => {
        for (const t of [
            'Das heißt "Winterruhe".',
            'x = "abc"; print("Wert", i)',
            'Er sagt „Hallo“.',
            '„A“ steht hier.\n```python\nx = "abc"\nprint("Wert")\n```\nEnde'
        ]) {
            expect(hinUndZurueck(t)).toBe(t);
        }
    });

    it('ein gemischtes Paar wird zum deutschen Paar', () => {
        expect(hinUndZurueck('„Hallo" sagt er')).toBe('„Hallo“ sagt er');
    });

    it('laesst Texte ohne Zitat oder mit eigenen Guillemets in Ruhe', () => {
        expect(schuetzeZitate('Die Antwort ist 42.')).toBeUndefined();
        expect(schuetzeZitate('Il dit «oui» et "non"')).toBeUndefined();
    });

    it('die Zuordnung liefert die Zeichen des Schuelers zurueck', () => {
        const layout = [{ name: 'Aufgabe 1', maxPoints: 2 }] as Task[];
        const antwort = () => ({ tasks: [{ name: 'Aufgabe 1', content: 'Er sagt «Hallo».' }] });
        expect(parseMappingResult(antwort(), layout, 'Er sagt „Hallo".').tasks[0].content).toBe('Er sagt „Hallo“.');
        expect(parseMappingResult(antwort(), layout).tasks[0].content).toBe('Er sagt «Hallo».');
    });
});
