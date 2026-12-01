import { extractTextFromFile, renderSinglePage, toBase64, SEITEN_RENDER_FAKTOR } from '../file-utils';
import { performOCRRequest } from '../ai-logic';
import { performOCRSeiten } from './ocr-orchestrator';
import { promisePool } from '../ai/promise-pool';
import * as pdfjsLib from 'pdfjs-dist';
import { verkleinereFuerLokaleBilderkennung } from '../bild-verkleinern';
import { istTextDatei } from '../upload-dateiarten';

export interface OCRResult {
    text: string;
    pageCount: number;
    documentType: 'typed' | 'scanned' | 'unknown';
    previewDataUrls?: string[];
    /** Erkannter Text je Scan-Seite — nur bei Scans (`lib/seite-fuer-aufgabe`). */
    seitenTexte?: string[];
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

    // Lokales Ollama: Bilder auf Seitengroesse — sonst reicht der Grafikspeicher
    // des Bild-Encoders nicht (siehe ../bild-verkleinern). PDF-Seiten haben diese
    // Groesse bereits; Fotos, Scans und ihre geschwaerzten Abzuege nicht.
    const lokal = settings?.provider === 'ollama';

    // --- CASE 0: Privacy / Source Override ---
    if (sourceOverride) {
        const quelle = lokal
            ? await Promise.all(sourceOverride.buffers.map(b => verkleinereFuerLokaleBilderkennung({ base64: b, mimeType: sourceOverride.mimeType })))
            : sourceOverride.buffers.map(b => ({ base64: b, mimeType: sourceOverride.mimeType }));
        const seitenTexte = await performOCRSeiten(
            quelle.map(q => q.base64),
            quelle[0]?.mimeType ?? sourceOverride.mimeType, 
            false, 
            appMode, 
            settings, 
            sourceOverride.isScanned,
            sourceOverride.buffers.length,
            isComplex,
            signal
        );
        return {
            text: seitenTexte.join('\n\n'),
            seitenTexte,
            pageCount: sourceOverride.buffers.length,
            documentType: sourceOverride.isScanned ? 'scanned' : 'typed',
            previewDataUrls: sourceOverride.buffers.map(b => `data:${sourceOverride.mimeType};base64,${b}`)
        };
    }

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
        let fertigeSeiten = 0;
        onSeite?.(0, pageCount);

        // 🚀 INDUSTRIAL PIPELINING: Render Page -> OCR immediately
        const textResults = await promisePool(pageIndices, 1, async (pageNum, idx) => {
            if (idx > 0) {
                await new Promise(r => setTimeout(r, 1000));
            }
            const buffer = await renderSinglePage(pdf, pageNum, SEITEN_RENDER_FAKTOR);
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

        return {
            text: textResults.join('\n\n'),
            seitenTexte: textResults,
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
    return {
        text,
        seitenTexte: [text],
        pageCount: 1,
        documentType: 'scanned',
        previewDataUrls: [`data:${file.type};base64,${base64}`]
    };
}
