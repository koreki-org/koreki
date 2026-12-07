import { z } from 'zod';

/**
 * Was Moodle zurückschickt — geprüft, bevor Koreki damit arbeitet.
 *
 * Die Felder folgen dem Plugin `local_koreki` (eigenes Repo `koreki-org/moodle-local_koreki`)
 * ab Version 0.2. Moodle schickt mehr Felder, als hier stehen; Zod lässt sie weg.
 */

/** Moodle meldet Fehler mit HTTP 200 und diesem Rumpf. */
export const moodleFehlerSchema = z.object({
    exception: z.string(),
    errorcode: z.string().optional(),
    message: z.string().optional(),
});

/** Die Funktionen, die Koreki im Dienst „Koreki“ erwartet. */
export const KOREKI_FUNKTIONEN = [
    'local_koreki_list_quizzes',
    'local_koreki_get_attempts',
    'local_koreki_grade',
] as const;

export type MoodleFunktion = (typeof KOREKI_FUNKTIONEN)[number] | 'core_webservice_get_site_info';

export const siteInfoSchema = z.object({
    sitename: z.string(),
    fullname: z.string(),
    release: z.string().optional(),
    functions: z.array(z.object({ name: z.string() })),
});
export type MoodleSiteInfo = z.infer<typeof siteInfoSchema>;

export const testListeSchema = z.object({
    quizzes: z.array(z.object({
        cmid: z.number().int(),
        name: z.string(),
        courseid: z.number().int(),
        coursename: z.string(),
        finished: z.number().int(),
        ungraded: z.number().int(),
    })),
});
export type MoodleTest = z.infer<typeof testListeSchema>['quizzes'][number];

const frageImVersuchSchema = z.object({
    slot: z.number().int(),
    questionid: z.number().int(),
    qtype: z.string(),
    autograded: z.boolean(),
    name: z.string(),
    questiontext: z.string(),
    graderinfo: z.string(),
    maxmark: z.number(),
    mark: z.number().nullable(),
    state: z.string(),
    response: z.string(),
    attachments: z.number().int(),
    /** Bilder in Fragetext und Bewerter-Info (Plugin ab 0.3; ältere liefern es nicht). */
    images: z.number().int().default(0),
    /** SVG einer Freihand-Zeichnung (`qtype_drawing`, Plugin ab 0.4), sonst leer. */
    drawing: z.string().default(''),
});
export type MoodleFrageImVersuch = z.infer<typeof frageImVersuchSchema>;

export const versucheSchema = z.object({
    quizname: z.string(),
    attempts: z.array(z.object({
        attemptid: z.number().int(),
        attempt: z.number().int(),
        userid: z.number().int(),
        fullname: z.string(),
        timefinish: z.number().int(),
        sumgrades: z.number().nullable(),
        slots: z.array(frageImVersuchSchema),
    })),
});
export type MoodleVersuche = z.infer<typeof versucheSchema>;
export type MoodleVersuch = MoodleVersuche['attempts'][number];

/** Antwort von `local_koreki_grade`: was Moodle gespeichert hat. Das Plugin meldet einen Fehler, wenn der Wert nicht ankam. */
export const eintragAntwortSchema = z.object({
    mark: z.number(),
    state: z.string(),
    sumgrades: z.number().nullable(),
});
