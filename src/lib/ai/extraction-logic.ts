import { extractTextFromFile, renderSinglePage, toBase64, SEITEN_RENDER_FAKTOR } from '../file-utils';
import { performOCRRequest } from '../ai-logic';
import { performOCRSeiten } from './ocr-orchestrator';
import { promisePool } from '../ai/promise-pool';
import * as pdfjsLib from 'pdfjs-dist';
import { verkleinereFuerLokaleBilderkennung, verkleinereFuerNeuversuch, type BildDaten } from '../bild-verkleinern';
import { istTextDatei } from '../upload-dateiarten';
import { istFestgefahren, kuerzeSchleife } from '../ocr-schleife';

export interface OCRResult {
    text: string;
    pageCount: number;
    documentType: 'typed' | 'scanned' | 'unknown';
    previewDataUrls?: string[];
    /** Erkannter Text je Scan-Seite — nur bei Scans (`lib/seite-fuer-aufgabe`). */
    seitenTexte?: string[];
    /** Seiten (ab 0), auf denen sich die Bilderkennung auch beim zweiten Versuch festfuhr. */
    unvollstaendigeSeiten?: number[];
}

/**
 * Festgefahrene Seiten einmal neu lesen, den Rest der Wiederholung kuerzen und
 * melden, was kaputt bleibt (`lib/ocr-schleife`, 01.12.2026).
 *
 * Der Neuversuch bekommt das Bild in der kleineren Seitengroesse von frueher
 * (17.12.2026, `verkleinereFuerNeuversuch`): Gross fuhr sich dieselbe Seite in
 * 7 von 20 Neuversuchen wieder fest, klein in keinem.
 */
async function mitSchleifenPruefung(
    seiten: string[],
    bilder: BildDaten[],
    nochmal: (bild: BildDaten) => Promise<string>
): Promise<Pick<OCRResult, 'text' | 'seitenTexte' | 'unvollstaendigeSeiten'>> {
    const gelesen = [...seiten];
    for (let i = 0; i < gelesen.length; i++) {
        if (istFestgefahren(gelesen[i])) gelesen[i] = await nochmal(await verkleinereFuerNeuversuch(bilder[i]));
    }
    const kaputt = gelesen.map((t, i) => (istFestgefahren(t) ? i : -1)).filter(i => i >= 0);
    const seitenTexte = gelesen.map(kuerzeSchleife);
    return {
        text: seitenTexte.join('\n\n'),
        seitenTexte,
        unvollstaendigeSeiten: kaputt.length > 0 ? kaputt : undefined
    };
}

/**
 * Einstellungen fuer den zweiten Versuch: ein anderer Startwert, sonst kaeme dieselbe
 * Schleife noch einmal. Bei Temperatur 0 wirkt ein Startwert nicht (13.12.2026: keine von 4
 * Seiten gerettet), deshalb zusaetzlich mindestens 0.3.
 */
export const fuerZweitenVersuch = <T extends { visionTemperature?: number }>(settings: T): T & { visionFehlversuche: number } =>
    ({ ...settings, visionTemperature: Math.max(settings?.visionTemperature ?? 0, 0.3), visionFehlversuche: 1 });

/**
 * Fertige Bilder lesen — ohne Datei: geschwärzte Abzüge und Zeichnungen aus Moodle (`lib/moodle/moodle-zeichnung`).
 * Ein Bild = eine Seite; festgefahrene Seiten werden einmal neu gelesen.
 */
export async function erkenneBilder(
    bilder: { buffers: string[]; mimeType: string; isScanned: boolean },
    { appMode, settings, isComplex, signal }: { appMode: Parameters<typeof performOCRSeiten>[3]; settings: Parameters<typeof performOCRSeiten>[4]; isComplex?: boolean; signal?: AbortSignal }
): Promise<OCRResult> {
    // Lokales Ollama: Bilder auf Seitengroesse — sonst reicht der Grafikspeicher
    // des Bild-Encoders nicht (siehe ../bild-verkleinern).
    const quelle = settings?.provider === 'ollama'
        ? await Promise.all(bilder.buffers.map(b => verkleinereFuerLokaleBilderkennung({ base64: b, mimeType: bilder.mimeType })))
        : bilder.buffers.map(b => ({ base64: b, mimeType: bilder.mimeType }));
    const seitenTexte = await performOCRSeiten(
        quelle.map(q => q.base64), quelle[0]?.mimeType ?? bilder.mimeType, false, appMode, settings,
        bilder.isScanned, bilder.buffers.length, isComplex, signal
    );
    const geprueft = await mitSchleifenPruefung(seitenTexte, quelle, bild => performOCRRequest(
        [bild.base64], bild.mimeType, false, appMode, fuerZweitenVersuch(settings),
        bilder.isScanned, 1, isComplex, signal
    ));
    return {
        ...geprueft,
        pageCount: bilder.buffers.length,
        documentType: bilder.isScanned ? 'scanned' : 'typed',
        previewDataUrls: bilder.buffers.map(b => `data:${bilder.mimeType};base64,${b}`)
    };
}

