/**
 * File: src/lib/privacy-utils.ts
 * Description: Industrial Privacy & Anonymization Utilities. 🏮🛡️🏛️
 * Ensures that sensitive data is handled with highest integrity across the pipeline.
 */

import { BatchFile } from '../types';

export interface OCRSource {
    buffers: string[];
    mimeType: string;
    isScanned: boolean;
}

/**
 * Herkunft eines Balkens. Steuert die Sammel-Übertragung und die Darstellung im
 * Schwärzungs-Modal — NICHT den gespeicherten Abzug: dort ist jeder Balken
 * schwarz. Ein Label im Bild würde von der Bilderkennung mit-transkribiert und
 * landete als Fremdtext in der Schülerarbeit.
 *
 * Fehlt das Feld (Bestand aus früheren Sitzungen und `.koreki`-Importen), gilt
 * der Balken als `local`.
 */
export type RedactionScope = 'shared' | 'local';

export interface RedactionRect {
    x: number;
    y: number;
    w: number;
    h: number;
    scope?: RedactionScope;
}

/** Schwärzungs-Rechtecke je Seitenindex (0-basiert innerhalb des Dokuments). */
export type RedactionRectMap = Record<number, RedactionRect[]>;

/**
 * 🏮 Rechtecke werden RELATIV zur Seitengröße gespeichert (Anteile von 0..1).
 *
 * Grund: Dieselbe Schwärzung trifft auf unterschiedlich gerenderte Fassungen
 * derselben Seite. Beim Übertragen auf andere Schülerarbeiten kommen beliebige
 * Scan-Auflösungen dazu, und Foto-Uploads (JPG/PNG) behalten ohnehin die
 * Kantenlängen der Kamera. In Pixeln gespeicherte Balken säßen dort verschoben
 * und zu klein, würden also PII freilegen statt zu decken.
 *
 * Seit dem 09.09.2026 rendern Modal und Pipeline PDFs mit demselben Faktor
 * (`SEITEN_RENDER_FAKTOR`) — vorher 2.0 gegen 2.5, was Balken rund 20 % zu klein
 * gemacht hätte. Dass die Faktoren jetzt gleich sind, ändert nichts an dieser
 * Regel: Sie schützt gegen fremde Auflösungen, nicht gegen die eigene.
 */
function isRelativeRect(r: RedactionRect): boolean {
    // Sicheres Unterscheidungsmerkmal: Der Zeichen-Handler verwirft Rechtecke
    // mit Breite oder Höhe <= 2 px. Ein in Pixeln gespeichertes Rechteck kann
    // daher niemals w <= 1 UND h <= 1 haben — ein relatives immer.
    return r.w <= 1 && r.h <= 1;
}

/**
 * Rechnet Rechtecke in den Pixelraum eines konkreten Bildes.
 * Bereits absolute (ältere, aus `.koreki`-Exporten stammende) Rechtecke bleiben
 * unverändert — gemischte Listen sind dadurch unproblematisch.
 */
export function toPixelRects(rects: RedactionRect[], width: number, height: number): RedactionRect[] {
    if (!width || !height) return rects;
    return rects.map(r => isRelativeRect(r)
        ? { ...r, x: r.x * width, y: r.y * height, w: r.w * width, h: r.h * height }
        : r
    );
}

/** Rechnet Rechtecke aus dem Pixelraum eines Bildes in relative Anteile. */
export function toRelativeRects(rects: RedactionRect[], width: number, height: number): RedactionRect[] {
    if (!width || !height) return rects;
    return rects.map(r => isRelativeRect(r)
        ? r
        : { ...r, x: r.x / width, y: r.y / height, w: r.w / width, h: r.h / height }
    );
}

