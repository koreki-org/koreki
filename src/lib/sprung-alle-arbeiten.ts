/**
 * Wann die Einrichtung von selbst zu „Alle Arbeiten“ wechselt (01.12.2026, Andreas).
 *
 * Bis dahin geschah das nur beim ersten Start der App (`useAnsicht`: Einrichtung,
 * solange etwas fehlt). Nach „Neue Korrektur“ blieb die Einrichtung offen
 * (`useNeueKorrektur` haelt sie ausdruecklich offen), und man musste nach dem
 * Hochladen auf „Weiter zu Alle Arbeiten“ klicken.
 *
 * Regel: Sobald Musterloesung UND Arbeiten da sind und gerade etwas dazukam —
 * neue Arbeiten oder die erste Musterloesung —, geht es zu „Alle Arbeiten“. Dort
 * steht der Fortschritt des Ladens je Arbeit. Fehlt die Musterloesung noch,
 * bleibt die Einrichtung: Korrigieren ginge ohnehin nicht.
 *
 * Bewusst KEIN Sprung, wenn eine Musterloesung ERSETZT wird (vorher und nachher
 * eine da): Dann will man die neue Aufgabenstruktur pruefen.
 */
export interface EinrichtungStand {
    anzahlArbeiten: number;
    hatMusterloesung: boolean;
}

export function sollZuAlleArbeiten(vorher: EinrichtungStand, jetzt: EinrichtungStand): boolean {
    if (!jetzt.hatMusterloesung || jetzt.anzahlArbeiten === 0) return false;
    const neueArbeiten = jetzt.anzahlArbeiten > vorher.anzahlArbeiten;
    const ersteMusterloesung = !vorher.hatMusterloesung;
    return neueArbeiten || ersteMusterloesung;
}
