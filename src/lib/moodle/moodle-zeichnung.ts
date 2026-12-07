import type { BatchFile } from '@/types';

/**
 * Zeichenfragen aus Moodle (06.12.2026): Die Antwort ist eine Zeichnung (SVG aus `qtype_drawing`), oft
 * Handschrift mit dem Stift. Koreki liest sie wie einen Scan — als Bild durch die Bilderkennung — und setzt
 * den Text in die Aufgabe ein. Bis dahin steht dort ein Platzhalter; an ihm erkennt Koreki, was noch fehlt.
 *
 * Gelesen wird direkt nach dem Holen (`hooks/file-processor/moodle-nur-text`), wie die Zuordnung der
 * Moodle-Arbeiten auch: Die Lehrkraft sieht den gelesenen Text, bevor sie korrigiert.
 */

/** Was die Zuordnung in ein leeres Feld schreibt — hier dasselbe, damit die Prüfansicht es gleich behandelt. */
export const UNBEANTWORTET = '[unbeantwortet]';

/** Steht in der Aufgabe, bis die Zeichnung gelesen ist. Je Frage eindeutig, damit genau sie ersetzt wird. */
export const zeichnungPlatzhalter = (slot: number): string => `[Zeichnung aus Moodle, Frage ${slot}: wird gelesen]`;

const texteDer = (arbeit: BatchFile): string[] => [arbeit.fileText ?? '', ...(arbeit.tasks ?? []).map(t => t.content ?? '')];

/** Die Zeichnungen, deren Platzhalter noch irgendwo steht — in Reihenfolge der Fragen. */
export function offeneZeichnungen(arbeit: BatchFile): { slot: number; svg: string }[] {
    const texte = texteDer(arbeit);
    return (arbeit.moodle?.slots ?? []).flatMap(s =>
        s.zeichnung && texte.some(t => t.includes(zeichnungPlatzhalter(s.slot))) ? [{ slot: s.slot, svg: s.zeichnung }] : []);
}

/**
 * Setzt den gelesenen Text an die Stelle der Platzhalter — in den Aufgaben UND im Gesamttext, damit beide
 * dasselbe sagen. Leer gelesen heißt unbeantwortet. Ersetzt wird per `split`/`join`: Gelesener Text ist
 * Schülertext, und im Ersatztext von `replace` hätten `$&` und Verwandte Sonderbedeutung.
 */
export function setzeGeleseneEin(arbeit: BatchFile, gelesen: Map<number, string>): Pick<BatchFile, 'tasks' | 'fileText'> {
    const ersetze = (text: string): string => {
        let ergebnis = text;
        gelesen.forEach((inhalt, slot) => { ergebnis = ergebnis.split(zeichnungPlatzhalter(slot)).join(inhalt.trim() || UNBEANTWORTET); });
        return ergebnis;
    };
    return {
        fileText: arbeit.fileText === undefined ? undefined : ersetze(arbeit.fileText),
        tasks: arbeit.tasks?.map(t => ({ ...t, content: ersetze(t.content ?? '') })),
    };
}

/** Längere Seite des Bildes: genug Auflösung für die Bilderkennung, die Striche sind Vektoren. */
const ZIEL_PIXEL = 1600;

/**
 * SVG → PNG (base64, ohne `data:`-Kopf), im Browser über ein Canvas — im Desktop gibt es keinen Server.
 * Weißer Grund, denn die Zeichnung selbst ist durchsichtig. Das SVG läuft als Bild, also ohne Skript.
 */
export async function zeichnungAlsPng(svg: string): Promise<string> {
    const bild = new Image();
    bild.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await bild.decode();
    const breite = bild.naturalWidth || 800;
    const hoehe = bild.naturalHeight || 600;
    const faktor = Math.min(2, ZIEL_PIXEL / Math.max(breite, hoehe));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(breite * faktor);
    canvas.height = Math.round(hoehe * faktor);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Die Zeichnung ließ sich nicht in ein Bild umwandeln.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bild, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
}
