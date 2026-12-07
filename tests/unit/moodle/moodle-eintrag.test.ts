/**
 * Was von einer Arbeit nach Moodle geht (Layer 1). Alle Werte erfunden.
 *
 * Zusicherungen: nur geprüfte Arbeiten; nur mit bekannter Zuordnung Frage → Aufgabe; keine Umrechnung
 * bei abweichenden Höchstpunkten; eine nach dem Eintragen geänderte Arbeit fällt auf.
 */
import type { BatchFile } from '@/types';
import { alsMoodleKommentar, ausgelassenText, eintragPlanFuer, eintragStand } from '@/lib/moodle/moodle-eintrag';
import { KI_HINWEIS_KURZ } from '@/lib/ai-disclosure';

const KZ = `<br><br><em>${KI_HINWEIS_KURZ}</em>`;

const arbeit = (teil: Partial<BatchFile> = {}): BatchFile => ({
    name: 'Schüler #1', status: 'done', error: null, geprueft: true,
    result: {
        tasks: [
            { name: 'Aufgabe 1', pointsObtained: 1.5, maxPoints: 2, feedback: 'Formel stimmt.\nEinheit fehlt.' },
            { name: 'Aufgabe 2', pointsObtained: '2', maxPoints: '2', feedback: '' },
        ],
    } as unknown as BatchFile['result'],
    moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1, aufgabe: 'Aufgabe 1', punkte: 2 }, { slot: 3, aufgabe: 'Aufgabe 2', punkte: 2 }] },
    ...teil,
});

describe('eintragPlanFuer', () => {
    it('macht aus einer geprüften Arbeit je Frage Punkte und Kommentar', () => {
        const plan = eintragPlanFuer(arbeit());
        expect(plan).toMatchObject({ art: 'bereit' });
        if (plan?.art !== 'bereit') return;
        expect(plan.bewertungen).toEqual([
            { slot: 1, aufgabe: 'Aufgabe 1', punkte: 1.5, max: 2, kommentar: 'Formel stimmt.<br>Einheit fehlt.' + KZ },
            { slot: 3, aufgabe: 'Aufgabe 2', punkte: 2, max: 2, kommentar: '' },
        ]);
    });

    it('lässt unkorrigierte und fremde Arbeiten aus — ungeprüfte nicht, nach denen fragt das Eintragen', () => {
        expect(eintragPlanFuer(arbeit({ geprueft: false }))).toMatchObject({ art: 'bereit' });
        expect(eintragPlanFuer(arbeit({ status: 'pending', result: null }))).toEqual({ art: 'nicht-korrigiert' });
        expect(eintragPlanFuer(arbeit({ moodle: undefined }))).toBeNull();
    });

    it('rät nicht, wenn die Zuordnung Frage → Aufgabe fehlt', () => {
        expect(eintragPlanFuer(arbeit({ moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1 }, { slot: 3 }] } }))).toEqual({ art: 'ohne-zuordnung' });
    });

    it('fasst Teilaufgaben zu einer Frage zusammen: Punkte summiert, Feedback untereinander', () => {
        const mitTeilen = arbeit({
            result: { tasks: [
                { name: 'Aufgabe 1a', pointsObtained: 2, maxPoints: 2, feedback: 'Richtig.' },
                { name: 'Aufgabe 1b', pointsObtained: '0,5', maxPoints: 2, feedback: '' },
                { name: 'Aufgabe 1c', pointsObtained: 1, maxPoints: 2, feedback: 'Falscher Wert.' },
            ] } as unknown as BatchFile['result'],
            moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1, teilaufgaben: ['Aufgabe 1a', 'Aufgabe 1b', 'Aufgabe 1c'], punkte: 6 }] },
        });
        const plan = eintragPlanFuer(mitTeilen);
        expect(plan).toEqual({
            art: 'bereit',
            bewertungen: [{ slot: 1, aufgabe: 'Aufgabe 1a, Aufgabe 1b, Aufgabe 1c', punkte: 3.5, max: 6,
                kommentar: '<strong>Aufgabe 1a</strong><br>Richtig.<br><br><strong>Aufgabe 1c</strong><br>Falscher Wert.' + KZ }],
            abdruck: expect.any(String),
        });
    });

    it('trägt Teilaufgaben nicht ein, wenn ihre Summe nicht zu Moodle passt oder eine fehlt', () => {
        const slots = (punkte: number, teilaufgaben = ['Aufgabe 1', 'Aufgabe 2']) => ({ moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1, teilaufgaben, punkte }] } });
        expect(eintragPlanFuer(arbeit(slots(5)))).toEqual({ art: 'abweichung', grund: '„Aufgabe 1, Aufgabe 2“ hat in Koreki 4 P, in Moodle 5 P.' });
        expect(eintragPlanFuer(arbeit(slots(4, ['Aufgabe 1', 'Aufgabe 9'])))).toEqual({ art: 'abweichung', grund: '„Aufgabe 9“ fehlt im Ergebnis.' });
        expect(eintragPlanFuer(arbeit(slots(4)))).toMatchObject({ art: 'bereit' });
    });

    it('rechnet abweichende Höchstpunkte nicht um', () => {
        const plan = eintragPlanFuer(arbeit({ moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1, aufgabe: 'Aufgabe 1', punkte: 4 }] } }));
        expect(plan).toEqual({ art: 'abweichung', grund: '„Aufgabe 1“ hat in Koreki 2 P, in Moodle 4 P.' });
    });

    it('meldet eine Aufgabe, die im Ergebnis fehlt', () => {
        const plan = eintragPlanFuer(arbeit({ moodle: { cmid: 7, attemptid: 12, slots: [{ slot: 1, aufgabe: 'Aufgabe 9', punkte: 2 }] } }));
        expect(plan).toMatchObject({ art: 'abweichung' });
    });
});

