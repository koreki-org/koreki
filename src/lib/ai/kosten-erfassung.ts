import type { AIAction } from './prompt-dispatch';
import type { TokenVerbrauch } from './chat-types';

/**
 * Was die KI-Aufrufe einer Korrektur gekostet haben, so wie der Anbieter sie
 * abgerechnet hat.
 * 💶
 *
 * NUR WAS DER ANBIETER SELBST NENNT (09.12.2026). DeutschlandGPT schickt mit
 * jeder Antwort unter `usage.cost` den abgebuchten Betrag in Euro. Mistral und
 * Mittwald tun das nicht: Mistral nennt Preise nur auf seiner Webseite (in
 * Dollar, ohne API-Namen), Mittwald rechnet ueber ein Kontingent ab. Eine
 * eigene Preistabelle wurde erwogen und zurueckgestellt — sie veraltet still.
 * Deshalb zaehlt Koreki hier nur, was abgerechnet wurde, und vermerkt, wie
 * viele Aufrufe OHNE Betrag dazwischen lagen. Eine Summe, die stillschweigend
 * Aufrufe auslaesst, saehe genauer aus, als sie ist.
 *
 * Ollama zaehlt nicht mit: Lokal entstehen keine Kosten beim Anbieter.
 *
 * NUR IM BROWSER. Der Zaehler ist ein Modulzustand. Im Browser (Desktop, PURE)
 * gehoert der genau einer Lehrkraft. Auf dem Server laufen die Anfragen
 * verschiedener Nutzer durch dasselbe Modul — dort wuerden ihre Kosten
 * zusammengezaehlt. Der Server-Weg (SaaS, Community) bleibt deshalb aussen vor.
 */

export type KostenBereich = 'bilderkennung' | 'zuordnung' | 'korrektur' | 'musterloesung' | 'sonstiges';

/** Vollstaendig je Aktion — eine neue Aktion faellt ohne Eintrag beim Compiler auf. */
const BEREICH: Record<AIAction | 'ocr', KostenBereich> = {
    'vision': 'bilderkennung',
    'ocr': 'bilderkennung',
    'clean-and-map': 'zuordnung',
    'correction': 'korrektur',
    'variable-extraction': 'korrektur',
    'calc-trace-extraction': 'korrektur',
    'second-opinion': 'korrektur',
    'gesamtfeedback': 'korrektur',
    'clean-and-analyze': 'musterloesung',
    'generate-graph': 'musterloesung',
    'refine-graph': 'musterloesung',
    'generate-calc-trace': 'musterloesung',
    'anonymize': 'sonstiges',
    'student-simulator': 'sonstiges'
};

export interface BereichsKosten {
    /** Summe der abgerechneten Betraege in Euro. */
    euro: number;
    /** Aufrufe, fuer die der Anbieter einen Betrag genannt hat. */
    mitBetrag: number;
    /** Aufrufe ohne Betrag — die Summe ist dann eine Untergrenze. */
    ohneBetrag: number;
}

export type KostenStand = Partial<Record<KostenBereich, BereichsKosten>>;

/** Was ein Anbieter im `usage`-Feld zusaetzlich zu den Token mitschicken kann. */
type VerbrauchMitKosten = TokenVerbrauch & {
    cost?: unknown;
    pricing?: { currency?: unknown };
};

/**
 * Der abgerechnete Betrag in Euro, falls die Antwort einen nennt.
 *
 * Eine andere Waehrung als Euro wird nicht umgerechnet, sondern als „ohne
 * Betrag" gezaehlt: Ein Wechselkurs waere eine Behauptung von Koreki.
 */
export function betragAus(usage: TokenVerbrauch | undefined): number | null {
    const v = usage as VerbrauchMitKosten | undefined;
    if (!v || v.cost === undefined || v.cost === null) return null;
    const waehrung = v.pricing?.currency;
    if (typeof waehrung === 'string' && waehrung.toUpperCase() !== 'EUR') return null;
    const betrag = typeof v.cost === 'string' ? Number(v.cost) : v.cost;
    return typeof betrag === 'number' && Number.isFinite(betrag) && betrag >= 0 ? betrag : null;
}

let stand: KostenStand = {};
const zuhoerer = new Set<() => void>();
const benachrichtige = () => zuhoerer.forEach(f => f());

/** Haelt einen Aufruf fest. Aufzurufen fuer JEDE Antwort, auch Wiederholungen. */
export function erfasseAufruf(aktion: AIAction | 'ocr', usage: TokenVerbrauch | undefined): void {
    if (typeof window === 'undefined') return;
    const bereich = BEREICH[aktion];
    const betrag = betragAus(usage);
    const bisher = stand[bereich] ?? { euro: 0, mitBetrag: 0, ohneBetrag: 0 };
    stand = {
        ...stand,
        [bereich]: betrag === null
            ? { ...bisher, ohneBetrag: bisher.ohneBetrag + 1 }
            : { ...bisher, euro: bisher.euro + betrag, mitBetrag: bisher.mitBetrag + 1 }
    };
    benachrichtige();
}

/** Neue Korrektur oder geladene Sitzung: Die Kosten gehoeren zur alten. */
export function setzeKostenZurueck(): void {
    stand = {};
    benachrichtige();
}

/** Gleichbleibende Referenz, solange sich nichts aendert (fuer `useSyncExternalStore`). */
export function kostenStand(): KostenStand {
    return stand;
}

export function abonniereKosten(f: () => void): () => void {
    zuhoerer.add(f);
    return () => { zuhoerer.delete(f); };
}

/** Summe ueber alle Bereiche; `null`, wenn kein einziger Aufruf einen Betrag hatte. */
export function gesamtKosten(s: KostenStand): BereichsKosten | null {
    const teile = Object.values(s);
    const summe = teile.reduce<BereichsKosten>(
        (acc, t) => ({ euro: acc.euro + t.euro, mitBetrag: acc.mitBetrag + t.mitBetrag, ohneBetrag: acc.ohneBetrag + t.ohneBetrag }),
        { euro: 0, mitBetrag: 0, ohneBetrag: 0 }
    );
    return summe.mitBetrag > 0 ? summe : null;
}

/** „0,84 €", „unter 0,01 €" — Bruchteile eines Cents sind keine Information. */
export function formatiereEuro(euro: number): string {
    if (euro > 0 && euro < 0.01) return 'unter 0,01 €';
    return euro.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}
