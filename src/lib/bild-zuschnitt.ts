/**
 * Seiten für die Bilderkennung vorbereiten: gerade drehen, große leere
 * Flächen herausnehmen, in zwei Hälften teilen.
 * ✂️
 *
 * ANLASS (29.12.2026). Ollama verkleinert seit 0.40.25 jedes Bild auf eine feste
 * Obergrenze an Bildpunkten. Eine ganze Seite kommt beim Modell deshalb unscharf
 * an, egal wie groß Koreki sie rendert. Die Grenze gilt aber JE BILD: Zwei Hälften
 * in einem Aufruf bringen doppelt so viele Bildpunkte, und wo leere Fläche
 * wegfällt, bleibt mehr davon für die Schrift.
 *
 * Auch OpenAI-kompatible Anbieter bekommen Hälften, Mistral nicht: Dort war kein
 * Vorteil messbar. Lehnt ein Anbieter zwei Bilder ab, liest Koreki die ganze Seite
 * (`istAnfrageAbgelehnt` in `ai/vision-nachricht.ts`).
 *
 * OBERSTE REGEL: Es verschwindet nie etwas, das Tinte sein könnte. Ein übersehenes
 * Wort wäre schlimmer als eine unscharfe Seite. Deshalb
 * - fallen nur Streifen weg, die über die ganze Breite leer und hoch sind,
 * - gilt schon ein schwacher Strich (Bleistift) als Tinte — im Zweifel, etwa bei
 *   Schatten auf einem Foto, bleibt die Seite ganz,
 * - wird nur gedreht, wenn die Zeilen die Richtung deutlich zeigen,
 * - geht bei jedem Fehler das unveränderte Bild hinaus.
 *
 * Die Rechnung steht oben als reine Funktionen, das Zeichnen unten.
 */
import { oeffneBitmap, type BildDaten } from './bild-verkleinern';
import { logger } from './logger';
import { toErrorMessage } from './error-message';

/** Bis zu dieser Bildfläche bleibt ein Bild bei Ollama unverkleinert — Teilen brächte nichts. */
export const FLAECHE_OHNE_VERLUST = 2_100_000;

/** Breite der verkleinerten Fassung, auf der gerechnet wird. */
const ANALYSE_BREITE = 600;

/** So viel dunkler als das Papier ringsum muss ein Punkt sein, um als Tinte zu gelten. */
const TINTE_ABSTAND = 40;
/** Dunkler ist keine Kästchen- oder Heftlinie mehr. */
const LINIE_HOECHSTENS = 150;
/** In so viele Felder übereinander wird die Seite geteilt, um senkrechte Linien zu erkennen. */
const SPALTEN_FELDER = 12;
/** Ab so vielen Tintenpunkten gilt eine Zeile als beschrieben. */
const TINTE_JE_ZEILE = 3;
/**
 * Bis hierher ist eine EINZELNE Zeile zwischen zwei leeren trotzdem leer: der Rest
 * einer Kästchenlinie. Schrift ist immer höher als eine Zeile (etwa 0,35 mm).
 */
const LINIENREST = 15;
/** So viele Zeilen hintereinander mit wenigstens einem Tintenpunkt sind ein Strich: eine einzelne „1“. */
const STRICHHOEHE = 5;

/** Leere Streifen fallen erst ab dieser Höhe weg (Anteil der Seitenhöhe) … */
const LEER_AB = 0.08;
/** … und behalten an jedem Ende so viel Abstand zur Schrift. */
const LEER_BLEIBT = 0.02;
/** Bliebe weniger übrig, ist die Seite fast leer — dann bleibt sie, wie sie ist. */
const MINDEST_REST = 0.25;

/** Größte Schieflage in Grad, die gerade gedreht wird; darüber ist es kein schiefer Scan. */
const MAX_WINKEL = 3;
/** Darunter lohnt das Drehen nicht. */
const MIN_WINKEL = 0.2;
/** Für die Richtung der Zeilen genügt jeder dritte Bildpunkt einer Zeile. */
const JEDER_XTE = 3;
/** So viel klarer müssen sich die Zeilen nach dem Drehen abzeichnen. */
const MINDEST_GEWINN = 1.5;

