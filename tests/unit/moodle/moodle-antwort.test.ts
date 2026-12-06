import { MoodleFehler, verbindungsTestAus, werteMoodleAntwortAus } from '@/lib/moodle/moodle-antwort';
import { testListeSchema } from '@/lib/moodle/moodle-schemas';

/**
 * Moodles Antworten auswerten (Layer 1) — dieselbe Auswertung auf Desktop und Server.
 * Moodle meldet Fehler mit HTTP 200 und einem Rumpf mit `exception`; die Lehrkraft soll eine
 * Meldung sehen, mit der sie etwas anfangen kann. Alle Werte erfunden.
 */
const fehlerVon = (fn: () => unknown): MoodleFehler => {
    try {
        fn();
    } catch (err) {
        if (err instanceof MoodleFehler) return err;
        throw err;
    }
    throw new Error('kein Fehler geworfen');
};

const json = (wert: unknown) => JSON.stringify(wert);

describe('werteMoodleAntwortAus', () => {
    it('liefert die geprüfte Antwort', () => {
        const tests = werteMoodleAntwortAus(json({ quizzes: [{ cmid: 7, name: 'KA 1', courseid: 2, coursename: 'Physik', finished: 3, ungraded: 1 }] }), testListeSchema);
        expect(tests.quizzes[0].cmid).toBe(7);
    });

    it('meldet einen unbekannten Schlüssel verständlich', () => {
        const fehler = fehlerVon(() => werteMoodleAntwortAus(json({ exception: 'moodle_exception', errorcode: 'invalidtoken' }), testListeSchema));
        expect(fehler.art).toBe('schluessel');
        expect(fehler.message).toMatch(/Sicherheitsschlüssel/);
    });

    it('verweist bei fehlenden Rechten auf die Rolle', () => {
        const fehler = fehlerVon(() => werteMoodleAntwortAus(json({ exception: 'webservice_access_exception', errorcode: 'accessexception' }), testListeSchema));
        expect(fehler.art).toBe('rechte');
        expect(fehler.message).toMatch(/Rolle „Koreki“/);
    });

    it('reicht andere Moodle-Fehler mit Moodles Text durch', () => {
        const fehler = fehlerVon(() => werteMoodleAntwortAus(json({ exception: 'moodle_exception', errorcode: 'error_markrange', message: 'Die Punkte müssen zwischen 0 und 3 liegen.' }), testListeSchema));
        expect(fehler).toMatchObject({ art: 'moodle', message: 'Moodle meldet: Die Punkte müssen zwischen 0 und 3 liegen.' });
    });

    it('erkennt eine HTML-Seite statt Moodle', () => {
        expect(fehlerVon(() => werteMoodleAntwortAus('<html>Anmeldung</html>', testListeSchema)).art).toBe('kein-moodle');
    });

    it('lässt eine unerwartete Antwort nicht als Testliste durch', () => {
        const fehler = fehlerVon(() => werteMoodleAntwortAus(json({ quizzes: [{ cmid: 'elf' }] }), testListeSchema));
        expect(fehler.art).toBe('plugin');
        expect(fehler.message).toMatch(/Version 0\.2/);
    });
});

describe('verbindungsTestAus', () => {
    it('nennt Seite, Nutzer und fehlende Plugin-Funktionen', () => {
        expect(verbindungsTestAus({
            sitename: 'Moodle der Musterschule',
            fullname: 'Erika Beispiel',
            functions: [{ name: 'core_webservice_get_site_info' }, { name: 'local_koreki_get_attempts' }, { name: 'local_koreki_grade' }],
        })).toEqual({ seite: 'Moodle der Musterschule', nutzer: 'Erika Beispiel', fehlendeFunktionen: ['local_koreki_list_quizzes'] });
    });
});
