import type { BatchFile, MoodleKennung } from '@/types';
import type { Task } from '@/lib/logic';
import { baueSchuelertext } from '@/lib/schuelertext';
import { UNBEANTWORTET, zeichnungPlatzhalter } from './moodle-zeichnung';
import type { MoodleFrageImVersuch, MoodleVersuch, MoodleVersuche } from './moodle-schemas';

/**
 * Aus einem Moodle-Test werden Arbeiten — und auf Wunsch die Musterlösung (06.12.2026).
 *
 * Nur reine Umformung, kein Netz und kein Zustand; das Fenster „Aus Moodle holen“ ruft das.
 *
 * Koreki korrigiert Freitextfragen (`essay`) und Zeichenfragen (`drawing`, Plugin ab 0.4): Genau die kann
 * Moodle nicht selbst bewerten. Eine Zeichnung liest Koreki nach dem Holen mit der Bilderkennung; bis dahin
 * steht ein Platzhalter in der Aufgabe. Alles andere bewertet Moodle, und Koreki lässt es aus.
 *
 * Zwei Wege zu den Arbeiten:
 * - Musterlösung aus Moodle und genauso viele erkannte Aufgaben wie Freitextfragen: Jede
 *   Antwort landet direkt in ihrer Aufgabe, ein Zuordnungsaufruf je Arbeit fällt weg.
 * - Sonst: der ganze Text mit Fragenköpfen, wie beim Excel-Export; die Zuordnung läuft wie dort.
 */

export interface MoodleFrage {
    slot: number;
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

/** Die Fragen des Tests, wie der erste Versuch sie zeigt (der Aufbau ist bei allen Versuchen gleich). */
function fragenDes(versuch: MoodleVersuch | undefined, welche: (frage: MoodleFrageImVersuch) => boolean = istFreitext): MoodleFrage[] {
    return (versuch?.slots ?? []).filter(welche).map(f => ({
        slot: f.slot,
        name: f.name.trim(),
        text: f.questiontext.trim(),
        erwartung: f.graderinfo.trim(),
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
        fragen: versuche[0]?.slots.length ?? 0,
        freitext,
        ohneErwartung: freitext.filter(f => !f.erwartung),
        mitBild: freitext.filter(f => f.bilder > 0),
        zeichnungen: freitext.filter(f => f.zeichnung),
        vonHand,
        beispielZeichnung: versuche.flatMap(v => v.slots).find(f => f.drawing)?.drawing ?? '',
    };
}

const punkteText = (punkte: number) => `${Number(punkte.toFixed(2)).toString().replace('.', ',')} P`;

/**
 * Die Musterlösung als Markdown: je Freitextfrage eine Aufgabe mit Fragetext, Höchstpunkten und
 * Erwartungshorizont. Sie geht danach durch das gewöhnliche Einlesen der Musterlösung.
 */
export function musterloesungAusMoodle(testname: string, fragen: MoodleFrage[]): string {
    const teile = fragen.map((f, i) => [
        `## Aufgabe ${i + 1} (${punkteText(f.punkte)})`,
        f.text,
        f.erwartung ? `**Erwartungshorizont:**\n\n${f.erwartung}` : '**Erwartungshorizont:** (in Moodle nicht hinterlegt)',
    ].join('\n\n'));
    return [`# ${testname}`, ...teile].join('\n\n') + '\n';
}

/** Die Antwort als Text; eine Zeichnung steht als Platzhalter, bis sie gelesen ist. */
const antwortIn = (versuch: MoodleVersuch, slot: number): string => {
    const frage = versuch.slots.find(s => s.slot === slot);
    if (frage?.drawing) return zeichnungPlatzhalter(slot);
    return frage?.response.trim() || UNBEANTWORTET;
};

const zeichnungIn = (versuch: MoodleVersuch, slot: number): { zeichnung?: string } => {
    const svg = versuch.slots.find(s => s.slot === slot)?.drawing;
    return svg ? { zeichnung: svg } : {};
};

/**
 * Die Arbeiten. `aufgaben` ist die eingelesene Aufgabenstruktur — passt sie eins zu eins auf die
 * Freitextfragen, bekommt jede Arbeit ihre Aufgaben gleich mit, sonst geht sie in die Zuordnung.
 */
export function arbeitenAusMoodle(cmid: number, daten: MoodleVersuche, aufgaben: Task[] | null): BatchFile[] {
    const versuche = letzteVersuche(daten.attempts);
    const fragen = fragenDes(versuche[0]);
    const direkt = !!aufgaben && aufgaben.length === fragen.length && fragen.length > 0;

    return versuche.map((versuch, idx) => {
        const kennung: MoodleKennung = {
            cmid,
            attemptid: versuch.attemptid,
            slots: fragen.map((f, i) => ({ slot: f.slot, ...(direkt ? { aufgabe: aufgaben[i].name } : {}), punkte: f.punkte, ...zeichnungIn(versuch, f.slot) })),
        };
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
            const tasks: Task[] = fragen.map((f, i) => ({ name: aufgaben[i].name, content: antwortIn(versuch, f.slot) }));
            return { ...grundlage, tasks, fileText: baueSchuelertext(tasks), ocrDone: !mitZeichnung };
        }
        const fileText = fragen
            .map((f, i) => `=== MOODLE: Frage ${i + 1}: ${f.name} ===\n${antwortIn(versuch, f.slot)}`)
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
