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
        expect(text).toContain('## Aufgabe 2 (2 P)');
        expect(text).toContain('(in Moodle nicht hinterlegt)');
        expect(text).not.toContain('Frage 2');
    });
});

describe('arbeitenAusMoodle', () => {
    const aufgaben = [{ name: 'Aufgabe 1', maxPoints: 2 }, { name: 'Aufgabe 2', maxPoints: 2 }];

    it('passt die Aufgabenstruktur, bekommt jede Arbeit ihre Antworten direkt', () => {
        const [a, b] = arbeitenAusMoodle(7, TEST, aufgaben);
        expect(a).toMatchObject({ originalName: 'Person 2', status: 'pending', ocrDone: true, moodle: { cmid: 7, attemptid: 12 } });
        expect(a.tasks).toEqual([{ name: 'Aufgabe 1', content: '[unbeantwortet]' }, { name: 'Aufgabe 2', content: 'Antwort 3' }]);
        expect(a.moodle?.slots).toEqual([{ slot: 1, aufgabe: 'Aufgabe 1', punkte: 2 }, { slot: 3, aufgabe: 'Aufgabe 2', punkte: 2 }]);
        expect(abschnittDerAufgabe(a.fileText ?? '', 'Aufgabe 2')?.trim()).toBe('Antwort 3');
        expect(b.tasks?.[0].content).toBe('Zweiter Versuch');
    });

    it('passt sie nicht, geht der Text mit Fragenköpfen in die Zuordnung', () => {
        const [a] = arbeitenAusMoodle(7, TEST, [{ name: 'Nur eine' }]);
        expect(a.tasks).toBeUndefined();
        expect(a.ocrDone).toBe(false);
        expect(a.fileText).toBe('=== MOODLE: Frage 1: Frage 1 ===\n[unbeantwortet]\n\n=== MOODLE: Frage 2: Frage 3 ===\nAntwort 3');
        expect(a.moodle?.slots).toEqual([{ slot: 1, punkte: 2 }, { slot: 3, punkte: 2 }]);
    });

    it('eine Zeichnung steht als Platzhalter in der Aufgabe, bis sie gelesen ist', () => {
        const svg = '<svg><path d="M0 0 L9 9"/></svg>';
        const mitZeichnung: MoodleVersuche = { quizname: 'Z', attempts: [versuch(21, 1, 1, [frage(1), frage(2, { qtype: 'drawing', response: '', drawing: svg })])] };
        const [a] = arbeitenAusMoodle(7, mitZeichnung, aufgaben);
        expect(a.tasks?.[1].content).toBe('[Zeichnung aus Moodle, Frage 2: wird gelesen]');
        expect(a.moodle?.slots[1]).toEqual({ slot: 2, aufgabe: 'Aufgabe 2', punkte: 2, zeichnung: svg });
        expect(a.ocrDone).toBe(false);
        const [b] = arbeitenAusMoodle(7, mitZeichnung, null);
        expect(b.fileText).toContain('=== MOODLE: Frage 2: Frage 2 ===\n[Zeichnung aus Moodle, Frage 2: wird gelesen]');
        // Leer abgegeben: keine Zeichnung, also nichts zu lesen.
        const [c] = arbeitenAusMoodle(7, { quizname: 'Z', attempts: [versuch(22, 2, 1, [frage(1), frage(2, { qtype: 'drawing', response: '' })])] }, aufgaben);
        expect(c.tasks?.[1].content).toBe('[unbeantwortet]');
        expect(c.ocrDone).toBe(true);
    });

    it('eine Frage mit Teilaufgaben geht in die Zuordnung, die Kennung merkt sich die Teilaufgaben', () => {
        const teile = [
            { name: 'Aufgabe 1a', hauptaufgabe: { name: 'Aufgabe 1', stamm: 'Ausgangslage' } },
            { name: 'Aufgabe 1b', hauptaufgabe: { name: 'Aufgabe 1', stamm: 'Ausgangslage' } },
            { name: 'Aufgabe 2' },
        ];
        const [a] = arbeitenAusMoodle(7, TEST, teile);
        expect(a.tasks).toBeUndefined();
        expect(a.ocrDone).toBe(false);
        expect(a.moodle?.slots).toEqual([{ slot: 1, teilaufgaben: ['Aufgabe 1a', 'Aufgabe 1b'], punkte: 2 }, { slot: 3, aufgabe: 'Aufgabe 2', punkte: 2 }]);
    });

    it('ordnet nicht zu, wenn die Nummern kein lückenloses Bild ergeben', () => {
        // Gleiche Anzahl, aber Frage 2 hat keine Aufgabe: früher landete „Aufgabe 1b“ in Frage 2.
        const [a] = arbeitenAusMoodle(7, TEST, [{ name: 'Aufgabe 1a' }, { name: 'Aufgabe 1b' }]);
        expect(a.moodle?.slots).toEqual([{ slot: 1, punkte: 2 }, { slot: 3, punkte: 2 }]);
        expect(aufgabenJeFrage([{ name: 'Aufgabe 3' }, { name: 'Aufgabe 1' }], 2)).toBeNull();
        expect(aufgabenJeFrage([{ name: 'Aufgabe 2' }, { name: 'Aufgabe 1' }], 2)).toEqual([['Aufgabe 1'], ['Aufgabe 2']]);
    });

    it('Aufgaben ohne Nummer: wie bisher eins zu eins bei gleicher Anzahl', () => {
        const [a] = arbeitenAusMoodle(7, TEST, [{ name: 'Erste' }, { name: 'Zweite' }]);
        expect(a.moodle?.slots).toEqual([{ slot: 1, aufgabe: 'Erste', punkte: 2 }, { slot: 3, aufgabe: 'Zweite', punkte: 2 }]);
    });

    it('ohne Musterlösung aus Moodle ebenso', () => {
        expect(arbeitenAusMoodle(7, TEST, null)[0].tasks).toBeUndefined();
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
