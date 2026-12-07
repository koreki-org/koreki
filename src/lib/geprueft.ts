import type { BatchFile } from '../types';

/**
 * „Geprüft“ je Arbeit — freiwillig, fuer den Ueberblick (30.11.2026, Andreas).
 *
 * Wer zwischenspeichert oder unterbricht, sieht so, wie weit er ist. Jede
 * Markierung landet im Protokoll (`erzeugeGeprueftEintrag`) und belegt die
 * menschliche Aufsicht je Arbeit, nicht nur pauschal.
 *
 * Bewusst KEINE Pflicht: Die Sammelbestaetigung vor dem Export bleibt fuer alle,
 * die nicht einzeln markieren (s. `ExportToolbar`). Ein Haken je Arbeit, den man
 * setzen MUSS, waere ein mechanischer Klick, der nichts belegt.
 *
 * Gezaehlt werden nur korrigierte Arbeiten — nur dort gibt es etwas zu pruefen.
 */

const korrigiert = (f: BatchFile) => f.status === 'done' && !!f.result;

export interface PruefStand {
    geprueft: number;
    korrigiert: number;
}

export function pruefStand(arbeiten: BatchFile[]): PruefStand {
    const fertig = arbeiten.filter(korrigiert);
    return { geprueft: fertig.filter(f => f.geprueft).length, korrigiert: fertig.length };
}

/**
 * Die naechste korrigierte, noch nicht gepruefte Arbeit nach `ab` — am Ende
 * geht es vorn weiter. `null`, wenn keine mehr offen ist.
 */
export function naechsteUngepruefte(arbeiten: BatchFile[], ab: number): number | null {
    for (let schritt = 1; schritt <= arbeiten.length; schritt++) {
        const i = (ab + schritt) % arbeiten.length;
        if (i === ab) continue;
        if (korrigiert(arbeiten[i]) && !arbeiten[i].geprueft) return i;
    }
    return null;
}

/**
 * Die Bitte um Bestaetigung vor jeder Ausgabe der Noten — oder `null`, wenn sie entfaellt.
 *
 * Alle korrigierten Arbeiten einzeln geprueft: keine Bitte, das ist schon
 * bestaetigt. Teilweise: konkret, wie viele noch fehlen. Gar keine Haken: die
 * Sammelbitte. Gilt fuer den Export UND fuer „In Moodle eintragen“ (07.12.2026,
 * Andreas: „wie bei normalen Korrekturen nach geprueft fragen“).
 */
export function pruefBestaetigung(arbeiten: BatchFile[]): string | null {
    const { geprueft, korrigiert: anzahl } = pruefStand(arbeiten);
    if (anzahl > 0 && geprueft === anzahl) return null;
    if (geprueft === 0) return 'Bitte bestätige, dass du sie geprüft hast — die Verantwortung für die Noten liegt bei dir.';
    const offen = anzahl - geprueft;
    const wort = anzahl === 1 ? 'Arbeit' : 'Arbeiten';
    return `${offen} von ${anzahl} ${wort} ${offen === 1 ? 'ist' : 'sind'} noch nicht als geprüft markiert. Bitte bestätige, dass du alle geprüft hast — die Verantwortung für die Noten liegt bei dir.`;
}

/** Die Rueckfrage vor dem Export — oder `null`, wenn sie entfaellt (s. `pruefBestaetigung`). */
export function exportRueckfrage(arbeiten: BatchFile[]): string | null {
    const bitte = pruefBestaetigung(arbeiten);
    if (bitte === null || pruefStand(arbeiten).geprueft > 0) return bitte;
    const anzahl = pruefStand(arbeiten).korrigiert;
    return `Du exportierst die Bewertungen von ${anzahl} ${anzahl === 1 ? 'Arbeit' : 'Arbeiten'}. ${bitte}`;
}
