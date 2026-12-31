import type { BatchFile } from '../types';
import { fehltVermutlichText } from './nicht-zugeordnet';

/**
 * Gelesen, aber vermutlich unvollstaendig (31.12.2026).
 *
 * Im Ablauf „Automatisch“ sieht niemand den erkannten Text vor der Korrektur. Fehlt
 * dort erkennbar etwas, waere der Vorschlag „0 Punkte“ fuer eine Antwort, die auf dem
 * Blatt steht. Solche Arbeiten korrigiert Koreki nicht von allein, sie warten.
 *
 * Nur die zwei Faelle, in denen Text FEHLT. Einzelne unsichere Woerter „(?)“ halten
 * nicht auf: Die gibt es in fast jeder Handschrift, und die Lehrkraft sieht sie am
 * Ende neben dem Scan.
 */
export const wartetAufLehrkraft = (arbeit: BatchFile | undefined): boolean =>
    !!arbeit && arbeit.status === 'pending' && !!arbeit.ocrDone
    && (!!arbeit.unvollstaendigeSeiten?.length || !!arbeit.tasks?.some(fehltVermutlichText));

/** Ein Scan ohne erkannten Text. Digitale Arbeiten haben ihren Text aus der Datei. */
export const istUngelesenerScan = (arbeit: BatchFile): boolean => arbeit.documentType === 'scanned' && !arbeit.ocrDone;
