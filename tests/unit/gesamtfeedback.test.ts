import { anpassungsAuftrag, geaenderteAufgaben, geaendertNachGesamtfeedback, mitGesamtfeedback, mitNeuenAufgaben, veraltetHinweis } from '../../src/lib/gesamtfeedback';
import type { Task } from '../../src/lib/logic';
import type { Analysis } from '../../src/lib/excel/types';

const aufgaben: Task[] = [
    { name: 'Aufgabe 1', pointsObtained: 2, maxPoints: 4, feedback: '[r] Gut.' },
    { name: 'Aufgabe 2', pointsObtained: 1, maxPoints: 3, feedback: '[f] Einheit fehlt.' }
];
const ergebnis: Analysis = { overallFeedback: 'Solide Arbeit.', overallMatchPercentage: 3 / 7 * 100, tasks: aufgaben };

describe('Gesamtfeedback', () => {
    it('vermerkt Aufgaben, deren Punkte oder Feedback sich aendern', () => {
        const neu = [aufgaben[0], { ...aufgaben[1], pointsObtained: 2 }];
        expect(geaenderteAufgaben(aufgaben, neu)).toEqual(['Aufgabe 2']);
        expect(geaenderteAufgaben(aufgaben, [{ ...aufgaben[0], feedback: '[r] Sehr gut.' }, aufgaben[1]])).toEqual(['Aufgabe 1']);
    });

    it('zaehlt erkannten Schuelertext und den Kulanz-Haken allein nicht als Aenderung', () => {
        const neu = [{ ...aufgaben[0], content: 'berichtigt' }, { ...aufgaben[1], kulanz: true }];
        expect(geaenderteAufgaben(aufgaben, neu)).toEqual([]);
    });

    it('sammelt Aenderungen ueber mehrere Schritte, ohne Doppelte, und rechnet den Prozentwert neu', () => {
        const schritt1 = mitNeuenAufgaben(ergebnis, [aufgaben[0], { ...aufgaben[1], pointsObtained: 3 }]);
        const schritt2 = mitNeuenAufgaben(schritt1, [{ ...aufgaben[0], pointsObtained: 4 }, { ...aufgaben[1], pointsObtained: 2 }]);
        expect(schritt2.geaendertNachGesamtfeedback).toEqual(['Aufgabe 2', 'Aufgabe 1']);
        expect(schritt2.overallMatchPercentage).toBeCloseTo(6 / 7 * 100);
        expect(schritt2.overallFeedback).toBe('Solide Arbeit.');
    });

    it('legt ohne Aenderung kein leeres Feld an', () => {
        expect(mitNeuenAufgaben(ergebnis, aufgaben)).not.toHaveProperty('geaendertNachGesamtfeedback');
    });

    it('bearbeiten oder bestaetigen leert den Vermerk', () => {
        const veraendert = mitNeuenAufgaben(ergebnis, [aufgaben[0], { ...aufgaben[1], pointsObtained: 3 }]);
        const bestaetigt = mitGesamtfeedback(veraendert, 'Solide Arbeit.');
        // Leer, nicht weg: sonst kaeme der aus den Punkten abgeleitete Hinweis zurueck.
        expect(bestaetigt.geaendertNachGesamtfeedback).toEqual([]);
        expect(veraltetHinweis(bestaetigt)).toBe('');
        expect(mitGesamtfeedback(veraendert, 'Neu.').overallFeedback).toBe('Neu.');
    });

    it('leitet den Vermerk bei frueher gespeicherten Korrekturen aus den Punkten ab', () => {
        const alt: Analysis = { ...ergebnis, tasks: [aufgaben[0], { ...aufgaben[1], pointsObtained: 3, kiPunkte: 1 }] };
        expect(geaendertNachGesamtfeedback(alt)).toEqual(['Aufgabe 2']);
        expect(veraltetHinweis(alt)).toBe('Vor deinen Änderungen an Aufgabe 2 geschrieben.');
        // Weitere Aenderung: der abgeleitete Eintrag bleibt, der neue kommt dazu.
        const weiter = mitNeuenAufgaben(alt, [{ ...aufgaben[0], feedback: '[r] Sehr gut.' }, alt.tasks![1]]);
        expect(weiter.geaendertNachGesamtfeedback).toEqual(['Aufgabe 2', 'Aufgabe 1']);
    });

    it('nennt die geaenderten Aufgaben im Hinweis', () => {
        expect(veraltetHinweis(ergebnis)).toBe('');
        expect(veraltetHinweis({ geaendertNachGesamtfeedback: ['Aufgabe 2'] })).toBe('Vor deinen Änderungen an Aufgabe 2 geschrieben.');
        expect(veraltetHinweis({ geaendertNachGesamtfeedback: ['Aufgabe 1', 'Aufgabe 2', 'Aufgabe 3'] }))
            .toBe('Vor deinen Änderungen an Aufgabe 1, Aufgabe 2 und Aufgabe 3 geschrieben.');
    });

    it('schickt zum Anpassen nur Tatsachen der Lehrkraft, keine Schuelerantworten', () => {
        const alt: Analysis = {
            ...ergebnis,
            tasks: [{ ...aufgaben[0], content: 'Antwort des Schuelers' }, { ...aufgaben[1], pointsObtained: 3, kiPunkte: 1 }]
        };
        const auftrag = anpassungsAuftrag(alt);
        expect(auftrag.gesamtfeedback).toBe('Solide Arbeit.');
        expect(auftrag.aufgaben).toEqual([
            { name: 'Aufgabe 1', punkte: 2, maxPunkte: 4, feedback: '[r] Gut.', geaendert: false },
            { name: 'Aufgabe 2', punkte: 3, maxPunkte: 3, kiPunkte: 1, feedback: '[f] Einheit fehlt.', geaendert: true }
        ]);
        expect(JSON.stringify(auftrag)).not.toContain('Antwort des Schuelers');
    });
});
