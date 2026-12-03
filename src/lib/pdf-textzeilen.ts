/**
 * Setzt die Textstuecke einer PDF-Seite (pdf.js `getTextContent`) zu Zeilen zusammen.
 *
 * Bis zum 03.12.2026 stand diese Logik direkt in `extractTextFromFile` und sortierte
 * die Stuecke nach ihrer EXAKTEN Hoehe; eine Toleranz gab es nur beim Erkennen des
 * Zeilenumbruchs. Ein tiefgestelltes Zeichen sitzt aber knapp tiefer als seine Zeile
 * (in einer Word-PDF 0,9 pt) und landete deshalb hinter der GANZEN Zeile. In der
 * frei erfundenen Beispiel-Klassenarbeit des KI-Kursbauers wurde aus
 * "U_R = 5 V − 2 V … (Ansatz 1 P, Spannung 1 P, Ergebnis 1" wurde
 * "U = 5 V − 2 V … Ergebnis 1 R". Die KI las die Musterloesung dreimal von dreimal
 * mit "U" statt "U_R" — und die Formelstrenge haengt genau an solchen Symbolen.
 *
 * Zugleich stand zwischen ZWEI Stuecken derselben Zeile immer ein Leerzeichen, auch
 * wenn sie im PDF lueckenlos aneinanderstossen ("Betriebs" "-" "LED" → "Betriebs - LED",
 * "U" "R" → "U R"). Jetzt entscheidet der tatsaechliche Abstand.
 */

/** Ein Textstueck, wie pdf.js es liefert (`TextItem`). */
export interface PdfTextStueck {
    str: string;
    /** Transformationsmatrix; [4] ist x, [5] ist y (waechst nach oben). */
    transform: number[];
    width?: number;
    height?: number;
}

/**
 * Hoehenunterschied in pt, bis zu dem zwei Stuecke zur selben Zeile gehoeren.
 * Derselbe Wert wie die fruehere Grenze fuer den Zeilenumbruch: Hoch- und
 * tiefgestellte Zeichen liegen darunter, der Abstand zweier Zeilen weit darueber.
 */
const ZEILEN_TOLERANZ = 5;

/**
 * Ab welcher Luecke (Anteil an der Schrifthoehe) zwischen zwei Stuecken ein
 * Leerzeichen steht. Ein Wortabstand misst rund ein Viertel der Schrifthoehe,
 * aneinanderstossende Stuecke (Silben, Indizes, Satzzeichen) nahezu null.
 */
const WORTABSTAND_ANTEIL = 0.15;

const xVon = (s: PdfTextStueck) => s.transform[4];
const yVon = (s: PdfTextStueck) => s.transform[5];

const istTextStueck = (item: unknown): item is PdfTextStueck => {
    if (typeof item !== 'object' || item === null) return false;
    const kandidat = item as { str?: unknown; transform?: unknown };
    return typeof kandidat.str === 'string' && Array.isArray(kandidat.transform);
};

const brauchtLeerzeichen = (vorher: PdfTextStueck, jetzt: PdfTextStueck, bisher: string): boolean => {
    if (bisher.endsWith(' ') || jetzt.str.startsWith(' ')) return false;
    const breite = vorher.width ?? 0;
    const hoehe = Math.max(vorher.height ?? 0, jetzt.height ?? 0);
    // Ohne Masse laesst sich keine Luecke messen — dann wie frueher trennen.
    if (breite <= 0 || hoehe <= 0) return true;
    const luecke = xVon(jetzt) - (xVon(vorher) + breite);
    return luecke > hoehe * WORTABSTAND_ANTEIL;
};

const zeilenText = (zeile: PdfTextStueck[]): string => {
    const nachX = [...zeile].sort((a, b) => xVon(a) - xVon(b));
    let text = nachX[0].str;
    for (let i = 1; i < nachX.length; i++) {
        if (brauchtLeerzeichen(nachX[i - 1], nachX[i], text)) text += ' ';
        text += nachX[i].str;
    }
    return text;
};

/** Der Text einer Seite: Zeilen von oben nach unten, in jeder Zeile von links nach rechts. */
export function seitenTextAusStuecken(items: readonly unknown[]): string {
    const stuecke = items
        .filter(istTextStueck)
        .filter(s => s.str.trim().length > 0)
        .sort((a, b) => yVon(b) - yVon(a));

    const zeilen: PdfTextStueck[][] = [];
    let letzteY: number | null = null;
    for (const s of stuecke) {
        if (letzteY === null || letzteY - yVon(s) > ZEILEN_TOLERANZ) zeilen.push([s]);
        else zeilen[zeilen.length - 1].push(s);
        letzteY = yVon(s);
    }

    let text = '';
    for (const zeile of zeilen) {
        if (text.length > 0) {
            // Silbentrennung am Zeilenende: Strich weg, kein Umbruch.
            if (text.endsWith('-')) text = text.slice(0, -1);
            else text += '\n';
        }
        text += zeilenText(zeile);
    }
    return text;
}