describe('eintragStand', () => {
    it('erkennt, ob Moodle noch zeigt, was Koreki zeigt', () => {
        const plan = eintragPlanFuer(arbeit());
        const abdruck = plan?.art === 'bereit' ? plan.abdruck : '';
        const eingetragen = arbeit({ moodle: { ...arbeit().moodle!, eingetragen: { am: '2026-12-06T10:00:00Z', abdruck } } });
        expect(eintragStand(arbeit())).toBeNull();
        expect(eintragStand(eingetragen)).toBe('eingetragen');

        const geaendert = { ...eingetragen, result: { tasks: [{ ...eingetragen.result!.tasks![0], pointsObtained: 2 }, eingetragen.result!.tasks![1]] } } as BatchFile;
        expect(eintragStand(geaendert)).toBe('geaendert');
    });
});

describe('alsMoodleKommentar', () => {
    it('entschärft HTML und erhält Zeilenumbrüche', () => {
        expect(alsMoodleKommentar({ name: 'A', feedback: 'a < b & "c"\nweiter' })).toBe('a &lt; b &amp; &quot;c&quot;<br>weiter' + KZ);
        expect(alsMoodleKommentar({ name: 'A' })).toBe('');
    });

    it('geht den Weg aller Schüler-Ausgaben: ohne Rechenketten-Block, mit Kulanz-Zeile', () => {
        const feedback = '[📐 CalcTrace Engine - Mathematischer Abgleich]\n\n| Schritt | Wert |\n|:--|:--|\n| 1 | 9 |\n\n---\n\n[r] Ansatz stimmt.';
        const kommentar = alsMoodleKommentar({ name: 'A', feedback, pointsObtained: 2, kiPunkte: 1.5, kulanz: true, maxPoints: 2 });
        expect(kommentar).toBe('[r] Ansatz stimmt.<br><br>+0,5 P aus Kulanz' + KZ);
    });
});

describe('ausgelassenText', () => {
    it('fasst die Gründe zusammen', () => {
        expect(ausgelassenText([{ art: 'nicht-korrigiert' }, { art: 'nicht-korrigiert' }, { art: 'ohne-zuordnung' }]))
            .toBe('2 Arbeiten: noch nicht korrigiert\n1 Arbeit: Koreki weiß nicht, welche Aufgabe zu welcher Moodle-Frage gehört (eigene Musterlösung, oder Aufgaben ohne Fragennummer)');
    });
});
