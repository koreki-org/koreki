import type { BatchFile } from '../types';
import { wartetAufLehrkraft, istUngelesenerScan } from './wartet-auf-lehrkraft';

const arbeiten = (n: number) => (n === 1 ? 'Eine Arbeit wird' : `${n} Arbeiten werden`);

/**
 * Was „Korrigieren“ gleich tut — steht in der Rueckfrage, sobald der Lauf mehr tut als
 * korrigieren (31.12.2026). Sind alle Arbeiten schon gelesen und vollstaendig, sagt der
 * Knopf bereits alles, und es gibt nichts anzukuendigen.
 */
export function laufAnkuendigung(stapel: BatchFile[]): { lauf: string; wartend?: string } | null {
    const offen = stapel.filter(f => f.selected !== false && f.status !== 'done');
    const ungelesen = offen.filter(istUngelesenerScan).length;
    const wartend = offen.filter(wartetAufLehrkraft).length;
    if (ungelesen === 0 && wartend === 0) return null;

    const gelesen = offen.length - ungelesen;
    const lauf = ungelesen === 0 ? `${arbeiten(offen.length)} korrigiert.`
        : gelesen === 0 ? `${arbeiten(ungelesen)} gelesen und korrigiert.`
        : `${arbeiten(ungelesen)} gelesen und korrigiert, ${gelesen === 1 ? 'eine ist' : `${gelesen} sind`} schon gelesen und ${gelesen === 1 ? 'wird' : 'werden'} nur korrigiert.`;
    return {
        lauf,
        ...(wartend > 0 && {
            // PROMPT-AUSNAHME: Hinweis an die Lehrkraft in der Rueckfrage, geht nie an ein Modell.
            wartend: `${wartend === offen.length ? 'Dort' : wartend === 1 ? 'Bei einer davon' : `Bei ${wartend} davon`} fehlt vermutlich Text. Prüfe ihn vorher, sonst fehlen dort Punkte.`
        })
    };
}
