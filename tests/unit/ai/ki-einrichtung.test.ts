import { beurteileGrafik, fehlenderPlatz, istBeispielGelesen, restMinuten, type RechnerBefund } from '@/lib/ai/ki-einrichtung';
import { vollstaendigeAdresse } from '@/components/einrichtung/NetzSchritt';

const befund = (teil: Partial<RechnerBefund> = {}): RechnerBefund =>
    ({ plattform: 'windows', grafikGib: 23.6, freiBytes: 100e9, ollamaInstalliert: false, ...teil });

describe('KI einrichten: was der Rechner kann', () => {
    it.each([
        [23.6, 'genuegt'], // So meldet sich eine Karte mit 24 GB.
        [15.9, 'zu-klein'],
        [0, 'zu-klein'],
        [null, 'unbekannt']
    ])('Grafikspeicher %p GiB: %s', (grafikGib, urteil) => {
        expect(beurteileGrafik(befund({ grafikGib }))).toBe(urteil);
    });

    it('rechnet Ollama nur mit, wenn es fehlt', () => {
        expect(fehlenderPlatz(befund({ freiBytes: 20e9 }), 17.7e9)).toBeCloseTo(7.7e9, -3);
        expect(fehlenderPlatz(befund({ freiBytes: 20e9, ollamaInstalliert: true }), 17.7e9)).toBe(0);
    });

    it('sperrt nicht, wenn sich der freie Platz nicht feststellen laesst', () => {
        expect(fehlenderPlatz(befund({ freiBytes: null }), 17.7e9)).toBe(0);
    });

    it('nennt die Restzeit erst, wenn genug gemessen ist, und nie 0 Minuten', () => {
        const beginn = { zeit: 0, geladen: 0 };
        expect(restMinuten(beginn, { zeit: 2000, geladen: 1e9 }, 10e9)).toBeNull();
        expect(restMinuten(beginn, { zeit: 60_000, geladen: 1e9 }, 10e9)).toBe(9);
        expect(restMinuten(beginn, { zeit: 60_000, geladen: 9.99e9 }, 10e9)).toBe(1);
    });

    it('erkennt die gelesene Beispielzeile, nicht irgendeine Antwort', () => {
        expect(istBeispielGelesen('Eine Solaranlage lohnt sich vor allem, weil man den Strom teurer')).toBe(true);
        expect(istBeispielGelesen('Ich kann kein Bild sehen.')).toBe(false);
    });

    it.each([
        ['192.168.1.50', 'http://192.168.1.50:11434'],
        [' ki-rechner ', 'http://ki-rechner:11434'],
        ['http://192.168.1.50:8080', 'http://192.168.1.50:8080'],
        ['https://ki.schule.example', 'https://ki.schule.example']
    ])('ergaenzt die Adresse %p', (eingabe, adresse) => {
        expect(vollstaendigeAdresse(eingabe)).toBe(adresse);
    });
});
