import type { BatchFile } from '@/types';

/**
 * Steht neben dem erkannten Text ein Bild der Arbeit, an dem die Lehrkraft das Gelesene prüft?
 *
 * Bei Scans immer. Bei Moodle-Arbeiten, sobald eine Zeichnung gelesen wurde (06.12.2026): Dann liegt sie als
 * Vorschaubild an der Arbeit (`hooks/file-processor/moodle-nur-text`). Mehr als die Anzeige teilt eine
 * Moodle-Arbeit mit einem Scan nicht — Schwärzen und erneutes Erkennen brauchen die Datei, und die gibt es nicht.
 */
export const zeigtBildNebenText = (item: BatchFile): boolean =>
    item.documentType === 'scanned' || (!!item.moodle && !!item.previewDataUrls?.length);