/**
 * Ermittelt die Vorlage für eine Sammel-Übertragung.
 *
 * Vorrang haben ausdrücklich als `shared` markierte Balken — sie entstehen, wenn
 * beim Ziehen der Haken „Auf alle Scans übernehmen" gesetzt war. Damit lassen
 * sich gemeinsame und individuelle Schwärzungen in EINEM Durchgang ziehen, ohne
 * dass der Einzelfall bei allen landet.
 *
 * Rückfall für Bestandsdokumente ohne Markierung: die Rechtecke der ersten
 * geschwärzten Seite. Bewusst nur eine Seite — eine Vereinigung über alle Seiten
 * würde seitenspezifische Schwärzungen ungefragt auf fremde Arbeiten ausweiten.
 * Wie viele Balken die Vorlage umfasst, zeigt das Modal vor dem Anwenden an.
 */
export function buildRedactionTemplate(rects: RedactionRectMap): RedactionRect[] {
    const pages = Object.keys(rects).map(Number).sort((a, b) => a - b);

    const shared: RedactionRect[] = [];
    pages.forEach(page => {
        (rects[page] || []).forEach(rect => {
            if (rect.scope === 'shared' && !shared.some(s => isSameRect(s, rect))) {
                shared.push(rect);
            }
        });
    });
    if (shared.length > 0) return shared;

    for (const page of pages) {
        if (rects[page]?.length) {
            return rects[page].map(r => ({ ...r, scope: 'shared' as const }));
        }
    }
    return [];
}

function isSameRect(a: RedactionRect, b: RedactionRect): boolean {
    const epsilon = 0.001; // Relativer Raum: ~0.1 % der Seitenkante
    return Math.abs(a.x - b.x) < epsilon
        && Math.abs(a.y - b.y) < epsilon
        && Math.abs(a.w - b.w) < epsilon
        && Math.abs(a.h - b.h) < epsilon;
}

/**
 * Legt die Vorlage auf JEDE Seite eines Dokuments — additiv.
 *
 * 🏮 Bereits vorhandene, individuell gezogene Rechtecke bleiben erhalten: Wer
 * bei einem Schüler eine zusätzliche Stelle geschwärzt hat, verliert sie durch
 * eine spätere Sammel-Übertragung nicht. Schwärzung darf nur wachsen, nie
 * schrumpfen.
 */
export function mergeRedactionTemplate(
    existing: RedactionRectMap | undefined,
    template: RedactionRect[],
    pageCount: number
): RedactionRectMap {
    const merged: RedactionRectMap = { ...(existing || {}) };
    if (template.length === 0) return merged;

    for (let page = 0; page < Math.max(1, pageCount); page++) {
        const current = merged[page] || [];
        const additions = template.filter(t => !current.some(c => isSameRect(c, t)));
        merged[page] = [...current, ...additions];
    }
    return merged;
}

/**
 * Wird ausgeloest, wenn ein als geschwaerzt gefuehrtes Dokument keinen
 * brauchbaren Abzug hat. Der Aufrufer markiert dann genau dieses Dokument als
 * fehlerhaft — verarbeitet wird es NICHT.
 */
export class RedactionMissingError extends Error {
    constructor(grund: string) {
        super(`Geschwärztes Dokument ohne verwendbaren Abzug: ${grund}. `
            + 'Bitte die Schwärzung erneut anwenden — das Original wird nicht verarbeitet.');
        this.name = 'RedactionMissingError';
    }
}

/**
 * Resolves the atomic source for OCR processing.
 * 🏮 CRITICAL RULE: If a file is redacted, the REDACTED data MUST be prioritized
 * to ensure sensitive original data never leaves the browser.
 *
 * GEFUNDEN BEIM LESEN, 19.08.2026: Die Regel stand da, die Bauart widersprach
 * ihr. Fehlten bei einem als geschwaerzt gefuehrten Dokument die Bilder, gab
 * diese Funktion `null` zurueck — und `null` heisst beim Aufrufer nicht "brich
 * ab", sondern "nimm den Normalweg", also DAS ORIGINAL. Ein fail-open an genau
 * der Stelle, die das Gegenteil verspricht.
 *
 * Heute tritt das nicht ein: Alle drei Stellen, die `isRedacted: true` setzen,
 * legen die Bilder gleich mit dazu, und die Verarbeitungs-Pipeline setzt das
 * Kennzeichen ausdruecklich zurueck, wenn sie keinen Abzug erzeugen kann. Die
 * Zusicherung lebt also in den AUFRUFERN — und genau solche Zusicherungen
 * driften in diesem Projekt.
 *
 * Deshalb faellt die Funktion jetzt zu: Kein Abzug, keine Verarbeitung. Der
 * Aufrufer faengt den Fehler und markiert das Dokument sichtbar als
 * fehlerhaft, statt still das Ungeschwaerzte zu verschicken.
 */
