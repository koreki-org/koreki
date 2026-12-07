import type { BatchFile, MoodleKennung } from '@/types';
import type { Task } from '@/lib/logic';
import { baueSchuelertext } from '@/lib/schuelertext';
import { UNBEANTWORTET, zeichnungPlatzhalter } from './moodle-zeichnung';
import { formelnAusMoodle } from './moodle-formeln';
import type { MoodleFrageImVersuch, MoodleVersuch, MoodleVersuche } from './moodle-schemas';

/**
 * Aus einem Moodle-Test werden Arbeiten — und auf Wunsch die Musterlösung (06.12.2026).
 *
 * Nur reine Umformung, kein Netz und kein Zustand; das Fenster „Aus Moodle holen“ ruft das.
 *
 * Koreki korrigiert Freitextfragen (`essay`) und Zeichenfragen (`drawing`, Plugin ab 0.4): Genau die kann
 * Moodle nicht selbst bewerten. Eine Zeichnung liest Koreki nach dem Holen mit der Bilderkennung; bis dahin
 * steht ein Platzhalter in der Aufgabe.
 *
 * Alle anderen Fragen bewertet Moodle (Multiple Choice, Kurzantwort, Zuordnung …). Bis zum 07.12.2026 ließ
 * Koreki sie aus — Note und Prozent galten dann nur für den Freitext-Teil. Seither kommen sie als FESTE
 * Aufgaben mit (`feste` in der Kennung): mit den Punkten, die Moodle vergeben hat, ohne KI (Andreas).
 *
 * Nummeriert wird wie in Moodle: die Position unter allen Fragen, Beschreibungen (`description`) zählen
 * nicht mit. „Aufgabe 2“ ist also Moodle-Frage 2, auch wenn Frage 1 Multiple Choice ist.
 *
 * Zwei Wege zu den Arbeiten:
 * - Musterlösung aus Moodle und je Freitextfrage genau eine erkannte Aufgabe: Jede Antwort landet
 *   direkt in ihrer Aufgabe, ein Zuordnungsaufruf je Arbeit fällt weg.
 * - Sonst: der ganze Text mit Fragenköpfen, wie beim Excel-Export; die Zuordnung läuft wie dort. Das gilt
 *   auch für Fragen mit a), b), c) in einem Antwortfeld — die Zuordnung teilt die Antwort auf.
 */

export interface MoodleFrage {
    slot: number;
    /** Die Nummer, die Moodle der Frage zeigt. */
    nummer: number;
    name: string;
    text: string;
    erwartung: string;
    punkte: number;
    bilder: number;
    /** Zeichenfrage: Die Antwort ist eine Zeichnung, die Koreki erst lesen muss. */
    zeichnung: boolean;
}

export interface MoodleVorschau {
    arbeiten: number;
    fragen: number;
    freitext: MoodleFrage[];
    ohneErwartung: MoodleFrage[];
    mitBild: MoodleFrage[];
    zeichnungen: MoodleFrage[];
    /** Fragen, deren Punkte Koreki aus Moodle übernimmt, statt sie zu korrigieren. */
    vonMoodle: MoodleFrage[];
    /** Weder Freitext noch von Moodle bewertet, etwa Zeichenfragen: Koreki liest sie (noch) nicht. */
    vonHand: MoodleFrage[];
    /** Eine abgegebene Zeichnung als Beispiel, damit die Lehrkraft sieht, worum es geht; sonst leer. */
    beispielZeichnung: string;
}

/** `freitext` heißt im Folgenden: was Koreki korrigiert — Freitext- und Zeichenfragen. */
const istFreitext = (frage: MoodleFrageImVersuch): boolean => frage.qtype === 'essay' || frage.qtype === 'drawing';

/**
 * Je Person nur der letzte abgegebene Versuch (Andreas, 06.12.2026). In einer Klassenarbeit gibt es
 * meist nur einen; wo es mehrere gibt, zählt in der Regel der letzte.
 */
export function letzteVersuche(versuche: MoodleVersuch[]): MoodleVersuch[] {
    const letzter = new Map<number, MoodleVersuch>();
    for (const versuch of versuche) {
        const bisher = letzter.get(versuch.userid);
        if (!bisher || versuch.attempt > bisher.attempt) letzter.set(versuch.userid, versuch);
    }
    return versuche.filter(v => letzter.get(v.userid) === v);
}

