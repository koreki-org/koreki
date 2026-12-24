import { diffWords, type Change } from 'diff';
import { alsModellzahl } from './zahlen';
import type { TargetGoal, CalcTraceResult, CalcTraceTemplate } from './grading/calc-trace-types';
import type { GradingGraph, GradingResult } from './grading/types';
import type { BatchFile } from '../types';

/**
 * Compares two strings and returns an array of diff objects.
 */
export function compareTexts(modelSolution: string, studentText: string): Change[] {
    if (!modelSolution || !studentText) return [];

    const cleanModel = modelSolution.trim();
    const cleanStudent = studentText.trim();

    return diffWords(cleanModel, cleanStudent);
}

/**
 * Calculates a grade suggestion based on a linear key:
 * Einschätzung = 6 - 5 * (matchPercentage / 100)
 */
export function calculateGrade(matchPercentage: number | null | undefined): string {
    // Ohne brauchbare Prozentzahl gibt es KEINE Note.
    //
    // GEFUNDEN BEIM LESEN, 19.08.2026: Der Parameter war als `number`
    // deklariert, die Aufrufstelle liest ihn aber aus einer `any`-Antwort —
    // der Compiler sah davon nichts. Und die Rechnung gab dann Auskunft, wo
    // keine war:
    //
    //     calculateGrade(undefined) -> "NaN"   (steht so im Notenfeld)
    //     calculateGrade(null)      -> "6,0"   (die SCHLECHTESTE Note)
    //
    // Der zweite Fall ist der gefaehrliche: `Math.min(100, null)` ist 0, und
    // aus "keine Angabe" wird lautlos "durchgefallen" — eine plausibel
    // aussehende Falschaussage ueber die Arbeit eines Schuelers.
    //
    // `'-'` ist der Platzhalter, den die Auswertung ohnehin schon kennt:
    // `analytics-logic` schliesst ihn per `isNaN` aus dem Notenschnitt aus,
    // und der Excel-Export schreibt ihn als Strich.
    if (!Number.isFinite(matchPercentage)) return '-';

    const p = Math.max(0, Math.min(100, matchPercentage as number));
    const grade = 6 - 5 * (p / 100);
    return grade.toFixed(1).replace('.', ',');
}

/**
 * Recalculates the total percentage from a task list.
 */
export interface Task {
    pointsObtained?: number | string;
    maxPoints?: number | string;
    name?: string;
    feedback?: string;
    /**
     * Notizzettel des Modells vor der Punktevergabe.
     *
     * Steht hier, weil die Oberflaeche das Korrekturergebnis als `Task` sieht
     * (`Analysis.tasks`), waehrend die KI-Abbildung `AITask` liefert — beide
     * beschreiben dieselben Objekte. Die uebrigen Ergebnisfelder oben
     * (`pointsObtained`, `feedback`, `confidence`, `sandboxBypassed`) stehen aus
     * demselben Grund hier.
     */
    correctionNotes?: string;
    content?: string;
    confidence?: number; // 0-1 or 0-100
    taskType?: string;
    gradingGraph?: GradingGraph;
    gradingResult?: GradingResult;
    targetGoal?: TargetGoal;
    calcTraceResult?: CalcTraceResult;
    /** Musterrechnung — Vorlage aus dem Skill-Editor oder ein TargetGoal. */
    calcTrace?: CalcTraceTemplate | TargetGoal;
    suggestGraph?: boolean;
    /**
     * Die Lehrkraft hat den Rechengraphen dieser Aufgabe abgeschaltet. Er bleibt
     * gespeichert, die Korrektur ueberspringt ihn (`layoutFuerKorrektur`).
     * Ohne Angabe gilt: an.
     */
    rechengraphAus?: boolean;
    predictedPluginDomain?: string | null;
    sandboxBypassed?: boolean;
    /**
     * Die Punkte, die die KI vorgeschlagen hat — gemerkt beim ersten Aendern durch
     * die Lehrkraft (`mitNeuenPunkten` in `kulanz.ts`). Ohne Angabe gilt
     * `pointsObtained` als Vorschlag.
     */
    kiPunkte?: number;
    /** Die Lehrkraft hat die Punkte ueber dem Vorschlag als Kulanz gekennzeichnet. */
    kulanz?: boolean;
    /**
     * Die KI hat diese Aufgabe unter einem gekuerzten oder erweiterten Namen
     * geliefert; die Zuordnung war eindeutig, soll aber angesehen werden. Gesetzt
     * von `findeKiAufgabe` in Zuordnung und Bewertung. Oder: Das Feld ist leer, und
     * die KI hat Text geliefert, der zu keiner Aufgabe passte (`nicht-zugeordnet.ts`).
     *
     * Ein eigenes Feld, damit der Hinweis weder im Schuelertext (geht an die
     * Bewertung) noch im Feedback (geht an den Schueler) landet.
     */
    zuordnungsHinweis?: string;
    /**
     * Die Hauptaufgabe, zu der diese Teilaufgabe gehört, samt ihrem Stamm — dem Text
     * zwischen Überschrift der Hauptaufgabe und erster Teilaufgabe. Siehe `lib/hauptaufgaben.ts`.
     */
    hauptaufgabe?: Hauptaufgabe;
    /**
     * Von Moodle bewertet (Multiple Choice, Kurzantwort, Zuordnung …, 07.12.2026): eine feste Aufgabe mit
     * den Punkten aus Moodle. Sie geht nie an die KI und ist in Koreki nur zu lesen. `offen`: Moodle hat
     * (noch) keine Punkte — dann fehlen `pointsObtained` und `maxPoints`, und die Frage zählt weder bei den
     * Punkten noch beim Maximum (`lib/moodle/moodle-feste-aufgaben.ts`).
     */
    vonMoodle?: { frage: string; max: number; offen?: boolean };
}

