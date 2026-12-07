/**
 * Aus einem Moodle-Test werden Arbeiten und Musterlösung (Layer 1). Alle Werte erfunden.
 */
import { arbeitenAusMoodle, aufgabenJeFrage, letzteVersuche, musterloesungAusMoodle, ohneSchonGeladene, vorschauAus } from '@/lib/moodle/moodle-import';
import type { MoodleFrageImVersuch, MoodleVersuch, MoodleVersuche } from '@/lib/moodle/moodle-schemas';
import { abschnittDerAufgabe } from '@/lib/schuelertext';

const frage = (slot: number, teil: Partial<MoodleFrageImVersuch> = {}): MoodleFrageImVersuch => ({
    slot, questionid: 100 + slot, qtype: 'essay', autograded: false, name: `Frage ${slot}`,
    questiontext: `Erkläre Begriff ${slot}.`, graderinfo: `Erwartet: Merkmal ${slot}`, maxmark: 2,
    mark: null, state: 'needsgrading', response: `Antwort ${slot}`, attachments: 0, images: 0, drawing: '', ...teil,
});

const versuch = (attemptid: number, userid: number, attempt: number, slots: MoodleFrageImVersuch[]): MoodleVersuch => ({
    attemptid, attempt, userid, fullname: `Person ${userid}`, timefinish: 1_700_000_000, sumgrades: null, slots,
});

const TEST: MoodleVersuche = {
    quizname: 'Probetest Messtechnik',
    attempts: [
        versuch(11, 1, 1, [frage(1), frage(2, { qtype: 'multichoice', autograded: true, response: 'B' }), frage(3, { graderinfo: '', images: 1 })]),
        versuch(12, 2, 1, [frage(1, { response: '' }), frage(2, { qtype: 'multichoice', autograded: true }), frage(3)]),
        versuch(13, 1, 2, [frage(1, { response: 'Zweiter Versuch' }), frage(2, { qtype: 'multichoice', autograded: true }), frage(3)]),
    ],
};

describe('letzteVersuche', () => {
    it('nimmt je Person nur den letzten Versuch', () => {
        expect(letzteVersuche(TEST.attempts).map(v => v.attemptid)).toEqual([12, 13]);
    });
});

describe('vorschauAus', () => {
    it('zählt Freitextfragen und nennt fehlende Erwartungshorizonte und Bilder', () => {
        const v = vorschauAus(TEST);
        expect(v).toMatchObject({ arbeiten: 2, fragen: 3 });
        expect(v.freitext.map(f => f.slot)).toEqual([1, 3]);
        expect(v.ohneErwartung.map(f => f.slot)).toEqual([]);
        expect(v.mitBild.map(f => f.slot)).toEqual([]);
    });

    it('zählt Zeichenfragen zu dem, was Koreki korrigiert, und nennt andere von Hand zu bewertende Fragen', () => {
        const zeichnung = frage(4, { qtype: 'drawing', response: '', drawing: '<svg><path d="M0 0 L9 9"/></svg>' });
        const fremd = frage(5, { qtype: 'irgendeinplugin', response: '' });
        const v = vorschauAus({ ...TEST, attempts: [versuch(14, 3, 1, [frage(1), frage(2, { qtype: 'multichoice', autograded: true }), zeichnung, fremd])] });
        expect(v.freitext.map(f => f.slot)).toEqual([1, 4]);
        expect(v.zeichnungen.map(f => f.slot)).toEqual([4]);
        expect(v.vonHand.map(f => f.slot)).toEqual([5]);
        expect(v.beispielZeichnung).toBe('<svg><path d="M0 0 L9 9"/></svg>');
        expect(vorschauAus(TEST)).toMatchObject({ zeichnungen: [], vonHand: [], beispielZeichnung: '' });
    });

    it('sieht Lücken im ersten gezählten Versuch', () => {
        const v = vorschauAus({ ...TEST, attempts: [TEST.attempts[0]] });
        expect(v.ohneErwartung.map(f => f.slot)).toEqual([3]);
        expect(v.mitBild.map(f => f.slot)).toEqual([3]);
    });
});