/**
 * Was Moodle selbst bewertet: keine Freitext- oder Zeichenfrage, keine Beschreibung, und es gibt Punkte.
 * Dazu gehören auch Fragen, die die Lehrkraft in Moodle von Hand bewertet (`vonHand`): Ihre Punkte stehen
 * dann dort; fehlen sie, zeigt Koreki die Frage als „noch nicht bewertet“.
 */
const istVonMoodle = (frage: MoodleFrageImVersuch): boolean =>
    !istFreitext(frage) && frage.qtype !== 'description' && frage.maxmark > 0;

/** Die Nummer jeder Frage, wie Moodle sie zeigt: Beschreibungen bekommen keine. */
function nummernDes(versuch: MoodleVersuch | undefined): Map<number, number> {
    const nummern = new Map<number, number>();
    for (const frage of versuch?.slots ?? []) {
        if (frage.qtype !== 'description') nummern.set(frage.slot, nummern.size + 1);
    }
    return nummern;
}

/** Die Fragen des Tests, wie der erste Versuch sie zeigt (der Aufbau ist bei allen Versuchen gleich). */
function fragenDes(versuch: MoodleVersuch | undefined, welche: (frage: MoodleFrageImVersuch) => boolean = istFreitext): MoodleFrage[] {
    const nummern = nummernDes(versuch);
    return (versuch?.slots ?? []).filter(welche).map(f => ({
        slot: f.slot,
        nummer: nummern.get(f.slot) ?? 0,
        name: f.name.trim(),
        text: formelnAusMoodle(f.questiontext.trim()),
        erwartung: formelnAusMoodle(f.graderinfo.trim()),
        punkte: f.maxmark,
        bilder: f.images,
        zeichnung: f.qtype === 'drawing',
    }));
}

export function vorschauAus(daten: MoodleVersuche): MoodleVorschau {
    const versuche = letzteVersuche(daten.attempts);
    const freitext = fragenDes(versuche[0]);
    const vonHand = fragenDes(versuche[0], f => !istFreitext(f) && !f.autograded);
    return {
        arbeiten: versuche.length,
        fragen: nummernDes(versuche[0]).size,
        freitext,
        ohneErwartung: freitext.filter(f => !f.erwartung),
        mitBild: freitext.filter(f => f.bilder > 0),
        zeichnungen: freitext.filter(f => f.zeichnung),
        vonMoodle: fragenDes(versuche[0], istVonMoodle),
        vonHand,
        beispielZeichnung: versuche.flatMap(v => v.slots).find(f => f.drawing)?.drawing ?? '',
    };
}

const punkteText = (punkte: number) => `${Number(punkte.toFixed(2)).toString().replace('.', ',')} P`;

/**
 * Die Musterlösung als Markdown: je Freitextfrage eine Aufgabe mit Fragetext, Höchstpunkten und
 * Erwartungshorizont, unter der Nummer aus Moodle. Sie geht danach durch das gewöhnliche Einlesen der
 * Musterlösung. Was Moodle bewertet, steht nicht darin: Es geht nie an die KI.
 */
export function musterloesungAusMoodle(testname: string, fragen: MoodleFrage[]): string {
    const teile = fragen.map(f => [
        `## Aufgabe ${f.nummer} (${punkteText(f.punkte)})`,
        f.text,
        f.erwartung ? `**Erwartungshorizont:**\n\n${f.erwartung}` : '**Erwartungshorizont:** (in Moodle nicht hinterlegt)',
    ].join('\n\n'));
    return [`# ${testname}`, ...teile].join('\n\n') + '\n';
}

/** Die Antwort als Text; eine Zeichnung steht als Platzhalter, bis sie gelesen ist. */
const antwortIn = (versuch: MoodleVersuch, slot: number): string => {
    const frage = versuch.slots.find(s => s.slot === slot);
    if (frage?.drawing) return zeichnungPlatzhalter(slot);
    return formelnAusMoodle(frage?.response.trim() ?? '') || UNBEANTWORTET;
};

const zeichnungIn = (versuch: MoodleVersuch, slot: number): { zeichnung?: string } => {
    const svg = versuch.slots.find(s => s.slot === slot)?.drawing;
    return svg ? { zeichnung: svg } : {};
};