export function resolveOCRSource(item: BatchFile): OCRSource | null {
    // --- CASE A: REDACTED (Anonymisierungspfad) ---
    // Bewusst VOR der Frage nach der Originaldatei (11.12.2026): Eine Korrektur,
    // die „mit geschwaerzten Scans“ gespeichert wurde, bringt beim Oeffnen nur die
    // geschwaerzten Seiten mit, keine Datei. Bis dahin gab die Funktion dann `null`
    // zurueck, und die Bilderkennung stuerzte beim Griff nach der Datei ab
    // („Cannot read properties of undefined (reading '0')“).
    if (item.isRedacted) {
        if (!item.redactedDataUrls || item.redactedDataUrls.length === 0) {
            throw new RedactionMissingError('keine geschwärzten Seitenbilder vorhanden');
        }

        // We strictly use the list of blacked-out images.
        const buffers = item.redactedDataUrls.map(url => url.split(',')[1]).filter(Boolean);

        // Auch ein TEILWEISE unbrauchbarer Abzug faellt zu. Frueher schnitt
        // `filter(Boolean)` die kaputten Seiten einfach heraus — die Texterkennung
        // lief dann ueber vier statt fuenf Seiten, ohne dass es jemand merkte.
        if (buffers.length !== item.redactedDataUrls.length) {
            throw new RedactionMissingError(
                `${item.redactedDataUrls.length - buffers.length} von ${item.redactedDataUrls.length} Seiten unlesbar`
            );
        }

        return {
            buffers,
            mimeType: 'image/jpeg',
            isScanned: true // A redacted canvas export is by definition an image/scan
        };
    }

    if (!item.files || item.files.length === 0) return null;

    // --- CASE B: ORIGINAL (Standardpfad) ---
    // If not redacted, we return null to signal that the standard file-processor
    // logic (PDF-to-Image or Image-B64) should handle it.
    // This maintains separation of concerns.
    return null;
}

/**
 * Re-applies redaction rectangles to preview images.
 * Used when restoring physical PDFs from a .koreki export where only coordinates are saved.
 */
export async function applyRedactionsToPreviews(
    previewUrls: string[],
    redactionRects: RedactionRectMap
): Promise<string[]> {
    const results: string[] = [];

    for (let i = 0; i < previewUrls.length; i++) {
        const url = previewUrls[i];
        const relativeRects = redactionRects[i] || [];

        if (relativeRects.length === 0) {
            results.push(url);
            continue;
        }

        const img = new Image();
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = url;
        });

        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        
        // NIEMALS die ungeschwaerzte Seite ausliefern.
        //
        // GEFUNDEN BEIM LESEN, 19.08.2026: Hier stand `results.push(url)` —
        // also das ORIGINAL. Diese Liste wird zu `redactedDataUrls` und geht an
        // den KI-Anbieter, waehrend das Dokument als geschwaerzt gilt und in
        // der Liste eine gruene Kennzeichnung traegt. Eine Seite, die sich
        // nicht schwaerzen liess, wurde damit im Klartext verschickt.
        //
        // Es trifft nur Seiten, fuer die es ueberhaupt Balken gibt — Seiten
        // ohne Schwaerzung gehen weiter unveraendert durch (oben abgehandelt).
        //
        // Selten, aber nicht theoretisch: `getContext('2d')` scheitert unter
        // Speicherdruck, und mehrseitige Scans belegen als Bitmaps ein
        // Vielfaches ihrer Dateigröße.
        if (!ctx) {
            throw new RedactionMissingError(
                `Seite ${i + 1} konnte nicht geschwärzt werden (keine Zeichenfläche verfügbar)`
            );
        }

        ctx.drawImage(img, 0, 0);
        ctx.fillStyle = '#0f172a'; // Slate-900 / Black
        // Relativ gespeicherte Rechtecke auf die Auflösung DIESES Vorschaubildes
        // hochrechnen — bei Foto-Uploads und Sammel-Übertragungen ist sie eine
        // ganz andere als die, gegen die der Balken gezogen wurde.
        toPixelRects(relativeRects, img.width, img.height).forEach(r => {
            ctx.fillRect(r.x, r.y, r.w, r.h);
        });

        results.push(canvas.toDataURL('image/jpeg', 0.9));
    }
    
    return results;
}

