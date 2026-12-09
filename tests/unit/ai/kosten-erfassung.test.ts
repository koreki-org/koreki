import {
    betragAus,
    erfasseAufruf,
    formatiereEuro,
    gesamtKosten,
    kostenStand,
    setzeKostenZurueck
} from '../../../src/lib/ai/kosten-erfassung';
import type { TokenVerbrauch } from '../../../src/lib/ai/chat-types';

/**
 * Kosten aus der Antwort des Anbieters (Layer 1)
 * 💶
 *
 * Koreki rechnet keine Preise aus. Es zaehlt, was der Anbieter selbst als
 * abgerechnet nennt (DeutschlandGPT: `usage.cost` in Euro), und vermerkt, wie
 * viele Aufrufe ohne Betrag kamen — eine Summe, die sie stillschweigend
 * auslaesst, saehe vollstaendiger aus, als sie ist.
 */

const mitKosten = (cost: unknown, currency?: string): TokenVerbrauch =>
    ({ prompt_tokens: 100, completion_tokens: 50, cost, ...(currency ? { pricing: { currency } } : {}) } as TokenVerbrauch);

describe('betragAus', () => {
    it('liest den Euro-Betrag', () => {
        expect(betragAus(mitKosten(0.0123, 'EUR'))).toBe(0.0123);
        expect(betragAus(mitKosten(0.5))).toBe(0.5);
    });

    it('nimmt einen Betrag als Zeichenkette an', () => {
        expect(betragAus(mitKosten('0.25'))).toBe(0.25);
    });

    it('ohne Betrag, mit fremder Waehrung oder Unsinn: kein Betrag', () => {
        expect(betragAus(undefined)).toBeNull();
        expect(betragAus({ prompt_tokens: 10 })).toBeNull();
        expect(betragAus(mitKosten(0.5, 'USD'))).toBeNull();
        expect(betragAus(mitKosten('abc'))).toBeNull();
        expect(betragAus(mitKosten(-1))).toBeNull();
    });
});

describe('erfasseAufruf', () => {
    beforeEach(() => setzeKostenZurueck());

    it('zaehlt je Bereich und ueber alle Bereiche', () => {
        erfasseAufruf('vision', mitKosten(0.01));
        erfasseAufruf('vision', mitKosten(0.02));
        erfasseAufruf('correction', mitKosten(0.1));
        erfasseAufruf('calc-trace-extraction', mitKosten(0.05));

        const stand = kostenStand();
        expect(stand.bilderkennung).toEqual({ euro: 0.03, mitBetrag: 2, ohneBetrag: 0 });
        expect(stand.korrektur?.mitBetrag).toBe(2);
        expect(stand.korrektur?.euro).toBeCloseTo(0.15);
        expect(gesamtKosten(stand)?.euro).toBeCloseTo(0.18);
    });

    it('Aufrufe ohne Betrag werden gezaehlt, nicht verschwiegen', () => {
        erfasseAufruf('ocr', { prompt_tokens: 10 });
        erfasseAufruf('correction', mitKosten(0.2));

        const gesamt = gesamtKosten(kostenStand());
        expect(gesamt).toEqual({ euro: 0.2, mitBetrag: 1, ohneBetrag: 1 });
    });

    it('ohne einen einzigen Betrag gibt es keine Gesamtsumme', () => {
        erfasseAufruf('correction', { prompt_tokens: 10 });
        expect(gesamtKosten(kostenStand())).toBeNull();
    });

    it('Zuruecksetzen leert den Stand', () => {
        erfasseAufruf('correction', mitKosten(0.2));
        setzeKostenZurueck();
        expect(kostenStand()).toEqual({});
    });
});

describe('formatiereEuro', () => {
    it('zeigt Cent, Bruchteile eines Cents als „unter 0,01 €“', () => {
        expect(formatiereEuro(0.84)).toMatch(/^0,84\s€$/);
        expect(formatiereEuro(0.004)).toBe('unter 0,01 €');
        expect(formatiereEuro(0)).toMatch(/^0,00\s€$/);
    });
});