/**
 * Welche Aufgaben aus welcher Frage stammen — nur für eine Musterlösung aus Moodle (07.12.2026).
 *
 * `musterloesungAusMoodle` macht aus der Frage mit Moodle-Nummer k die Überschrift „Aufgabe k“. Steht in
 * der Frage a), b), c), legt das Einlesen daraus Teilaufgaben an („Aufgabe 2a“ …); ihre erste Zahl — im
 * Namen der Hauptaufgabe, sonst im eigenen — ist die Nummer der Frage. `nummern` sind die Moodle-Nummern
 * der Fragen, die Koreki korrigiert, in Testreihenfolge; das Ergebnis folgt ihr. Ergibt das kein lückenloses
 * Bild (eine Aufgabe ohne Nummer, eine Nummer ohne Frage, eine Frage ohne Aufgabe), gibt es keine Zuordnung:
 * Dann wird nichts eingetragen, statt zu raten. Ob die Punkte zusammenpassen, prüft das Eintragen
 * (`eintragPlanFuer`).
 */
export function aufgabenJeFrage(aufgaben: Task[], nummern: number[]): string[][] | null {
    if (nummern.length === 0 || aufgaben.length === 0) return null;
    const gruppen: string[][] = nummern.map(() => []);
    for (const aufgabe of aufgaben) {
        const nummer = Number((aufgabe.hauptaufgabe?.name ?? aufgabe.name ?? '').match(/\d+/)?.[0]);
        const index = nummern.indexOf(nummer);
        if (!aufgabe.name || !Number.isInteger(nummer) || index < 0) return null;
        gruppen[index].push(aufgabe.name);
    }
    return gruppen.every(g => g.length > 0) ? gruppen : null;
}

/**
 * Je Frage die Aufgaben — über die Nummern. Nur wo KEINE Aufgabe eine Nummer trägt, gilt wie bis zum
 * 07.12.2026 die Reihenfolge bei gleicher Anzahl: Bei nummerierten Aufgaben hieße das, „Aufgabe 1b“ in
 * Frage 2 einzutragen, sobald die Anzahl zufällig passt.
 */
function zuordnungJeFrage(aufgaben: Task[] | null, nummern: number[]): string[][] | null {
    if (!aufgaben) return null;
    const gruppen = aufgabenJeFrage(aufgaben, nummern);
    if (gruppen) return gruppen;
    const ohneNummern = aufgaben.every(a => a.name && !/\d/.test(a.name) && !a.hauptaufgabe);
    return ohneNummern && aufgaben.length === nummern.length && nummern.length > 0 ? aufgaben.map(a => [a.name ?? '']) : null;
}

/**
 * Das Feedback der festen Aufgaben. Es steht im Feld, das alle Ausgaben lesen (PDF, Slips, Excel): So sagen
 * sie ohne eigene Sonderfälle, woher die Punkte kommen — und dass eine offene Frage nicht mitzählt.
 */
export const FEEDBACK_BEWERTET = 'Von Moodle bewertet.';
export const FEEDBACK_OFFEN = 'In Moodle noch nicht bewertet – zählt hier nicht mit.';

/**
 * Moodle-Zustände „nicht beantwortet“ (`question_state::is_gave_up`): Moodle hat dafür keine Punkte
 * (`mark: null`), zählt die Frage aber als 0 und lässt sie im Maximum des Tests.
 */
const NICHT_BEANTWORTET = new Set(['gaveup', 'mangaveup']);

/**
 * Die Fragen, die Moodle bewertet hat, als feste Aufgaben dieses Versuchs: Antwort, wie Moodle sie
 * zusammenfasst, und die Punkte daraus.
 *
 * `mark: null` heißt in Moodle zweierlei, und unterschieden wird am Zustand (`state`), nicht an der Antwort:
 * - Nicht beantwortet (`gaveup`): 0 Punkte, die Frage zählt im Maximum mit — wie in Moodle. Bis zum
 *   07.12.2026 ließ Koreki solche Fragen heraus; im Lauf gegen das Test-Moodle zeigte Koreki 6,5 von 9
 *   Punkten, Moodle 6,5 von 11 — eine leer gelassene Frage machte die Note besser.
 * - Noch nicht bewertet (etwa `needsgrading` bei einer Frage, die die Lehrkraft in Moodle von Hand bewertet,
 *   oder nach einer Neubewertung): Koreki rät nicht. Die Aufgabe steht sichtbar als „noch nicht bewertet“ da
 *   und zählt weder bei den Punkten noch beim Maximum mit. Als 0 P wäre es eine Bewertung, die niemand
 *   vergeben hat; die ganze Arbeit zu sperren wäre zu viel, denn der Rest ist korrigierbar, und dieselbe
 *   Regel gilt in Koreki schon für jede Aufgabe ohne deutbares Maximum (`calculatePercentageFromTasks`).
 *   Wer die Frage in Moodle bewertet, holt den Versuch neu.
 */