/**
 * Industrial Document Extraction Strategy (Logic in Lib)
 * Decides between Browser-Native Extraction (Typed) and Parallel Image OCR (Scan).
 */
export async function runExtractionStrategy(
    file: File,
    options: {
        isScan: boolean;
        needsPreview: boolean;
        appMode: any;
        settings: any;
        pageRange?: [number, number];
        sourceOverride?: { buffers: string[], mimeType: string, isScanned: boolean };
        isComplex?: boolean;
        signal?: AbortSignal;
        /** Nur gescannte PDFs werden Seite fuer Seite erkannt — nur dort meldet sich das. */
        onSeite?: (fertig: number, gesamt: number) => void;
    }
): Promise<OCRResult> {
    const { isScan, needsPreview, appMode, settings, pageRange, sourceOverride, isComplex, signal, onSeite } = options;

    // Lokales Ollama: Bilder hoechstens so gross wie eine gerenderte PDF-Seite
    // (siehe ../bild-verkleinern). PDF-Seiten haben diese Groesse bereits; Fotos
    // und Scans koennen groesser sein.
    const lokal = settings?.provider === 'ollama';

    // --- CASE 0: Privacy / Source Override ---
    if (sourceOverride) return erkenneBilder(sourceOverride, { appMode, settings, isComplex, signal });

    // --- CASE A: Digital Documents (Non-Scanned) ---
    // Reiner Text ist nie ein Scan, auch wenn im Dialog „Scan" gewaehlt wurde:
    // Sonst ginge die Textdatei als Bild an die Texterkennung.
    if (!isScan || istTextDatei(file)) {
        const res = await extractTextFromFile(file, false, pageRange, { skipPreview: !needsPreview });
        return {
            text: res.text,
            pageCount: res.pageCount,
            documentType: res.documentType,
            previewDataUrls: res.previewDataUrls
        };
    }

    // --- CASE B: Scanned PDF (Pipelined) ---
    if (file.type === 'application/pdf') {
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, verbosity: 0 }).promise;
        const numPages = pdf.numPages;
        const startPage = pageRange ? pageRange[0] : 1;
        const endPage = pageRange ? pageRange[1] : numPages;

        const pageIndices: number[] = [];
        for (let i = startPage; i <= endPage; i++) pageIndices.push(i);

        const pageCount = pageIndices.length;
        const previewDataUrls: string[] = [];
        const gerendert: string[] = [];
        let fertigeSeiten = 0;
        onSeite?.(0, pageCount);

        // 🚀 INDUSTRIAL PIPELINING: Render Page -> OCR immediately
        const textResults = await promisePool(pageIndices, 1, async (pageNum, idx) => {
            if (idx > 0) {
                await new Promise(r => setTimeout(r, 1000));
            }
            const buffer = await renderSinglePage(pdf, pageNum, SEITEN_RENDER_FAKTOR);
            gerendert[idx] = buffer;
            if (needsPreview) {
                previewDataUrls[idx] = `data:image/jpeg;base64,${buffer}`;
            }
            const seitenText = await performOCRRequest(
                [buffer], 
                'image/jpeg', 
                true, 
                appMode, 
                settings, 
                true, 
                1,
                isComplex,
                signal
            );
            onSeite?.(++fertigeSeiten, pageCount);
            return seitenText;
        });

        const geprueft = await mitSchleifenPruefung(
            textResults,
            gerendert.map(base64 => ({ base64, mimeType: 'image/jpeg' })),
            bild => performOCRRequest([bild.base64], bild.mimeType, true, appMode, fuerZweitenVersuch(settings), true, 1, isComplex, signal)
        );
        return {
            ...geprueft,
            pageCount,
            documentType: 'scanned',
            previewDataUrls: needsPreview ? previewDataUrls : undefined
        };
    }

    // --- CASE C: Direct Image Files ---
    const base64 = await toBase64(file);
    const bild = lokal
        ? await verkleinereFuerLokaleBilderkennung({ base64, mimeType: file.type })
        : { base64, mimeType: file.type };
    const text = await performOCRRequest(
        [bild.base64], 
        bild.mimeType, 
        true, 
        appMode, 
        settings, 
        true, 
        1,
        isComplex,
        signal
    );
    const geprueft = await mitSchleifenPruefung([text], [bild], klein => performOCRRequest(
        [klein.base64], klein.mimeType, true, appMode, fuerZweitenVersuch(settings), true, 1, isComplex, signal
    ));
    return {
        ...geprueft,
        pageCount: 1,
        documentType: 'scanned',
        previewDataUrls: [`data:${file.type};base64,${base64}`]
    };
}
