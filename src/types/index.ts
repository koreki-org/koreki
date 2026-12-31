import { Task } from '../lib/logic';
import { Analysis } from '../lib/excel';
import type { PromptLibraryEntry, PromptMetadata } from '../lib/ai/prompt-library';
import type { GradingGraph } from '../lib/grading/types';
import type { TargetGoal, CalcTraceTemplate } from '../lib/grading/calc-trace-types';

export interface AiStatus {
    ocrCost: number;
    correctionCost: number;
    ocrBudget: number;
    correctionBudget: number;
    ocrBrakeActive: boolean;
    correctionBrakeActive: boolean;
    message: string | null;
}

/**
 * Ein selbst angelegter Bewertungs-Skill. Die Felder standen vorher nur in der
 * Index-Signatur — `skill.category` war `any`, obwohl sechsmal gelesen. Die
 * Signatur bleibt fuer Felder aus importierten Dateien.
 */
export interface CustomSkillDefinition {
    metadata?: PromptMetadata;
    promptSnippet?: string;
    prompt?: string; // aeltere Schreibweise aus importierten Dateien
    id?: string;
    name?: string;
    description?: string;
    category?: string;
    discipline?: string;
    taskText?: string; // Aufgabentext, aus dem Graph/Rechenkette erzeugt wurden
    isCustom?: boolean;
    /** Zusammen noetig bzw. sich ausschliessend. Kommagetrennt, wenn aus
     *  einem importierten Markdown-Profil. */
    requires?: string | string[];
    conflictsWith?: string | string[];
    isCalcTrace?: boolean;
    /**
     * Musterrechnung. Zwei Formen, historisch gewachsen: die Vorlage aus dem
     * Skill-Editor oder ein `TargetGoal`, das CalcTraceModal zurueckschreibt.
     * Das Modal unterscheidet an `'targetValue' in ...`.
     */
    calcTrace?: CalcTraceTemplate | TargetGoal;
    gradingGraph?: GradingGraph;
    isGraphBased?: boolean;
    targetGoal?: TargetGoal;
    [key: string]: unknown;
}

export interface WorkspaceMembership {
    id?: string;
    workspaceId?: string;
    userId?: string;
    workspace?: Workspace;
    role: string;
}

export interface Workspace {
    id: string;
    name: string;
    type: 'PERSONAL' | 'ORGANIZATION';
    credits: number;
    memberships?: WorkspaceMembership[];
    inviteCode?: string;
}

/**
 * Setzt die Aufgabenliste — direkt oder abgeleitet aus dem vorigen Stand.
 *
 * Die abgeleitete Form ist nicht optional: der Autopilot und zwei Stellen in
 * der Musterloesungs-Ansicht aendern EINE Aufgabe und muessen dafuer den
 * aktuellen Stand kennen. Wer diesen Typ auf `Task[]` verengt, macht aus einer
 * dieser Funktionen still die neue Aufgabenliste.
 */
/**
 * Die drei Modi, die eine Lehrkraft WAEHLEN kann.
 *
 * `UNSET` gehoert bewusst nicht dazu: das ist der Zustand vor der ersten Wahl,
 * keine Option. Die Oberflaeche bietet ihn nicht an, und
 * `/api/user/update-mode` weist ihn ab. Ihn in den Rueckruf-Typ zu schreiben
 * versprach einen Fall, den niemand bedienen kann.
 */
/**
 * Ein Skill, der bereits eine Kennung traegt.
 *
 * Voraussetzung fuers Ablegen: die Kennung ist der SCHLUESSEL, unter dem der
 * Skill gespeichert wird. Fehlte sie, entstuende ein Eintrag namens
 * `"undefined"` — und der naechste Skill ohne Kennung ueberschriebe ihn.
 * Der Editor vergibt sie deshalb spaetestens beim Speichern.
 */
export type GespeicherterSkill = CustomSkillDefinition & { id: string };

export type WaehlbarerAppModus = 'STANDARD' | 'PURE' | 'TRIAL';

export type TasksLayoutSetter = (newTasks: Task[] | ((prevTasks: Task[]) => Task[])) => void;

/**
 * Was eine Lehrkraft gerade ausgewaehlt hat.
 *
 * Steht einmal hier, weil `DbUser` (Sicht der Datenbank) und `User` (Sicht der
 * Anwendung) dieselbe Auswahl tragen. Kommt eine achte Profilart dazu, muss sie
 * in BEIDEN Typen ankommen — ausgeschrieben landete sie erfahrungsgemaess nur
 * in einem, und die Auswahl waere auf einem der beiden Wege nicht sichtbar.
 */
