import type { AppSettings, BatchFile } from '@/types';
import type { alsAnfrageModus } from '@/lib/ai/app-mode';
import { erkenneBilder } from '@/lib/ai/extraction-logic';
import { isAbortError, toErrorMessage } from '@/lib/error-message';
import { offeneZeichnungen, setzeGeleseneEin, zeichnungAlsPng } from '@/lib/moodle/moodle-zeichnung';

export interface NurTextKontext {
    appMode: ReturnType<typeof alsAnfrageModus>;
    settings: AppSettings;
    isComplex: boolean;
    /** `internalProcessMapping` der Pipeline: ordnet Text den Aufgaben zu. */
    mapping: (index: number, text: string, pageCount: number, costMultiplier: number, sourceMetadata: Partial<BatchFile>, signal?: AbortSignal) => Promise<void>;
    setBatchFiles: React.Dispatch<React.SetStateAction<BatchFile[]>>;
}

/**
 * Eine Arbeit ohne Datei, nur mit Text — heute die aus Moodle (06.12.2026).
 *
 * Erst die Zeichnungen lesen (`lib/moodle/moodle-zeichnung`), dann zuordnen, sofern die Aufgaben nicht
 * schon feststehen. Gelesen wird über denselben Weg wie ein geschwärzter Scan (`erkenneBilder`): Eine
 * Zeichnung ist eine Seite. Die Bilder bleiben als Vorschau an der Arbeit — in der Prüfansicht steht so
 * das Original neben dem gelesenen Text.
 *
 * Scheitert das Lesen, zeigt die Arbeit den Fehler, wie beim Scan; die übrigen laufen weiter.
 */
export async function verarbeiteNurText(index: number, arbeit: BatchFile, signal: AbortSignal, ctx: NurTextKontext): Promise<void> {
    let aktuell = arbeit;
    let bilder: Partial<BatchFile> = {};
    const offen = offeneZeichnungen(arbeit);
    if (offen.length > 0) {
        try {
            const buffers = await Promise.all(offen.map(z => zeichnungAlsPng(z.svg)));
            const res = await erkenneBilder({ buffers, mimeType: 'image/png', isScanned: true },
                { appMode: ctx.appMode, settings: ctx.settings, isComplex: ctx.isComplex, signal });
            if (signal.aborted) return;
            bilder = { previewDataUrls: res.previewDataUrls, seitenTexte: res.seitenTexte, unvollstaendigeSeiten: res.unvollstaendigeSeiten, pageCount: offen.length };
            aktuell = { ...arbeit, ...setzeGeleseneEin(arbeit, new Map(offen.map((z, i) => [z.slot, res.seitenTexte?.[i] ?? '']))) };
        } catch (err) {
            if (isAbortError(err) || signal.aborted) return;
            const error = toErrorMessage(err, 'Die Zeichnung ließ sich nicht lesen. Bitte erneut versuchen.');
            ctx.setBatchFiles(prev => prev.map((f, i) => (i === index ? { ...f, status: 'error', error } : f)));
            return;
        }
        if (aktuell.tasks?.length) {
            const { tasks, fileText } = aktuell;
            ctx.setBatchFiles(prev => prev.map((f, i) => (i === index ? { ...f, ...bilder, tasks, fileText, ocrDone: true } : f)));
            return;
        }
    }
    if (!aktuell.tasks?.length && aktuell.fileText) await ctx.mapping(index, aktuell.fileText, 1, 1, bilder, signal);
}
