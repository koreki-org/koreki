import type { BatchFile } from '../types';

/**
 * Scans in der `.koreki`-Datei — wahlweise (30.11.2026, Andreas).
 *
 * Bis dahin liess „Korrektur speichern“ alle Dateien weg; beim Oeffnen musste
 * man die Originale nachreichen („Dateien verknüpfen“). Die Schwaerzung reiste
 * schon immer als Koordinaten mit (`redactionRects`) und wird beim Nachladen
 * neu aufgetragen.
 *
 * Drei Arten:
 * - `ohne`: wie bisher.
 * - `original`: die geladenen Dateien. Beim Oeffnen haengen sie wieder an ihren
 *   Arbeiten, und der Nachlade-Lauf (`startExtraction(…, true)`) baut Vorschau
 *   und Schwaerzung neu auf.
 * - `geschwaerzt`: Fuer geschwaerzte Arbeiten die fertig geschwaerzten
 *   Seitenbilder (`redactedDataUrls`) — an das Original kommt man danach nicht
 *   mehr. Arbeiten OHNE Balken bekommen ihr Original; das sagt das Menue dazu.
 *
 * Jede Datei steht EINMAL in der Datei. Nach der Schere zeigen alle Teile eines
 * Sammel-PDFs auf dieselbe Datei (`generateSplitBatchItems`, je Teil nur ein
 * anderer `pageRange`) — je Arbeit gespeichert, stuende sie 28-mal darin.
 */
export type ScanArt = 'ohne' | 'geschwaerzt' | 'original';

interface GespeicherteDatei {
    name: string;
    typ: string;
    /** Als Data-URL (`data:…;base64,…`). */
    daten: string;
}

export interface GespeicherteScans {
    art: Exclude<ScanArt, 'ohne'>;
    dateien: GespeicherteDatei[];
    /** Je Arbeit die Indizes in `dateien` — `null`: keine Datei (z. B. geschwaerzt gespeichert). */
    zuordnung: (number[] | null)[];
}

const istGeschwaerzt = (f: BatchFile) => !!f.isRedacted && !!f.redactedDataUrls?.length;

/** Welche Dateien einer Arbeit mitgehen: geschwaerzt gespeicherte tragen ihre Seitenbilder schon selbst. */
const dateienFuer = (f: BatchFile, art: ScanArt): File[] =>
    art === 'ohne' || (art === 'geschwaerzt' && istGeschwaerzt(f)) ? [] : (f.files ?? []);

/** Felder, die nie in die Datei gehoeren — `redactedDataUrls` nur bei `geschwaerzt`. */
export function ohneBinaerdaten(art: ScanArt) {
    return (key: string, value: unknown) => {
        if (key === 'previewDataUrls' || key === 'redactedDataUrl' || key === 'file' || key === 'files') return undefined;
        if (key === 'redactedDataUrls' && art !== 'geschwaerzt') return undefined;
        return value;
    };
}

/** Data-URL-Laenge einer Datei: Base64 macht aus 3 Bytes 4 Zeichen, dazu der Vorspann. */
const alsDatenUrlLaenge = (datei: File) => Math.ceil(datei.size / 3) * 4 + 40;

function eindeutige(arbeiten: BatchFile[], art: ScanArt): File[] {
    return Array.from(new Set(arbeiten.flatMap(f => dateienFuer(f, art))));
}

export interface ScanGroessen {
    /** Bytes je Art; `null`, wenn die Art nichts beitruege (keine Dateien bzw. keine Schwaerzung). */
    ohne: number;
    original: number | null;
    geschwaerzt: number | null;
    /** Arbeiten, die bei `geschwaerzt` trotzdem im Original gespeichert werden. */
    ohneSchwaerzung: number;
}

/** Wie gross die Datei je Art wird — `ohneBytes` ist die Datei ohne Scans. */
export function scanGroessen(arbeiten: BatchFile[], ohneBytes: number): ScanGroessen {
    const original = eindeutige(arbeiten, 'original');
    const geschwaerzte = arbeiten.filter(istGeschwaerzt);
    const bilder = geschwaerzte.reduce((s, f) => s + (f.redactedDataUrls ?? []).reduce((t, u) => t + u.length, 0), 0);
    const dateien = (liste: File[]) => liste.reduce((s, d) => s + alsDatenUrlLaenge(d), 0);
    return {
        ohne: ohneBytes,
        original: original.length > 0 ? ohneBytes + dateien(original) : null,
        geschwaerzt: geschwaerzte.length > 0 ? ohneBytes + bilder + dateien(eindeutige(arbeiten, 'geschwaerzt')) : null,
        ohneSchwaerzung: arbeiten.filter(f => !istGeschwaerzt(f) && !!f.files?.length).length,
    };
}

function alsDatenUrl(datei: File): Promise<string> {
    return new Promise((fertig, fehler) => {
        const leser = new FileReader();
        leser.onload = () => fertig(String(leser.result));
        leser.onerror = () => fehler(leser.error);
        leser.readAsDataURL(datei);
    });
}

/** Die Scans fuer die Datei — `undefined` bei `ohne`. */
export async function packeScans(arbeiten: BatchFile[], art: ScanArt): Promise<GespeicherteScans | undefined> {
    if (art === 'ohne') return undefined;
    const liste = eindeutige(arbeiten, art);
    const index = new Map(liste.map((d, i) => [d, i]));
    const dateien = await Promise.all(liste.map(async d => ({ name: d.name, typ: d.type, daten: await alsDatenUrl(d) })));
    const zuordnung = arbeiten.map(f => {
        const eigene = dateienFuer(f, art);
        return eigene.length ? eigene.map(d => index.get(d) as number) : null;
    });
    return { art, dateien, zuordnung };
}

function alsDatei({ name, typ, daten }: GespeicherteDatei): File {
    const binaer = atob(daten.slice(daten.indexOf(',') + 1));
    const bytes = new Uint8Array(binaer.length);
    for (let i = 0; i < binaer.length; i++) bytes[i] = binaer.charCodeAt(i);
    return new File([bytes], name, { type: typ });
}

/**
 * Die Arbeiten einer geoeffneten Datei mit ihren gespeicherten Scans. Eine
 * Datei, die bei mehreren Arbeiten steht, wird EIN File-Objekt — wie vor dem
 * Speichern.
 */
export function mitGespeichertenScans(arbeiten: BatchFile[], scans?: GespeicherteScans): BatchFile[] {
    if (!scans?.dateien?.length || !Array.isArray(scans.zuordnung)) return arbeiten;
    const dateien = scans.dateien.map(alsDatei);
    return arbeiten.map((f, i) => {
        const nummern = scans.zuordnung[i];
        const eigene = (nummern ?? []).map(n => dateien[n]).filter(Boolean);
        return eigene.length ? { ...f, files: eigene } : f;
    });
}

/** Fehlt der Arbeit etwas fuer die Vorschau? Geschwaerzt gespeicherte haben ihre Bilder schon. */
export const fehltVorschauDatei = (f: BatchFile) => !f.files?.length && !istGeschwaerzt(f);
