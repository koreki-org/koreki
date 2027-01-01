import { z } from 'zod';
import { KOREKI_FUNKTIONEN } from './moodle/moodle-schemas';

/**
 * Kontaktformular
 * ✉️
 *
 * WARUM HIER OBERGRENZEN STEHEN (07.10.2026)
 * ------------------------------------------
 * Bis heute hatte kein Feld eine. Der Endpunkt ist bewusst anonym
 * erreichbar (`allowAnonymous`), und `contact.ts` reicht `email` als
 * `replyTo` an nodemailer weiter — dessen Adressparser hat zwei Meldungen
 * mit quadratischer Laufzeit. `z.string().email()` filtert die
 * Klammer-Muster aus den Meldungen weg, aber eine sehr lange, formal
 * gueltige Adresse kam durch und landete im Parser.
 *
 * Die Grenze ist deshalb keine Bequemlichkeit, sondern der Riegel: Was
 * nicht hereinkommt, kann den Parser nicht beschaeftigen. Sie bleibt auch
 * nach dem Versionssprung auf nodemailer 10 stehen — eine Eingabegrenze
 * ist unabhaengig davon richtig, und die naechste Parser-Meldung kommt
 * bestimmt.
 *
 * 254 fuer die Adresse ist die Obergrenze eines Forward-Path nach
 * RFC 5321; laengere Adressen kann kein Mailserver annehmen. Die drei
 * uebrigen Grenzen sind grosszuegig gewaehlt — sie sollen Missbrauch
 * abschneiden, nicht eine ausfuehrliche Anfrage.
 */
export const contactSchema = z.object({
    name: z.string().min(2, 'Name ist zu kurz').max(100, 'Name ist zu lang'),
    email: z.string().email('Ungültige E-Mail-Adresse').max(254, 'E-Mail-Adresse ist zu lang'),
    subject: z.string().min(3, 'Betreff ist zu kurz').max(200, 'Betreff ist zu lang'),
    message: z.string().min(10, 'Nachricht ist zu kurz').max(5000, 'Nachricht ist zu lang'),
});

export const CorrectionSchema = z.object({
    modelSolution: z.string().min(1, 'Musterlösung fehlt'),
    studentText: z.string().min(1, 'Schülertext fehlt').max(10000, 'Text zu lang'),
    settings: z.object({
        provider: z.string(),
        model: z.string().optional(),
        mistralKey: z.string().optional(),
        correctionPrompt: z.string().optional(),
        openaiUrl: z.string().optional(),
        openaiKey: z.string().optional(),
        openaiModel: z.string().optional(),
        enableThinking: z.boolean().optional(),
        temperature: z.number().optional(),
        topP: z.number().optional(),
        maxTokens: z.number().optional(),
        activeSkillIds: z.array(z.string()).optional(),
        customSkills: z.record(z.string(), z.any()).optional(),
        ollamaUrl: z.string().optional(),
        ollamaModel: z.string().optional(),
        ollamaNumCtx: z.number().optional()
    }).passthrough(),
    tasksLayout: z.any().optional(),
    documentType: z.string().optional(),
    pageCount: z.number().min(1).optional(),
    expertProfileName: z.string().optional(),
    isComplex: z.boolean().optional(),
    /** Fehlgeschlagene Versuche dieser Arbeit — schiebt den Startwert weiter (startwertFuer). */
    fehlversuche: z.number().int().min(0).max(1000).optional(),
    gradingMemory: z.array(z.object({
        id: z.string(),
        studentText: z.string(),
        taskName: z.string().optional(),
        expectedCorrection: z.object({
            pointsObtained: z.number(),
            maxPoints: z.number().optional(),
            correctionNotes: z.string(),
            feedback: z.string().optional()
        })
    })).optional(),
});

export const secondOpinionRequestSchema = z.object({
    taskName: z.string().min(1, 'Aufgabenname fehlt'),
    sampleSolution: z.string().optional(),
    maxPoints: z.number().nonnegative(),
    studentText: z.string().min(1, 'Schülertext fehlt'),
    currentPoints: z.number(),
    currentFeedback: z.string(),
    teacherDoubt: z.string().optional(),
    chatHistory: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string()
    })).optional()
});

export function toSafeString(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(toSafeString).join('\n\n');
    if (value == null) return '';
    return String(value);
}

