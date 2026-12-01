/**
 * Auf welcher Scan-Seite beginnt eine Aufgabe? (01.12.2026, Andreas)
 *
 * Beim Prüfen springt die Scan-Ansicht mit dem Aufgaben-Reiter zur passenden
 * Seite. Die Bilderkennung liest Seite für Seite (`BatchFile.seitenTexte`); die
 * KI verteilt den Text danach auf die Aufgaben und übernimmt ihn dabei wörtlich.
 * Deshalb genügt ein Textvergleich — ohne KI-Aufruf.
 *
 * Verglichen werden Wortpaare, nicht einzelne Wörter: „die Spannung“ steht auf
 * vielen Seiten, ein Paar wie „Spannung beträgt“ selten. Frühe Paare zählen
 * mehr als späte. So gewinnt bei einer Antwort, die unten auf Seite 1 beginnt
 * und auf Seite 2 lang weitergeht, die Anfangsseite. Ein Paar, das auf mehreren
 * Seiten steht, zählt entsprechend weniger.
 *
 * Lieber kein Sprung als ein falscher: Ist die Antwort zu kurz oder liegen zwei
 * Seiten gleichauf, kommt `null` — dann bleibt die Ansicht stehen.
 */

/** Wie viele Wortpaare vom Anfang der Antwort zählen. */
const ANFANG = 16;
/** Weniger wiedergefundene Wortpaare sind zu dünn für einen Sprung. */
const MINDESTPAARE = 2;

// Per Konstruktor: Das Kompilierziel erlaubt das `u`-Flag nicht als Literal.
const TRENNER = new RegExp('[^\\p{L}\\p{N}]+', 'u');

function woerter(text: string): string[] {
    return text.toLowerCase().split(TRENNER).filter(w => w.length >= 2);
}

function paare(w: string[]): string[] {
    const ergebnis: string[] = [];
    for (let i = 0; i + 1 < w.length; i++) ergebnis.push(`${w[i]} ${w[i + 1]}`);
    return ergebnis;
}

/** Index der Seite (ab 0), auf der der Text beginnt — oder `null`, wenn unklar. */
export function seiteFuerAufgabe(text: string, seitenTexte?: string[]): number | null {
    if (!seitenTexte || seitenTexte.length < 2) return null;
    const gesucht = paare(woerter(text)).slice(0, ANFANG);
    if (gesucht.length < 2) return null;

    const seitenPaare = seitenTexte.map(s => new Set(paare(woerter(s))));
    const punkte = seitenTexte.map(() => 0);
    let gefunden = 0;
    gesucht.forEach((paar, pos) => {
        const treffer = seitenPaare.map((p, i) => (p.has(paar) ? i : -1)).filter(i => i >= 0);
        if (treffer.length > 0) gefunden++;
        // Quadratisch fallend: Zwei Paare am Anfang wiegen mehr als eine lange Fortsetzung.
        for (const i of treffer) punkte[i] += 1 / (1 + pos) ** 2 / treffer.length;
    });

    const best = Math.max(...punkte);
    if (gefunden < MINDESTPAARE || punkte.filter(p => p === best).length > 1) return null;
    return punkte.indexOf(best);
}

/** Für einen Reiter mit mehreren Aufgaben: die Seite der ersten, die sich finden lässt. */
export function seiteFuerReiter(texte: string[], seitenTexte?: string[]): number | null {
    for (const text of texte) {
        const seite = seiteFuerAufgabe(text, seitenTexte);
        if (seite !== null) return seite;
    }
    return null;
}