/**
 * Legt einen frisch gezogenen Balken auf JEDES Blatt derselben Arbeit.
 *
 * Grund (24.10.2026): Ein Balken galt bis dahin nur für das Blatt, auf dem er
 * gezogen wurde. Wer die Kopfzeile auf Blatt 1 schwärzte, schickte die Blätter
 * 2–4 ungeschwärzt an die Texterkennung — und die Arbeit trug trotzdem die
 * Kennzeichnung „geschwärzt“. Bei nur einer Arbeit im Stapel gab es nicht
 * einmal den Haken, der das verhindert hätte.
 *
 * Der Balken wird über relative Anteile umgerechnet, weil Blätter derselben
 * Arbeit unterschiedlich groß sein können (eingescannte Beiblätter im Querformat).
 */
export function verteileAufAlleBlaetter(
    vorher: Record<number, RedactionRect[]>,
    balken: RedactionRect,
    quellBlatt: number,
    groessen: Record<number, { width: number; height: number }>
): Record<number, RedactionRect[]> {
    const quelle = groessen[quellBlatt];
    if (!quelle) return { ...vorher, [quellBlatt]: [...(vorher[quellBlatt] || []), balken] };
    const [relativ] = toRelativeRects([balken], quelle.width, quelle.height);
    const neu: Record<number, RedactionRect[]> = { ...vorher };
    for (const blatt of Object.keys(groessen).map(Number)) {
        const [pixel] = toPixelRects([relativ], groessen[blatt].width, groessen[blatt].height);
        neu[blatt] = [...(neu[blatt] || []), blatt === quellBlatt ? balken : pixel];
    }
    return neu;
}

/**
 * Die Blätter einer als geschwärzt geführten Arbeit, auf denen KEIN Balken liegt
 * (1-basiert, für die Anzeige). Leer bei nicht geschwärzten Arbeiten — die fängt
 * schon `istVollstaendigGeschwaerzt` ab.
 */
export function blaetterOhneSchwaerzung(item: BatchFile): number[] {
    if (!item.isRedacted) return [];
    const anzahl = item.redactedDataUrls?.length || item.pageCount || 1;
    const fehlend: number[] = [];
    for (let blatt = 0; blatt < anzahl; blatt++) {
        if (!(item.redactionRects?.[blatt]?.length)) fehlend.push(blatt + 1);
    }
    return fehlend;
}

/**
 * Ein Scan gilt nur dann als geschwärzt, wenn JEDES Blatt einen Balken trägt.
 * Die eine Stelle, an der das entschieden wird — für den Zähler der Warnung vor
 * dem Korrigieren und für den Knopf, der die erste betroffene Arbeit öffnet.
 */
export function istVollstaendigGeschwaerzt(item: BatchFile): boolean {
    if (item.documentType !== 'scanned') return true;
    return !!item.isRedacted && blaetterOhneSchwaerzung(item).length === 0;
}
