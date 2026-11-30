import type { Task } from '../../src/types';
import {
    kiVorschlag, weichtVomVorschlagAb, kannKulanz, kulanzPunkte, mitNeuenPunkten, kulanzZeile, mitKulanzZeile,
} from '../../src/lib/kulanz';

// Erfundene Werte — keine Daten aus echten Klassenarbeiten.
const aufgabe: Task = { name: '2b', maxPoints: 3, pointsObtained: 2, feedback: 'Ansatz stimmt.' };

describe('Kulanz', () => {
    it('ohne Aenderung: Vorschlag = Punkte, keine Abweichung, keine Kulanz moeglich', () => {
        expect(kiVorschlag(aufgabe)).toBe(2);
        expect(weichtVomVorschlagAb(aufgabe)).toBe(false);
        expect(kannKulanz(aufgabe)).toBe(false);
        expect(kulanzPunkte({ ...aufgabe, kulanz: true })).toBe(0);
    });

    it('erstes Aendern merkt sich den Vorschlag der KI', () => {
        const neu = mitNeuenPunkten(aufgabe, 2.5);
        expect(neu.kiPunkte).toBe(2);
        expect(neu.pointsObtained).toBe(2.5);
        expect(weichtVomVorschlagAb(neu)).toBe(true);
        // Zweites Aendern ueberschreibt den gemerkten Vorschlag nicht.
        expect(mitNeuenPunkten(neu, 3).kiPunkte).toBe(2);
    });

    it('Kulanz = alles ueber dem Vorschlag, solange der Schalter an ist', () => {
        const neu = mitNeuenPunkten(mitNeuenPunkten(aufgabe, 3), 3, true);
        expect(neu.kulanz).toBe(true);
        expect(kulanzPunkte(neu)).toBe(1);
        expect(kulanzPunkte(mitNeuenPunkten(neu, 3, false))).toBe(0);
    });

    it('beim Erhoehen ist Kulanz zuerst angehakt', () => {
        const neu = mitNeuenPunkten(aufgabe, 2.5);
        expect(neu.kulanz).toBe(true);
        expect(kulanzPunkte(neu)).toBe(0.5);
    });

    it('ein herausgenommener Haken bleibt beim weiteren Erhoehen draussen', () => {
        const korrigiert = mitNeuenPunkten(mitNeuenPunkten(aufgabe, 2.5), 2.5, false);
        expect(korrigiert.kulanz).toBe(false);
        expect(mitNeuenPunkten(korrigiert, 3).kulanz).toBe(false);
        // Zurueck auf den Vorschlag: Die Entscheidung entfaellt, beim naechsten Erhoehen gilt wieder AN.
        const zurueck = mitNeuenPunkten(korrigiert, 2);
        expect(zurueck.kulanz).toBeUndefined();
        expect(mitNeuenPunkten(zurueck, 2.5).kulanz).toBe(true);
    });

    it('begrenzt auf die Hoechstpunktzahl und auf 0', () => {
        expect(mitNeuenPunkten(aufgabe, 4).pointsObtained).toBe(3);
        expect(mitNeuenPunkten(aufgabe, -1).pointsObtained).toBe(0);
        expect(mitNeuenPunkten({ ...aufgabe, maxPoints: undefined }, 7).pointsObtained).toBe(7);
    });

    it('Kulanz geht aus, sobald die Punkte nicht mehr ueber dem Vorschlag liegen', () => {
        const mitKulanz = mitNeuenPunkten(mitNeuenPunkten(aufgabe, 2.5), 2.5, true);
        expect(mitNeuenPunkten(mitKulanz, 2).kulanz).toBeUndefined();
        // Unter dem Vorschlag laesst sie sich gar nicht einschalten.
        expect(mitNeuenPunkten(aufgabe, 1.5, true).kulanz).toBeUndefined();
    });

    it('Zeile fuer Schueler mit Komma und unter dem Feedback', () => {
        const neu = mitNeuenPunkten(mitNeuenPunkten(aufgabe, 2.5), 2.5, true);
        expect(kulanzZeile(neu)).toBe('+0,5 P aus Kulanz');
        expect(mitKulanzZeile('Ansatz stimmt.', neu)).toBe('Ansatz stimmt.\n\n+0,5 P aus Kulanz');
        expect(mitKulanzZeile('', neu)).toBe('+0,5 P aus Kulanz');
        expect(mitKulanzZeile('Ansatz stimmt.', aufgabe)).toBe('Ansatz stimmt.');
    });
});