describe('musterloesungAusMoodle', () => {
    it('macht je Freitextfrage eine Aufgabe mit Punkten und Erwartungshorizont', () => {
        const text = musterloesungAusMoodle('Probetest', vorschauAus({ ...TEST, attempts: [TEST.attempts[0]] }).freitext);
        expect(text).toContain('# Probetest');
        expect(text).toContain('## Aufgabe 1 (2 P)\n\nErkläre Begriff 1.');
        expect(text).toContain('**Erwartungshorizont:**\n\nErwartet: Merkmal 1');
        // Nummer wie in Moodle: Frage 2 ist Multiple Choice, die zweite Freitextfrage ist Frage 3.
        expect(text).toContain('## Aufgabe 3 (2 P)');
        expect(text).not.toContain('Aufgabe 2');
        expect(text).toContain('(in Moodle nicht hinterlegt)');
        expect(text).not.toContain('Frage 2');
    });
});

describe('arbeitenAusMoodle', () => {
    const aufgaben = [{ name: 'Aufgabe 1', maxPoints: 2 }, { name: 'Aufgabe 3', maxPoints: 2 }];

    it('passt die Aufgabenstruktur, bekommt jede Arbeit ihre Antworten direkt', () => {
        const [a, b] = arbeitenAusMoodle(7, TEST, aufgaben);
        expect(a).toMatchObject({ originalName: 'Person 2', status: 'pending', ocrDone: true, moodle: { cmid: 7, attemptid: 12 } });
        expect(a.tasks).toEqual([{ name: 'Aufgabe 1', content: '[unbeantwortet]' }, { name: 'Aufgabe 3', content: 'Antwort 3' }]);
        expect(a.moodle?.slots).toEqual([{ slot: 1, aufgabe: 'Aufgabe 1', punkte: 2 }, { slot: 3, aufgabe: 'Aufgabe 3', punkte: 2 }]);
        expect(abschnittDerAufgabe(a.fileText ?? '', 'Aufgabe 3')?.trim()).toBe('Antwort 3');
        expect(b.tasks?.[0].content).toBe('Zweiter Versuch');
    });

    it('passt sie nicht, geht der Text mit Fragenköpfen in die Zuordnung', () => {
        const [a] = arbeitenAusMoodle(7, TEST, [{ name: 'Nur eine' }]);
        expect(a.tasks).toBeUndefined();
        expect(a.ocrDone).toBe(false);
        expect(a.fileText).toBe('=== MOODLE: Frage 1: Frage 1 ===\n[unbeantwortet]\n\n=== MOODLE: Frage 3: Frage 3 ===\nAntwort 3');
        expect(a.moodle?.slots).toEqual([{ slot: 1, punkte: 2 }, { slot: 3, punkte: 2 }]);
    });

    it('eine Zeichnung steht als Platzhalter in der Aufgabe, bis sie gelesen ist', () => {
        const svg = '<svg><path d="M0 0 L9 9"/></svg>';
        const mitZeichnung: MoodleVersuche = { quizname: 'Z', attempts: [versuch(21, 1, 1, [frage(1), frage(2, { qtype: 'drawing', response: '', drawing: svg })])] };
        const zweiFragen = [{ name: 'Aufgabe 1', maxPoints: 2 }, { name: 'Aufgabe 2', maxPoints: 2 }];
        const [a] = arbeitenAusMoodle(7, mitZeichnung, zweiFragen);
        expect(a.tasks?.[1].content).toBe('[Zeichnung aus Moodle, Frage 2: wird gelesen]');
        expect(a.moodle?.slots[1]).toEqual({ slot: 2, aufgabe: 'Aufgabe 2', punkte: 2, zeichnung: svg });
        expect(a.ocrDone).toBe(false);
        const [b] = arbeitenAusMoodle(7, mitZeichnung, null);
        expect(b.fileText).toContain('=== MOODLE: Frage 2: Frage 2 ===\n[Zeichnung aus Moodle, Frage 2: wird gelesen]');
        // Leer abgegeben: keine Zeichnung, also nichts zu lesen.
        const [c] = arbeitenAusMoodle(7, { quizname: 'Z', attempts: [versuch(22, 2, 1, [frage(1), frage(2, { qtype: 'drawing', response: '' })])] }, zweiFragen);
        expect(c.tasks?.[1].content).toBe('[unbeantwortet]');
        expect(c.ocrDone).toBe(true);
    });

    it('eine Frage mit Teilaufgaben geht in die Zuordnung, die Kennung merkt sich die Teilaufgaben', () => {
        const teile = [
            { name: 'Aufgabe 1a', hauptaufgabe: { name: 'Aufgabe 1', stamm: 'Ausgangslage' } },
            { name: 'Aufgabe 1b', hauptaufgabe: { name: 'Aufgabe 1', stamm: 'Ausgangslage' } },
            { name: 'Aufgabe 3' },
        ];
        const [a] = arbeitenAusMoodle(7, TEST, teile);
        expect(a.tasks).toBeUndefined();
        expect(a.ocrDone).toBe(false);
        expect(a.moodle?.slots).toEqual([{ slot: 1, teilaufgaben: ['Aufgabe 1a', 'Aufgabe 1b'], punkte: 2 }, { slot: 3, aufgabe: 'Aufgabe 3', punkte: 2 }]);
    });

    it('ordnet nicht zu, wenn die Nummern kein lückenloses Bild ergeben', () => {
        // Gleiche Anzahl, aber Frage 3 hat keine Aufgabe: früher landete „Aufgabe 1b“ in der zweiten Freitextfrage.
        const [a] = arbeitenAusMoodle(7, TEST, [{ name: 'Aufgabe 1a' }, { name: 'Aufgabe 1b' }]);
        expect(a.moodle?.slots).toEqual([{ slot: 1, punkte: 2 }, { slot: 3, punkte: 2 }]);
        expect(aufgabenJeFrage([{ name: 'Aufgabe 3' }, { name: 'Aufgabe 1' }], [1, 2])).toBeNull();
        expect(aufgabenJeFrage([{ name: 'Aufgabe 2' }, { name: 'Aufgabe 1' }], [1, 2])).toEqual([['Aufgabe 1'], ['Aufgabe 2']]);
        // Die Nummern sind die aus Moodle, nicht die Plätze unter den Freitextfragen.
        expect(aufgabenJeFrage([{ name: 'Aufgabe 4' }, { name: 'Aufgabe 2b' }, { name: 'Aufgabe 2a' }], [2, 4])).toEqual([['Aufgabe 2b', 'Aufgabe 2a'], ['Aufgabe 4']]);
        expect(aufgabenJeFrage([{ name: 'Aufgabe 1' }, { name: 'Aufgabe 2' }], [2, 4])).toBeNull();
    });

    it('Aufgaben ohne Nummer: wie bisher eins zu eins bei gleicher Anzahl', () => {
        const [a] = arbeitenAusMoodle(7, TEST, [{ name: 'Erste' }, { name: 'Zweite' }]);
        expect(a.moodle?.slots).toEqual([{ slot: 1, aufgabe: 'Erste', punkte: 2 }, { slot: 3, aufgabe: 'Zweite', punkte: 2 }]);
    });

    it('ohne Musterlösung aus Moodle ebenso', () => {
        expect(arbeitenAusMoodle(7, TEST, null)[0].tasks).toBeUndefined();
    });
});