export const AIAnalysisResultSchema = z.object({
    overallFeedback: z.preprocess(toSafeString, z.string()).optional(),
    overallMatchPercentage: z.preprocess((val) => {
        if (val === undefined || val === null) return undefined;
        const num = Number(val);
        return isNaN(num) ? undefined : num;
    }, z.number().optional()),
    confidence: z.preprocess((val) => {
        if (val === undefined || val === null) return undefined;
        const num = Number(val);
        return isNaN(num) ? undefined : num;
    }, z.number().optional()),
    expertProfile: z.preprocess(toSafeString, z.string()).optional(),
    tasks: z.preprocess((val) => {
        if (Array.isArray(val)) return val;
        return undefined;
    }, z.array(
        z.object({
            name: z.preprocess(toSafeString, z.string()),
            pointsObtained: z.preprocess((val) => {
                const num = Number(val || 0);
                return isNaN(num) ? 0 : num;
            }, z.number()),
            maxPoints: z.preprocess((val) => {
                if (val === undefined || val === null) return undefined;
                const num = Number(val);
                return isNaN(num) ? undefined : num;
            }, z.number().optional()),
            feedback: z.preprocess(toSafeString, z.string()).optional(),
            // Notizzettel des Modells: die Begruendung, die es VOR der Punktevergabe
            // schreibt (siehe correction/system.md). Das Feld war hier nicht deklariert
            // und ueberlebte allein durch das `.passthrough()` am Ende — ungeprueft,
            // waehrend `feedback` und `content` durch `toSafeString` laufen. Liefert ein
            // Modell dort ein Objekt statt einer Zeichenkette, kam das bis zur Anzeige
            // durch. Folgenlos, solange es nirgends ankam; seit es angezeigt wird, nicht
            // mehr (24.08.2026).
            correctionNotes: z.preprocess(toSafeString, z.string()).optional(),
            confidence: z.preprocess((val) => {
                if (val === undefined || val === null) return undefined;
                const num = Number(val);
                return isNaN(num) ? undefined : num;
            }, z.number().optional()),
            content: z.preprocess(toSafeString, z.string()).optional(),
            // Punktzahl je Bewertungskriterium — strukturiert statt aus den correctionNotes geparst.
            // Unlesbare Einzelwertungen werden VERWORFEN, nicht auf 0 abgebildet.
            //
            // GEFUNDEN BEIM LESEN, 18.08.2026: Hier stand `isNaN(num) ? 0 : num`.
            // Damit wurde aus "das Modell hat etwas Unlesbares geschickt" ein
            // "das Modell vergibt 0 Punkte" — ununterscheidbar. Die
            // Rueckfallebene in `correction-mapping.ts`, die genau dafuer gebaut
            // ist (Gesamtpunktzahl des Modells heranziehen, statt sein Urteil zu
            // verwerfen), konnte deshalb fuer den strukturierten Kanal NIE
            // greifen: Sie erkennt Unlesbares daran, dass kein Wert vorliegt.
            // Nachgestellt: eine Aufgabe mit einem Kriterium ueber 3 Punkte
            // endete bei `points: "drei"` mit 0 von 3 Punkten.
            //
            // Ein verworfener Eintrag ist dasselbe wie ein nicht gelieferter —
            // und genau das ist die Wahrheit ueber ihn.
            criteriaScores: z.preprocess(
                (val) => {
                    if (!Array.isArray(val)) return undefined;
                    return val.filter(e => {
                        if (!e || typeof e !== 'object') return false;
                        const num = Number((e as { points?: unknown }).points);
                        return Number.isFinite(num);
                    });
                },
                z.array(
                    z.object({
                        id: z.preprocess(toSafeString, z.string()),
                        points: z.preprocess((val) => Number(val), z.number())
                    }).passthrough()
                ).optional()
            ),
        }).passthrough()
    ).optional()),
    // Gesetzt vom Anbieter-Weg, nicht vom Modell: die Antwort endete an der
    // Laengengrenze (siehe lib/ai/laengengrenze.ts). Nur ein echtes `true` zaehlt.
    antwortAbgeschnitten: z.preprocess((val) => val === true ? true : undefined, z.boolean().optional()),
}).passthrough();

/**
 * Moodle-Anbindung in Community (`/api/moodle/*`). Der Schlüssel kommt nur beim Verbinden mit;
 * danach liest ihn der Server aus seiner Ablage. Grenzen: Moodle-Schlüssel sind 32 Zeichen,
 * Parameter sind kurze Kennungen und Zahlen.
 */
export const moodleVerbindungRequestSchema = z.object({
    adresse: z.string().trim().max(500).optional(),
    schluessel: z.string().trim().max(200).optional(),
}).strict();

export const moodleAufrufRequestSchema = z.object({
    funktion: z.enum([...KOREKI_FUNKTIONEN, 'core_webservice_get_site_info']),
    parameter: z.record(z.string().max(100), z.union([z.string().max(10000), z.number()])).default({}),
}).strict();

/**
 * Ollama pruefen und Modelle laden (`/api/admin/ollama`). Nur http(s), und der Modellname nur
 * aus den Zeichen, die Ollama selbst erlaubt (auch `hf.co/person/modell:tag`).
 */
const ollamaAdresse = z.string().trim().max(500).url().regex(/^https?:\/\//i);
export const ollamaVerwaltungSchema = z.discriminatedUnion('aktion', [
    z.object({ aktion: z.literal('pruefen'), url: ollamaAdresse }).strict(),
    z.object({ aktion: z.literal('laden'), url: ollamaAdresse, modell: z.string().trim().max(200).regex(/^[\w.\-/]+(:[\w.-]+)?$/) }).strict(),
]);