/** Graubild, 0 = schwarz, 255 = weiß, zeilenweise. */
export interface GrauBild {
    breite: number;
    hoehe: number;
    werte: Uint8Array;
}

export interface Streifen {
    von: number;
    bis: number;
}

/** Wie deutlich sich waagerechte Zeilen abzeichnen, wenn die Seite um `grad` gekippt ist. */
function zeilenSchaerfe(bild: GrauBild, grad: number): number {
    const { breite, hoehe, werte } = bild;
    const steigung = Math.tan((grad * Math.PI) / 180);
    const x0 = Math.floor(breite * 0.12), x1 = Math.floor(breite * 0.88);
    // Ohne Kopf und Fuß: Schwärzungsbalken liegen immer gerade und zögen den Winkel zu 0.
    const y0 = Math.floor(hoehe * 0.2), y1 = Math.floor(hoehe * 0.9);
    let schaerfe = 0;
    let vorige: number | null = null;
    for (let y = y0; y < y1; y++) {
        let summe = 0;
        for (let x = x0; x < x1; x += JEDER_XTE) {
            const quelle = Math.round(y + (x - breite / 2) * steigung);
            const wert = quelle >= 0 && quelle < hoehe ? werte[quelle * breite + x] : 255;
            summe += Math.min(wert, 235);
        }
        const mittel = summe / Math.ceil((x1 - x0) / JEDER_XTE);
        if (vorige !== null) schaerfe += (mittel - vorige) ** 2;
        vorige = mittel;
    }
    return schaerfe;
}

/** Schieflage in Grad (positiv: Zeilen fallen nach rechts ab) — 0, wenn nicht eindeutig. */
export function schieflage(bild: GrauBild): number {
    const besterVon = (von: number, bis: number, schritt: number) => {
        let bester = { grad: 0, schaerfe: -1 };
        for (let grad = von; grad <= bis + 1e-9; grad += schritt) {
            const schaerfe = zeilenSchaerfe(bild, grad);
            if (schaerfe > bester.schaerfe) bester = { grad, schaerfe };
        }
        return bester;
    };
    const grob = besterVon(-MAX_WINKEL - 1, MAX_WINKEL + 1, 0.25);
    const fein = besterVon(grob.grad - 0.2, grob.grad + 0.2, 0.05);
    const { grad, schaerfe } = fein.schaerfe > grob.schaerfe ? fein : grob;
    if (Math.abs(grad) < MIN_WINKEL || Math.abs(grad) > MAX_WINKEL) return 0;
    return schaerfe >= zeilenSchaerfe(bild, 0) * MINDEST_GEWINN ? grad : 0;
}

const median = (werte: Uint8Array): number => werte.sort()[werte.length >> 1];

/**
 * Tintenpunkte je Zeile.
 *
 * Gezählt wird bis an den Blattrand: Manche schreiben bis zur Kante.
 *
 * Was als Papier gilt, sagt die Umgebung: der mittlere Wert der Zeile und der
 * Spalte. Ein Punkt auf einer Kästchenlinie ist so dunkel wie seine Zeile oder
 * Spalte und zählt deshalb nicht — sonst wäre Karopapier nirgends leer. Dunkler
 * als `LINIE_HOECHSTENS` darf diese Umgebung nicht sein: Rahmen, Achsen und
 * Balken bleiben Tinte, auch wenn sie die ganze Zeile füllen.
 */