describe('gemischter Test: Moodle bewertet, Koreki übernimmt', () => {
    // Frage 1 Multiple Choice, dann eine Beschreibung ohne Nummer, Frage 2 Freitext, Frage 3 Kurzantwort
    // (noch nicht bewertet), Frage 4 Zuordnung ohne Punkte.
    const GEMISCHT: MoodleVersuche = {
        quizname: 'Gemischt',
        attempts: [versuch(31, 5, 1, [
            frage(1, { qtype: 'multichoice', autograded: true, mark: 1.5, maxmark: 2, response: 'Ohm', questiontext: 'Welche Einheit?' }),
            frage(2, { qtype: 'description', maxmark: 0, response: '' }),
            frage(3, { response: 'Weil der Strom fließt.' }),
            frage(4, { qtype: 'shortanswer', autograded: true, mark: null, maxmark: 1, response: '', state: 'needsgrading' }),
            frage(5, { qtype: 'match', autograded: true, mark: 0, maxmark: 0, response: 'A-B' }),
        ])],
    };

    it('nummeriert wie Moodle: Beschreibungen zählen nicht', () => {
        const v = vorschauAus(GEMISCHT);
        expect(v.freitext.map(f => [f.slot, f.nummer])).toEqual([[3, 2]]);
        expect(v.fragen).toBe(4);
        expect(v.vonMoodle.map(f => [f.slot, f.nummer])).toEqual([[1, 1], [4, 3]]);
        expect(musterloesungAusMoodle('Gemischt', v.freitext)).toContain('## Aufgabe 2 (2 P)');
    });

    it('übernimmt die Moodle-Punkte als feste Aufgaben, ohne sie der KI zu geben', () => {
        const [a] = arbeitenAusMoodle(7, GEMISCHT, [{ name: 'Aufgabe 2', maxPoints: 2 }]);
        expect(a.tasks).toEqual([{ name: 'Aufgabe 2', content: 'Weil der Strom fließt.' }]);
        expect(a.fileText).not.toContain('Ohm');
        expect(a.moodle?.slots).toEqual([{ slot: 3, aufgabe: 'Aufgabe 2', punkte: 2 }]);
        expect(a.moodle?.feste).toEqual([
            { name: 'Aufgabe 1', content: 'Ohm', pointsObtained: 1.5, maxPoints: 2, feedback: 'Von Moodle bewertet.', vonMoodle: { frage: 'Welche Einheit?', max: 2 } },
            // Nicht bewertet: keine Punkte, kein Maximum — nichts geraten.
            { name: 'Aufgabe 3', content: '[unbeantwortet]', feedback: 'In Moodle noch nicht bewertet – zählt hier nicht mit.', vonMoodle: { frage: 'Erkläre Begriff 4.', max: 1, offen: true } },
        ]);
    });

    it('ohne Musterlösung aus Moodle stehen in den Fragenköpfen die Moodle-Nummern', () => {
        const [a] = arbeitenAusMoodle(7, GEMISCHT, null);
        expect(a.fileText).toBe('=== MOODLE: Frage 2: Frage 3 ===\nWeil der Strom fließt.');
        expect(a.moodle?.feste?.map(t => t.name)).toEqual(['Aufgabe 1', 'Aufgabe 3']);
    });

    it('nicht beantwortet zählt wie in Moodle als 0 im Maximum; nur noch nicht bewertet bleibt draußen', () => {
        const leer = (state: string) => arbeitenAusMoodle(7, { quizname: 'L', attempts: [versuch(33, 7, 1, [
            frage(1, { qtype: 'multichoice', autograded: true, mark: null, maxmark: 2, response: '', state }), frage(2),
        ])] }, null)[0].moodle?.feste?.[0];
        expect(leer('gaveup')).toMatchObject({ pointsObtained: 0, maxPoints: 2, feedback: 'Von Moodle bewertet.' });
        expect(leer('mangaveup')).toMatchObject({ pointsObtained: 0, maxPoints: 2 });
        expect(leer('needsgrading')?.vonMoodle?.offen).toBe(true);
        expect(leer('needsgrading')?.maxPoints).toBeUndefined();
    });

    it('ein reiner Freitext-Test hat keine festen Aufgaben', () => {
        const [a] = arbeitenAusMoodle(7, { quizname: 'F', attempts: [versuch(32, 6, 1, [frage(1)])] }, null);
        expect(a.moodle?.feste).toBeUndefined();
    });
});

describe('ohneSchonGeladene', () => {
    it('erkennt geladene Versuche an der Moodle-Kennung, nicht am Namen', () => {
        const neue = arbeitenAusMoodle(7, TEST, null);
        const { neu, doppelt } = ohneSchonGeladene(neue, [{ ...neue[0], originalName: 'umbenannt' }]);
        expect(neu.map(a => a.moodle?.attemptid)).toEqual([13]);
        expect(doppelt).toBe(1);
    });
});