export interface AktiveAuswahl {
    activeWorkspaceId?: string | null;
    activePromptProfileId?: string | null;
    activeAiProfileId?: string | null;
    activeGradingMemoryId?: string | null;
    activeSkillProfileId?: string | null;
    activeSkillIds?: string[];
    customSkills?: Record<string, CustomSkillDefinition>;
}

export interface DbUser extends AktiveAuswahl {
    id: string;
    username: string;
    email?: string;
    role: string;
    hasProAccess: boolean;
    credits: number;
    totalCreditsPurchased: number;
    ocrInputTokens: number;
    ocrOutputTokens: number;
    correctionInputTokens: number;
    correctionOutputTokens: number;
    appMode: string;
    avvAccepted: boolean;
    createdAt: string;
    memberships: { workspace: Workspace, role: string }[];
}

export interface User extends AktiveAuswahl {
    id: string;
    logtoId: string;
    username: string;
    credits: number;
    appMode: 'STANDARD' | 'PURE' | 'TRIAL' | 'UNSET';
    avvAccepted: boolean;
    role?: 'ADMIN' | 'USER' | 'EXPERTE';
    hasProAccess?: boolean;
    activeWorkspaceName?: string;
    activeWorkspaceType?: 'PERSONAL' | 'ORGANIZATION';
    activeMembershipRole?: 'OWNER' | 'ADMIN' | 'MEMBER';
    canBuyCredits?: boolean;
    imInstitut?: boolean;
    onboardingDone?: boolean;
    hasGlobalAiKey?: boolean;
}

export interface AppSettings {
    provider?: 'mistral' | 'ollama' | 'openai-compatible';
    mistralKey?: string;
    ollamaUrl?: string;
    ollamaModel?: string;
    /** Eigenes Modell fuer die Bilderkennung; leer = das der Korrektur (`lib/ai/lesemodell`). */
    ollamaLesemodell?: string;
    customOllamaModel?: string;
    ollamaNumCtx?: number;
    openaiUrl?: string;
    openaiKey?: string;
    openaiModel?: string;
    openaiLesemodell?: string;
    enableThinking?: boolean;
    /**
     * Denktiefe fuer OpenAI-kompatible Anbieter: `none`, `low`, `medium`, `high`.
     *
     * Ohne Angabe entscheidet das Modell. Der Wert gilt fuer JEDEN Aufruf gleich —
     * eine Bewertung, die je nach Zufall mit oder ohne Denkschritt zustande kommt,
     * waere keine gleiche Bewertung (07.09.2026).
     */
    reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    presencePenalty?: number;
    visionTemperature?: number;
    visionTopP?: number;
    visionMaxTokens?: number;
    visionPresencePenalty?: number;
    /** Nur fuer einen Aufruf, nie gespeichert: zweiter Leseversuch, schiebt den Startwert weiter (`startwertFuer`). */
    visionFehlversuche?: number;
    model?: string;
    ocrCostPerMillion?: number;
    ocrInputCostPerMillion?: number;
    ocrOutputCostPerMillion?: number;
    correctionCostPerMillion?: number;
    correctionInputCostPerMillion?: number;
    correctionOutputCostPerMillion?: number;
    ocrBudget?: number;
    correctionBudget?: number;
    correctionPrompt?: string;
    activeAiProfileId?: string;
    activePromptProfileId?: string;
    activeGradingMemoryId?: string;
    activeSkillProfileId?: string;
    activeSkillIds?: string[];
    customSkills?: Record<string, CustomSkillDefinition>;
}

/**
 * Woher eine Arbeit in Moodle stammt. `slots` nennt die korrigierten Freitextfragen in Testreihenfolge;
 * `aufgabe` steht, wenn die Musterlösung aus Moodle kam und Frage und Aufgabe eins zu eins zusammengehören;
 * `teilaufgaben`, wenn eine Frage in mehrere Teilaufgaben zerfällt (a, b, c in einem Antwortfeld, 07.12.2026).
 */