export function tinteJeZeile(bild: GrauBild): number[] {
    const { breite, hoehe, werte } = bild;
    const wert = (y: number, x: number) => werte[y * breite + x];
    // Linien liegen selten genau auf einem Bildpunkt — die Nachbarn zählen mit.
    const mitNachbarn = (reihe: number[], i: number) =>
        Math.min(reihe[Math.max(0, i - 1)], reihe[i], reihe[Math.min(reihe.length - 1, i + 1)]);

    const zeilen = Array.from({ length: hoehe }, (_, y) => median(werte.slice(y * breite, (y + 1) * breite)));
    const feldHoehe = Math.max(1, Math.ceil(hoehe / SPALTEN_FELDER));
    const felder = Array.from({ length: Math.ceil(hoehe / feldHoehe) }, (_, feld) => {
        const oben = feld * feldHoehe, unten = Math.min(hoehe, oben + feldHoehe);
        return Array.from({ length: breite }, (_, x) =>
            median(Uint8Array.from({ length: unten - oben }, (_, i) => wert(oben + i, x))));
    });

    return zeilen.map((_, y) => {
        const zeile = mitNachbarn(zeilen, y);
        const feld = Math.floor(y / feldHoehe);
        // Auch die Felder darüber und darunter: Das Karomuster endet mitten in einem Feld.
        const spalten = [felder[feld - 1], felder[feld], felder[feld + 1]].filter(f => f !== undefined);
        let tinte = 0;
        for (let x = 0; x < breite; x++) {
            const papier = Math.max(LINIE_HOECHSTENS, Math.min(zeile, ...spalten.map(s => mitNachbarn(s, x))));
            if (wert(y, x) < papier - TINTE_ABSTAND) tinte++;
        }
        return tinte;
    });
}

/** Je Zeile: leer oder beschrieben. */
function leereZeilen(tinte: number[]): boolean[] {
    const beschrieben = (y: number) => (tinte[y] ?? 0) >= TINTE_JE_ZEILE;
    const leer = tinte.map((wert, y) =>
        !beschrieben(y) || (wert <= LINIENREST && !beschrieben(y - 1) && !beschrieben(y + 1)));
    let seit = 0;
    for (let y = 0; y <= tinte.length; y++) {
        if ((tinte[y] ?? 0) > 0) continue;
        if (y - seit >= STRICHHOEHE) leer.fill(false, seit, y);
        seit = y + 1;
    }
    return leer;
}

/** Die Teile der Seite, die bleiben. Ohne große leere Streifen: genau einer, die ganze Seite. */
export function behalteneStreifen(tinte: number[]): Streifen[] {
    const hoehe = tinte.length;
    const leereZeile = leereZeilen(tinte);
    const abstand = Math.round(hoehe * LEER_BLEIBT);
    const streifen: Streifen[] = [];
    let von = 0;
    let leerSeit: number | null = null;
    for (let y = 0; y <= hoehe; y++) {
        const leer = y < hoehe && leereZeile[y];
        if (leer) {
            leerSeit ??= y;
        } else if (leerSeit !== null) {
            if (y - leerSeit >= hoehe * LEER_AB) {
                const ende = leerSeit === 0 ? 0 : leerSeit + abstand;
                if (ende > von) streifen.push({ von, bis: ende });
                von = y === hoehe ? hoehe : y - abstand;
            }
            leerSeit = null;
        }
    }
    if (von < hoehe) streifen.push({ von, bis: hoehe });
    const rest = streifen.reduce((summe, s) => summe + s.bis - s.von, 0);
    return rest < hoehe * MINDEST_REST ? [{ von: 0, bis: hoehe }] : streifen;
}

/** Schnittzeile nahe der Mitte, dort wo am wenigsten Tinte steht. */
export function schnittzeile(tinte: number[]): number {
    const mitte = tinte.length >> 1;
    const spielraum = Math.max(1, tinte.length >> 3);
    let beste = mitte;
    let wenigste = Infinity;
    for (let y = mitte - spielraum; y <= mitte + spielraum; y++) {
        let umgebung = 0;
        for (let d = -3; d <= 3; d++) umgebung += tinte[y + d] ?? 0;
        // Bei Gleichstand die Zeile näher an der Mitte: gleich große Hälften.
        if (umgebung < wenigste || (umgebung === wenigste && Math.abs(y - mitte) < Math.abs(beste - mitte))) {
            wenigste = umgebung;
            beste = y;
        }
    }
    return beste;
}

type Flaeche = { flaeche: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

function neueFlaeche(breite: number, hoehe: number): Flaeche {
    const flaeche = document.createElement('canvas');
    flaeche.width = Math.round(breite);
    flaeche.height = Math.round(hoehe);
    const ctx = flaeche.getContext('2d');
    if (!ctx) throw new Error('Keine Zeichenfläche verfügbar');
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, flaeche.width, flaeche.height);
    return { flaeche, ctx };
}