export interface Hauptaufgabe {
    name: string;
    stamm: string;
}

export function calculatePercentageFromTasks(tasks: Task[]): number {
    if (!tasks || !Array.isArray(tasks)) return 0;

    // Zaehler und Nenner umfassen DIESELBEN Aufgaben.
    //
    // GEFUNDEN BEIM LESEN, 19.08.2026: Hier stand zweimal `Number(...)`. Eine
    // Maximalpunktzahl, die sich nicht deuten laesst, machte den Nenner zu NaN,
    // die Bedingung `max > 0` falsch, und der Rueckgabewert 0 wurde ueber
    // `calculateGrade` zur Note 6,0 — waehrend die Lehrkraft gerade Punkte
    // korrigierte.
    //
    // Dieselbe Regel gilt seit dem 18.08.2026 in `parseCorrectionResult`; hier
    // fehlte sie. Deshalb wohnt `alsModellzahl` jetzt in `lib/zahlen` statt in
    // der KI-Abbildung: eine Regel, eine Stelle.
    //
    // Eine Aufgabe ohne deutbares Maximum laesst sich nicht anteilig
    // verrechnen und bleibt aus BEIDEN Summen heraus — sonst zaehlten ihre
    // Punkte mit, ihr Maximum aber nicht, und das Ergebnis stiege ueber 100 %.
    let obtained = 0;
    let max = 0;
    tasks.forEach(t => {
        const maximum = alsModellzahl(t.maxPoints, NaN);
        if (!Number.isFinite(maximum)) return;
        max += maximum;
        obtained += alsModellzahl(t.pointsObtained, 0);
    });
    return max > 0 ? (obtained / max) * 100 : 0;
}

/**
 * Simple heuristic to estimate match percentage from diff.
 */
export function getMatchPercentage(diffParts: Change[]): number {
    let matched = 0;
    let total = 0;

    diffParts.forEach(part => {
        if (!part.added && !part.removed) {
            matched += part.value.length;
        }
        if (!part.added) {
            total += part.value.length;
        }
    });

    return total > 0 ? (matched / total) * 100 : 0;
}

/**
 * Re-indexes a list of batch files to maintain "Schüler #N" naming convention.
 *
 * Bewusst generisch: die Funktion braucht nur `name` und gibt denselben Typ
 * zurueck, den sie bekommen hat. Ein fester `BatchFile[]` waere hier ein
 * Ringschluss — `BatchFile` liegt in types/index.ts, das seinerseits `Task`
 * aus dieser Datei bezieht.
 */
export function reindexBatchFiles<T extends { name?: string }>(files: T[]): T[] {
    if (!files || !Array.isArray(files)) return [];
    return files.map((file, idx) => ({
        ...file,
        name: `Schüler #${idx + 1}`
    }));
}