export interface MoodleKennung {
    cmid: number;
    attemptid: number;
    /**
     * `punkte`: Höchstpunkte der Frage in Moodle (fehlt bei Arbeiten, die vor dem Rückweg geholt wurden).
     * `zeichnung`: SVG einer Zeichenfrage; gelesen wird sie nach dem Holen (`lib/moodle/moodle-zeichnung`).
     */
    slots: { slot: number; aufgabe?: string; teilaufgaben?: string[]; punkte?: number; zeichnung?: string }[];
    /**
     * Die Fragen, die Moodle selbst bewertet hat, als feste Aufgaben mit den Punkten DIESES Versuchs
     * (07.12.2026). Sie gehen nie an die KI; nach der Korrektur stehen sie im Ergebnis (`vonMoodle`).
     * Eingetragen werden sie nicht — sie gehören Moodle.
     */
    feste?: Task[];
    /** Zuletzt nach Moodle eingetragen — `abdruck` sagt, mit welchen Punkten und Kommentaren (`moodle-eintrag.ts`). */
    eingetragen?: { am: string; abdruck: string };
}

/** Was die Bilderkennung an einer Arbeit ergeben hat, bevor es den Aufgaben zugeordnet ist. */
export interface GeleseneArbeit {
    text: string;
    pageCount: number;
    angaben: Pick<BatchFile, 'previewDataUrls' | 'seitenTexte' | 'unvollstaendigeSeiten' | 'gelesenMit'>;
}

export interface BatchFile {
    file?: File;
    files?: File[];
    name: string;
    originalName?: string;
    studentFirstName?: string;
    studentLastName?: string;
    status: 'pending' | 'processing' | 'done' | 'error';
    result: Analysis | null;
    /**
     * Die Lehrkraft hat diese Arbeit als geprueft markiert (30.11.2026) —
     * freiwillig, fuer den Ueberblick. Ein neuer Korrekturlauf loescht es
     * (`useCorrectionRun`), s. `geprueft.ts`.
     */
    geprueft?: boolean;
    error: string | null;
    /** Wie oft die Korrektur dieser Arbeit gescheitert ist. Jeder Fehlschlag schiebt den
     *  Startwert des naechsten Versuchs eins weiter (`startwertFuer`), damit "Erneut
     *  korrigieren" nicht denselben Aufruf wiederholt, der eben gescheitert ist. */
    fehlversuche?: number;
    grade?: string;
    documentType?: 'typed' | 'scanned' | 'unknown';
    estimatedCredits?: number;
    fileText?: string;
    ocrDone?: boolean;
    selected?: boolean;
    pageCount?: number;
    pageRange?: [number, number]; // [startPage, endPage] 1-indexed for clarity or 0-indexed for logic
    isRedacted?: boolean;
    redactedDataUrls?: string[]; // Array of Base64 strings (one per page)
    redactionRects?: Record<number, { x: number, y: number, w: number, h: number }[]>;
    hasLowConfidenceOcr?: boolean;
    tasks?: Task[];
    /** Herkunft aus Moodle (06.12.2026) — damit Phase 2 die Punkte zurückschreiben kann. */
    moodle?: MoodleKennung;
    previewDataUrls?: string[]; // Multiple preview images for PDFs or original images
    /**
     * Erkannter Text je Scan-Seite (01.12.2026). Daraus findet die Pruefansicht,
     * auf welcher Seite eine Aufgabe beginnt (`lib/seite-fuer-aufgabe`). Fehlt bei
     * Arbeiten, die vorher erkannt wurden — dann springt die Ansicht nicht.
     */
    seitenTexte?: string[];
    /**
     * Seiten (ab 0), auf denen sich die Bilderkennung festgefahren hat — auch
     * nach einem zweiten Versuch (`lib/ocr-schleife`). Dort fehlt vermutlich Text.
     */
    unvollstaendigeSeiten?: number[];
    /**
     * Gelesen, aber noch keiner Aufgabe zugeordnet (`stapel-lauf.ts`). Bricht ein Lauf
     * dazwischen ab, setzt der naechste hier fort statt neu zu lesen. Neue Schwaerzung
     * verwirft es wie den erkannten Text.
     */
    gelesen?: GeleseneArbeit;
    /** Eigenes Lesemodell, mit dem diese Arbeit gelesen wurde — fuers Protokoll (Art. 12). */
    gelesenMit?: string;
    /**
     * Text- und Quelltextdateien einer ZIP-Abgabe, woertlich. Werden an den
     * erkannten Text gehaengt statt durch die Bilderkennung zu gehen
     * (`abgabe-buendeln.ts`).
     */
    textBeilagen?: string;
    splitInfo?: {
        originalIdx: number;
        originalName: string;
        sourceFileName?: string;
    };
    inferenceDuration?: number;
}

