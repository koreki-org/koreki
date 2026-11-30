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
 * Die Rueckfrage vor dem Export — oder `null`, wenn sie entfaellt.
 *
 * Alle korrigierten Arbeiten einzeln geprueft: keine Frage, das ist schon
 * bestaetigt. Teilweise: konkret, wie viele noch fehlen. Gar keine Haken: die
 * bisherige Sammelfrage.
 */
export function exportRueckfrage(arbeiten: BatchFile[]): string | null {
    const { geprueft, korrigiert: anzahl } = pruefStand(arbeiten);
    if (anzahl > 0 && geprueft === anzahl) return null;
    const wort = anzahl === 1 ? 'Arbeit' : 'Arbeiten';
    if (geprueft === 0) {
        return `Du exportierst die Bewertungen von ${anzahl} ${wort}. Bitte bestätige, dass du sie geprüft hast — die Verantwortung für die Noten liegt bei dir.`;
    }
    const offen = anzahl - geprueft;
    return `${offen} von ${anzahl} ${wort} ${offen === 1 ? 'ist' : 'sind'} noch nicht als geprüft markiert. Bitte bestätige, dass du alle geprüft hast — die Verantwortung für die Noten liegt bei dir.`;
}
