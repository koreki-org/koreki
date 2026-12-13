/**
 * Hat sich die Bilderkennung auf einer Seite festgefahren? (01.12.2026, Andreas)
 *
 * ANLASS: Auf einer echten Arbeit schrieb die Bilderkennung nach dem ersten
 * Satz tausendfach `[GESTRICHEN]`, bis sie am Längenlimit abbrach. Alles
 * Weitere auf der Seite fehlte, drei Teilaufgaben standen als „unbeantwortet“
 * da und bekamen 0 Punkte — ohne jeden Hinweis.
 *
 * Erkannt wird ein Block aus 1 bis 8 Wörtern, der sich sehr oft unmittelbar
 * wiederholt. Der Block muss Buchstaben enthalten: Eine leere Markdown-Tabelle
 * (`| | |`) oder eine Reihe Nullen in einer Netzwerk-Aufgabe ist kein Fehler.
 */

/** Ab so vielen Vorkommen in Folge gilt eine Seite als festgefahren. */
const MINDEST_VORKOMMEN = 30;
/** So oft bleibt der Block nach dem Kürzen stehen — man soll sehen, was da stand. */
const BEHALTEN = 3;

// Per Konstruktor: Das Kompilierziel erlaubt `u`-Flag und Lookbehind nicht als Literal.
const SCHLEIFE = new RegExp(`(?<!\\S)(\\S+(?:[ \\t]+\\S+){0,7}?)(?:\\s+\\1(?!\\S)){${MINDEST_VORKOMMEN - 1},}`, 'gu');
const HAT_BUCHSTABEN = new RegExp('\\p{L}', 'u');

function schleifen(text: string): RegExpExecArray[] {
    return Array.from(text.matchAll(SCHLEIFE)).filter(t => HAT_BUCHSTABEN.test(t[1]));
}

/**
 * Steht am Ende einer Seite, deren Lesen der KI-Server selbst abgebrochen hat
 * (12.12.2026). Ollama beendet eine Schleife nach rund 30 gleichen Textstuecken mit
 * einer Fehlerzeile — zu frueh und bei Satzzeichen ohne Wortgrenzen, als dass das
 * Muster oben sie sicher faende. Die Marke reist im Seitentext mit, weil er auf allen
 * Wegen (Browser, Server-Route, Desktop) dasselbe Feld ist; `kuerzeSchleife` nimmt sie
 * wieder heraus.
 */
export const ABBRUCH_MARKE = '[KOREKI:SEITE_ABGEBROCHEN]';

export function istFestgefahren(seitenText: string): boolean {
    return seitenText.includes(ABBRUCH_MARKE) || schleifen(seitenText).length > 0;
}

/** Der Hinweis an der Arbeit — oder nichts, wenn alle Seiten sauber gelesen sind. */
export function hinweisUnvollstaendig(seiten?: number[]): string | undefined {
    if (!seiten?.length) return undefined;
    const nummern = seiten.map(s => s + 1);
    const welche = nummern.length === 1
        ? `Seite ${nummern[0]} wurde`
        : `Seiten ${nummern.slice(0, -1).join(', ')} und ${nummern[nummern.length - 1]} wurden`;
    return `${welche} vermutlich nicht vollständig gelesen: Die Bilderkennung hat sich dort in einer Wiederholung festgefahren. `
        + 'Sieh im Scan nach und ergänze fehlende Antworten, oder starte die Bilderkennung für diese Arbeit neu.';
}

/**
 * Die Wiederholung auf wenige Vorkommen kürzen; der Rest der Seite bleibt, wie
 * er ist. Sonst gingen zehntausende Zeichen Wiederholung an die Zuordnung und
 * an die Korrektur.
 */
export function kuerzeSchleife(seitenText: string): string {
    const ohneMarke = seitenText.split(ABBRUCH_MARKE).join('').trimEnd();
    let ergebnis = seitenText.includes(ABBRUCH_MARKE) ? ohneMarke : seitenText;
    for (const treffer of schleifen(ergebnis).reverse()) {
        const ersatz = `${Array(BEHALTEN).fill(treffer[1]).join(' ')} …`;
        ergebnis = ergebnis.slice(0, treffer.index) + ersatz + ergebnis.slice(treffer.index + treffer[0].length);
    }
    return ergebnis;
}