export interface KorekiExport {
    version: string;
    modelSolution: string;
    tasksLayout: Task[];
    batchFiles: BatchFile[];
    timestamp: string;
}

export type { Task, Analysis };

/**
 * Ein Skill-Set — die Auswahl aktiver Bewertungs-Skills samt eigener Skills.
 *
 * Stand bisher nur als `any` in den Hooks und als nicht exportierte
 * `StoredSkillProfile` im local-profile-service. Die Gegenstuecke `AiProfile`
 * und `GradingMemory` sind hier schon lange ausgeschrieben.
 */
export interface SkillProfile {
    id: string;
    name: string;
    activeSkillIds: string[];
    customSkills?: Record<string, CustomSkillDefinition>;
    /** Vorlage aus der Registry. Wird nie veraendert, sondern kopiert. */
    isSystem?: boolean;
    userId?: string | null;
    createdAt?: string;
}

/**
 * Ein Prompt-Profil (Expertise). Das fehlende Geschwister zu [AiProfile],
 * [SkillProfile] und [GradingMemory] — die drei standen hier laengst
 * ausgeschrieben, dieses lief ueberall als `any[]` mit.
 */
export interface PromptProfile {
    id: string;
    name: string;
    correctionPrompt: string;
    /** Vorlage aus der Registry. Wird nie veraendert, sondern kopiert. */
    isSystem?: boolean;
    userId?: string | null;
    createdAt?: string;
}

export interface AiProfile {
    id: string;
    name: string;
    /**
     * Vorlage, die nicht veraendert wird. KEINE Datenbankspalte — anders als
     * bei [PromptProfile] und [SkillProfile] steht das Feld nur in den lokal
     * gespeicherten Profilen (Desktop). Der Code liest und schreibt es seit
     * jeher, nur der Typ kannte es nicht.
     */
    isSystem?: boolean;
    temperature: number;
    topP: number;
    maxTokens: number;
    presencePenalty: number;
    enableThinking: boolean;

    // --- Vision/OCR-Parameter ---
    visionTemperature: number;
    visionTopP: number;
    visionMaxTokens: number;
    visionPresencePenalty: number;

    ollamaNumCtx?: number;

    /**
     * Woraus das Profil kopiert wurde, z. B. „Standard · Qwen 3.8“. Nur Anzeige:
     * Wer mehrere eigene Profile hat, weiss so spaeter noch, fuer welches Modell
     * welches gedacht war. Fehlt bei Profilen von vor dem 03.12.2026.
     */
    herkunft?: string | null;

    userId?: string | null;
    createdAt?: string;
}

export interface GradingMemoryCase {
    id: string;
    studentText: string;
    taskName?: string;
    expectedCorrection: {
        pointsObtained: number;
        maxPoints?: number;
        correctionNotes: string;
        feedback?: string;
    };
}

export interface GradingMemory {
    id: string;
    name: string;
    cases: GradingMemoryCase[];
    userId?: string | null;
    createdAt?: string;
}

export interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
}

export interface SecondOpinionRequestPayload {
    taskName: string;
    sampleSolution?: string;
    maxPoints: number;
    studentText: string;
    currentPoints: number;
    currentFeedback: string;
    teacherDoubt?: string;
    chatHistory?: ChatMessage[];
}

export interface SecondOpinionResponse {
    response: string;
}

export interface AITask {
    name: string;
    pointsObtained: number;
    maxPoints?: number;
    feedback?: string;
    correctionNotes?: string;
    /** Punktzahl je Bewertungskriterium. Strukturierter Kanal — die correctionNotes sind
     *  Freitext und werden von aktiven Skills überschrieben, taugen also nicht als Datenquelle. */
    criteriaScores?: { id: string; points: number }[];
    confidence?: number;
    content?: string;
    /** Set to true by parseCorrectionResult when the mathematical sandbox (CalcTrace) was bypassed
     * (e.g. AST extraction failed or produced an empty AST). The client uses this flag to render
     * a manual-review warning banner in the UI. */
    sandboxBypassed?: boolean;
    /** Gesetzt von `findeKiAufgabe`, nie vom Modell — siehe `Task.zuordnungsHinweis`. */
    zuordnungsHinweis?: string;
}

export interface AIAnalysisResult {
    tasks: AITask[];
    overallMatchPercentage?: number;
    confidence?: number;
    expertProfile?: string;
    overallFeedback?: string;
    /** Die Antwort endete an der Laengengrenze — siehe `lib/ai/laengengrenze.ts`. */
    antwortAbgeschnitten?: boolean;
}
