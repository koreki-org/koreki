import type { BatchFile } from '@/types';
import { resolveOCRSource } from '../privacy-utils';
import { runExtractionStrategy, erkenneBilder, type OCRResult } from './extraction-logic';

/**
 * Die Bilderkennung EINER Arbeit — der gemeinsame Einstieg fuer „Bilderkennung“
 * im Stapel und fuer eine einzelne Arbeit (`useOcrActions`).
 *
 * ANLASS (11.12.2026): Eine Korrektur, die „mit geschwaerzten Scans“ gespeichert
 * und wieder geoeffnet wurde, hat keine Originaldatei mehr, nur die geschwaerzten
 * Seiten. Beide Wege griffen trotzdem zuerst nach der Datei: Der Stapel stuerzte
 * mit „Cannot read properties of undefined (reading '0')“ ab, die einzelne Arbeit
 * brach ohne jede Meldung ab.
 *
 * Reihenfolge: geschwaerzte Seiten vor der Datei (`resolveOCRSource` — das
 * Original verlaesst das Geraet nie, wenn geschwaerzt wurde), dann die Datei.
 * Fehlt beides, gibt es eine Meldung, die sagt, was zu tun ist.
 */
export class ScanFehltError extends Error {
    constructor() {
        super('Scan fehlt — lade ihn über „Dateien verknüpfen“ nach und starte die Bilderkennung erneut.');
        this.name = 'ScanFehltError';
    }
}

type Optionen = Omit<Parameters<typeof runExtractionStrategy>[1], 'isScan' | 'needsPreview' | 'pageRange' | 'sourceOverride'>;

export async function erkenneArbeit(arbeit: BatchFile, optionen: Optionen): Promise<OCRResult> {
    const geschwaerzt = resolveOCRSource(arbeit);
    if (geschwaerzt) return erkenneBilder(geschwaerzt, optionen);

    const datei = arbeit.files?.[0];
    if (!datei) throw new ScanFehltError();
    return runExtractionStrategy(datei, {
        ...optionen,
        isScan: arbeit.documentType === 'scanned',
        needsPreview: true, // fuer das Aufteilen und die Anzeige
        pageRange: arbeit.pageRange
    });
}
