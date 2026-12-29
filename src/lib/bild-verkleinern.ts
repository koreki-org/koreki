/**
 * Bilder für die Bilderkennung auf Seitengröße bringen.
 * 🖼️
 *
 * ANLASS (20.10.2026). Ein Handyfoto (2304 × 3264) brach die Bilderkennung auf
 * lokalem Ollama ab: Der Bild-Encoder forderte 17,2 GB Grafikspeicher in einem
 * Block an, bei 1600 × 2267 noch 13,4 GB. Gemessen auf 2 × RTX 4000 SFF Ada
 * (20 GB) mit `qwen3.6:35b` UND `qwen3.8` — beide Modelle gleich. Bei
 * 1190 × 1686 lief es mit beiden durch.
 *
 * Seit dem 17.12.2026 rendert Koreki PDF-Seiten mit `SEITEN_RENDER_FAKTOR` 4
 * (A4 ≈ 2381 × 3368). Auf demselben Server liefen Qwen 3.8, Qwen 4 und Gemma 4
 * damit 65 Seiten ohne Speicherfehler — das Ollama von heute braucht offenbar
 * weniger als das vom Oktober. Die Grenze bleibt trotzdem die Länge einer
 * gerenderten Seite: Ein Foto darf so groß sein wie eine PDF-Seite, nicht größer.
 *
 * Bewusst NUR für Ollama: Mistral und OpenAI-kompatible Anbieter haben diese
 * Grenze nicht.
 *
 * NEUVERSUCH (17.12.2026). Fährt sich die Bilderkennung auf einer Seite fest,
 * liest Koreki sie mit der Seitengröße von früher (Faktor 2) neu. Gemessen an der
 * einzigen Seite, auf der sich Qwen 4 bei Faktor 4 festfuhr, je 20 Startwerte bei
 * Temperatur 0.3: groß 7 von 20 wieder festgefahren, klein 0 von 20.
 */
import { SEITEN_RENDER_FAKTOR } from './file-utils';

/** Lange Seite eines A4-Blatts in PDF-Punkten (297 mm). */
const A4_HOEHE_PUNKTE = 841.89;

/** Längste erlaubte Bildkante für die lokale Bilderkennung, in Pixeln. */
export const MAX_BILDKANTE_LOKAL = Math.round(A4_HOEHE_PUNKTE * SEITEN_RENDER_FAKTOR);

/** Renderfaktor bis zum 16.12.2026 — die Größe für den Neuversuch einer festgefahrenen Seite. */
const NEUVERSUCH_FAKTOR = 2;

/** Längste Bildkante beim Neuversuch, in Pixeln. */
export const MAX_BILDKANTE_NEUVERSUCH = Math.round(A4_HOEHE_PUNKTE * NEUVERSUCH_FAKTOR);

/** Zielgröße unter Erhalt des Seitenverhältnisses — `null`, wenn das Bild schon passt. */
export function zielGroesse(breite: number, hoehe: number, maxKante: number = MAX_BILDKANTE_LOKAL): { breite: number; hoehe: number } | null {
    const laengste = Math.max(breite, hoehe);
    if (laengste <= maxKante) return null;
    const faktor = maxKante / laengste;
    return { breite: Math.round(breite * faktor), hoehe: Math.round(hoehe * faktor) };
}

export interface BildDaten {
    base64: string;
    mimeType: string;
}

/** Öffnet ein Bild zum Zeichnen — `null` ohne Canvas (Server, Tests). Der Aufrufer schließt es. */
export async function oeffneBitmap(bild: BildDaten): Promise<ImageBitmap | null> {
    if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return null;

    // Bewusst OHNE `fetch('data:…')`: Die Content-Security-Policy erlaubt in
    // `connect-src` keine data:-Adressen (src/middleware.ts). Der Abruf scheiterte
    // im Browser mit „Failed to fetch", bevor eine Anfrage den Server erreichte —
    // gemessen am 20.10.2026 im ersten Versuch dieser Datei.
    const bytes = Uint8Array.from(atob(bild.base64), zeichen => zeichen.charCodeAt(0));
    return createImageBitmap(new Blob([bytes], { type: bild.mimeType }));
}

/**
 * Verkleinert ein Bild auf `maxKante`. Passt es schon, kommt es unverändert
 * zurück. Ohne Canvas (Server, Tests) ebenfalls unverändert — die Bilderkennung
 * wird im Browser bzw. in der Desktop-App vorbereitet.
 */
async function verkleinere(bild: BildDaten, maxKante: number): Promise<BildDaten> {
    const bitmap = await oeffneBitmap(bild);
    if (!bitmap) return bild;
    try {
        const ziel = zielGroesse(bitmap.width, bitmap.height, maxKante);
        if (!ziel) return bild;

        const canvas = document.createElement('canvas');
        canvas.width = ziel.breite;
        canvas.height = ziel.hoehe;
        const ctx = canvas.getContext('2d');
        if (!ctx) return bild;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, ziel.breite, ziel.hoehe);

        // Dieselbe Qualität wie gerenderte PDF-Seiten (`renderSinglePage`).
        return { base64: canvas.toDataURL('image/jpeg', 0.92).split(',')[1], mimeType: 'image/jpeg' };
    } finally {
        bitmap.close();
    }
}

/** Auf `MAX_BILDKANTE_LOKAL` — vor jedem Bild an lokales Ollama. */
export const verkleinereFuerLokaleBilderkennung = (bild: BildDaten): Promise<BildDaten> =>
    verkleinere(bild, MAX_BILDKANTE_LOKAL);

/** Auf `MAX_BILDKANTE_NEUVERSUCH` — für den zweiten Leseversuch einer festgefahrenen Seite, bei jedem Anbieter. */
export const verkleinereFuerNeuversuch = (bild: BildDaten): Promise<BildDaten> =>
    verkleinere(bild, MAX_BILDKANTE_NEUVERSUCH);