function festeAufgaben(versuch: MoodleVersuch, nummern: Map<number, number>): Task[] {
    return versuch.slots.filter(istVonMoodle).map(f => {
        const grundlage: Task = { name: `Aufgabe ${nummern.get(f.slot) ?? 0}`, content: f.response.trim() || UNBEANTWORTET };
        const frage = f.questiontext.trim();
        const mark = f.mark ?? (NICHT_BEANTWORTET.has(f.state) ? 0 : null);
        if (mark === null) return { ...grundlage, feedback: FEEDBACK_OFFEN, vonMoodle: { frage, max: f.maxmark, offen: true } };
        return { ...grundlage, pointsObtained: mark, maxPoints: f.maxmark, feedback: FEEDBACK_BEWERTET, vonMoodle: { frage, max: f.maxmark } };
    });
}

/**
 * Die Arbeiten. `aufgaben` ist die eingelesene Aufgabenstruktur der Musterlösung aus Moodle.
 * Gehört zu jeder Frage genau eine Aufgabe, bekommt jede Arbeit ihre Antworten gleich mit. Hat eine Frage
 * Teilaufgaben, teilt die gewöhnliche Zuordnung die Antwort auf; die Kennung merkt sich, welche Teilaufgaben
 * zur Frage gehören, damit das Eintragen sie wieder zusammenführt.
 */
export function arbeitenAusMoodle(cmid: number, daten: MoodleVersuche, aufgaben: Task[] | null): BatchFile[] {
    const versuche = letzteVersuche(daten.attempts);
    const fragen = fragenDes(versuche[0]);
    const zuordnung = zuordnungJeFrage(aufgaben, fragen.map(f => f.nummer));
    const direkt = zuordnung?.every(g => g.length === 1) ? zuordnung : null;
    const ziel = (i: number) => {
        const namen = zuordnung?.[i];
        if (!namen) return {};
        return namen.length === 1 ? { aufgabe: namen[0] } : { teilaufgaben: namen };
    };

    return versuche.map((versuch, idx) => {
        const kennung: MoodleKennung = {
            cmid,
            attemptid: versuch.attemptid,
            slots: fragen.map((f, i) => ({ slot: f.slot, ...ziel(i), punkte: f.punkte, ...zeichnungIn(versuch, f.slot) })),
        };
        const feste = festeAufgaben(versuch, nummernDes(versuch));
        if (feste.length > 0) kennung.feste = feste;
        const mitZeichnung = kennung.slots.some(s => s.zeichnung);
        const grundlage: BatchFile = {
            name: `Schüler #${idx + 1}`,
            originalName: versuch.fullname.trim() || `Moodle-Versuch ${versuch.attemptid}`,
            status: 'pending',
            result: null,
            error: null,
            documentType: 'typed',
            pageCount: 1,
            selected: true,
            moodle: kennung,
        };
        if (direkt) {
            const tasks: Task[] = fragen.map((f, i) => ({ name: direkt[i][0], content: antwortIn(versuch, f.slot) }));
            return { ...grundlage, tasks, fileText: baueSchuelertext(tasks), ocrDone: !mitZeichnung };
        }
        const fileText = fragen
            .map(f => `=== MOODLE: Frage ${f.nummer}: ${f.name} ===\n${antwortIn(versuch, f.slot)}`)
            .join('\n\n');
        return { ...grundlage, fileText, ocrDone: false };
    });
}

/** Schon geladene Versuche fallen weg — erkannt an der Moodle-Kennung, nicht am Namen. */
export function ohneSchonGeladene(neue: BatchFile[], bestand: BatchFile[]): { neu: BatchFile[]; doppelt: number } {
    const geladen = new Set(bestand.map(b => b.moodle?.attemptid).filter((id): id is number => id !== undefined));
    const neu = neue.filter(a => !geladen.has(a.moodle?.attemptid ?? -1));
    return { neu, doppelt: neue.length - neu.length };
}