function alsGrauBild(quelle: ImageBitmap | HTMLCanvasElement): GrauBild {
    const breite = ANALYSE_BREITE;
    const hoehe = Math.round((quelle.height * breite) / quelle.width);
    const { ctx } = neueFlaeche(breite, hoehe);
    ctx.drawImage(quelle, 0, 0, breite, hoehe);
    const rgba = ctx.getImageData(0, 0, breite, hoehe).data;
    // Der dunkelste Farbkanal: Blaue und rote Tinte ist darin so deutlich wie schwarze.
    const werte = new Uint8Array(breite * hoehe);
    for (let i = 0; i < werte.length; i++) werte[i] = Math.min(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]);
    return { breite, hoehe, werte };
}

function gedreht(bitmap: ImageBitmap, grad: number): HTMLCanvasElement {
    const bogen = (-grad * Math.PI) / 180;
    const cos = Math.abs(Math.cos(bogen)), sin = Math.abs(Math.sin(bogen));
    // Die Fläche wächst mit, sonst fielen beim Drehen die Ecken weg.
    const { flaeche, ctx } = neueFlaeche(bitmap.width * cos + bitmap.height * sin, bitmap.width * sin + bitmap.height * cos);
    ctx.translate(flaeche.width / 2, flaeche.height / 2);
    ctx.rotate(bogen);
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    return flaeche;
}

/** Dieselbe Qualität wie gerenderte PDF-Seiten (`renderSinglePage`). */
const alsJpeg = (flaeche: HTMLCanvasElement): BildDaten =>
    ({ base64: flaeche.toDataURL('image/jpeg', 0.92).split(',')[1], mimeType: 'image/jpeg' });

function teile(bitmap: ImageBitmap): BildDaten[] {
    const grad = schieflage(alsGrauBild(bitmap));
    const seite = grad === 0 ? bitmap : gedreht(bitmap, grad);
    const tinte = tinteJeZeile(alsGrauBild(seite));
    const streifen = behalteneStreifen(tinte);
    const schnitt = schnittzeile(streifen.flatMap(s => tinte.slice(s.von, s.bis)));

    // Die behaltenen Streifen am Schnitt auf zwei Bilder verteilen.
    const haelften: [Streifen[], Streifen[]] = [[], []];
    let bisher = 0;
    for (const { von, bis } of streifen) {
        const grenze = Math.min(bis, Math.max(von, von + schnitt - bisher));
        if (grenze > von) haelften[0].push({ von, bis: grenze });
        if (bis > grenze) haelften[1].push({ von: grenze, bis });
        bisher += bis - von;
    }

    const massstab = seite.height / tinte.length;
    return haelften.map(stuecke => {
        const zeilen = stuecke.map(s => ({ von: Math.round(s.von * massstab), bis: Math.round(s.bis * massstab) }));
        const { flaeche, ctx } = neueFlaeche(seite.width, zeilen.reduce((summe, z) => summe + z.bis - z.von, 0));
        let y = 0;
        for (const { von, bis } of zeilen) {
            ctx.drawImage(seite, 0, von, seite.width, bis - von, 0, y, seite.width, bis - von);
            y += bis - von;
        }
        return alsJpeg(flaeche);
    });
}

/**
 * Eine Seite als ein oder zwei Bilder, von oben nach unten.
 *
 * Unverändert bleiben kleine Bilder (Zeichnungen aus Moodle), Querformate und
 * alles, was ohne Zeichenfläche ankommt (Server, Tests).
 */
export async function teileSeite(bild: BildDaten): Promise<BildDaten[]> {
    try {
        const bitmap = await oeffneBitmap(bild);
        if (!bitmap) return [bild];
        try {
            const passtSo = bitmap.width * bitmap.height <= FLAECHE_OHNE_VERLUST || bitmap.width > bitmap.height;
            return passtSo ? [bild] : teile(bitmap);
        } finally {
            bitmap.close();
        }
    } catch (error) {
        logger.warn('[Bilderkennung] Seite nicht teilbar, lese sie ganz', { message: toErrorMessage(error) });
        return [bild];
    }
}