/**
 * Haengt neue Arbeiten an eine bestehende Liste an und meldet die Doppelgaenger.
 *
 * Bis zum 09.11.2026 ERSETZTE jeder weitere Upload die gesamte Liste. Wer eine
 * nachgereichte Arbeit hinzufuegen wollte, verlor alle anderen — ohne Rueckfrage
 * und ohne Weg zurueck, denn Schuelerdaten leben absichtlich nur im
 * Arbeitsspeicher.
 *
 * Doppelte werden am Dateinamen erkannt, auch innerhalb EINER Ablage: dieselbe
 * Datei zweimal zu greifen ist beim Ziehen leicht passiert. Eintraege ohne
 * erkennbare Kennung (weder Datei noch urspruenglicher Name) laufen immer durch
 * — lieber einer zu viel als eine stillschweigend verschluckte Arbeit.
 *
 * Die Nummerierung entsteht danach neu ueber `reindexBatchFiles`: Die Position
 * in der Liste ist die Wahrheit, nicht die Reihenfolge der Uploads.
 */
export function fuegeArbeitenHinzu<T extends { files?: File[]; originalName?: string; name?: string }>(
    vorhandene: T[],
    neue: T[]
): { liste: T[]; uebersprungen: string[] } {
    const kennung = (eintrag: T): string =>
        (eintrag.files?.[0]?.name ?? eintrag.originalName ?? '').trim().toLowerCase();

    const belegt = new Set(vorhandene.map(kennung).filter(k => k !== ''));
    const uebersprungen: string[] = [];
    const angenommen: T[] = [];

    for (const eintrag of neue) {
        const k = kennung(eintrag);
        if (k !== '' && belegt.has(k)) {
            uebersprungen.push(eintrag.files?.[0]?.name ?? eintrag.originalName ?? '');
            continue;
        }
        if (k !== '') belegt.add(k);
        angenommen.push(eintrag);
    }

    return { liste: reindexBatchFiles([...vorhandene, ...angenommen]), uebersprungen };
}

/**
 * Eine frisch hochgeladene Arbeit — eine einzelne Datei oder die gebuendelte
 * Abgabe eines Prueflings aus einem ZIP (`zip-abgaben.ts`). Eine Stelle fuer
 * beide, damit sie nicht auseinanderlaufen.
 */
export function neueArbeit(datei: File, nummer: number, originalName?: string, textBeilagen?: string): BatchFile {
    return {
        files: [datei],
        name: `Schüler #${nummer}`,
        originalName: originalName ?? datei.name.replace(/\.[^/.]+$/, ""),
        textBeilagen,
        status: 'pending',
        result: null,
        error: null,
        documentType: 'unknown',
        pageCount: 1,
        ocrDone: false,
        selected: true
    };
}

/**
 * Generates new batch items from a split operation.
 */
export function generateSplitBatchItems<T extends { name?: string; originalName?: string; pageRange?: [number, number] }>(
    /** Darf null sein — der Rumpf faengt das ab und liefert eine leere Liste. */
    originalFile: T | null,
    splits: { firstName?: string, lastName?: string, name?: string, pageCount: number }[],
    baseIdx: number
) {
    if (!originalFile || !splits) return [];

    // Ist die Arbeit selbst schon ein Teil eines Sammel-PDFs, liegen ihre Seiten
    // nicht ab 1. Bis zum 25.11.2026 begann das zweite Aufteilen trotzdem bei 1
    // und gab den neuen Teilen die Seiten vom Anfang des Stapels.
    let currentStartPage = originalFile.pageRange?.[0] ?? 1;
    return splits.map((s, idx) => {
        const defaultName = `Schüler #${baseIdx + idx + 1}`;
        
        const fName = s.firstName?.trim() || '';
        const lName = s.lastName?.trim() || '';
        const combined = `${fName} ${lName}`.trim() || s.name || '';
        const realNameProvided = combined && !/^Schüler #\d+$/.test(combined);

        const item = {
            ...originalFile,
            name: defaultName,
            originalName: realNameProvided ? combined : undefined,
            studentFirstName: fName || undefined,
            studentLastName: lName || undefined,
            status: 'pending',
            result: null,
            error: null,
            fileText: undefined,
            tasks: undefined,
            grade: undefined,
            pageCount: s.pageCount,
            pageRange: [currentStartPage, currentStartPage + s.pageCount - 1] as [number, number],
            ocrDone: false,
            selected: true,
            splitInfo: {
                originalIdx: baseIdx,
                originalName: originalFile.name,
                sourceFileName: originalFile.originalName
            }
        };
        currentStartPage += s.pageCount;
        return item;
    });
}
