/**
 * Repariert drei kleine Strukturfehler in JSON-Antworten.
 * 🧱
 *
 * ANLASS (22.12.2026). `qwen3.8` schreibt beim Denken ohne JSON-Vorgabe
 * (`vertraegtJsonVorgabeBeimDenken`) und vertippt sich in langen Antworten
 * gelegentlich an der Struktur. Zwei Korrekturen mit je 16 Teilaufgaben gingen
 * dadurch ganz verloren, obwohl 16 bzw. 13 Bewertungen vollstaendig dastanden.
 *
 * Repariert wird nur, was sich eindeutig deuten laesst:
 * 1. Einem Schluessel fehlt das oeffnende Anfuehrungszeichen: `name": "1a"`.
 * 2. Eine Liste wird mit `}` statt `]` geschlossen, und danach geht es mit dem
 *    naechsten Schluessel weiter.
 * 3. In einer Liste steht ein leeres Objekt im Objekt: `, { { } }`.
 *
 * `parseLlmJson` ruft das erst auf, wenn alle anderen Stufen gescheitert sind.
 * Aufgaben, die das Modell gar nicht geschrieben hat, entstehen hier nicht: Sie
 * bleiben weg und werden in der Zuordnung als „nicht erkannt“ benannt.
 */

/** Ein vollstaendiger JSON-String — wird uebersprungen, damit Text unberuehrt bleibt. */
const STRING = '"(?:[^"\\\\]|\\\\[\\s\\S])*"';

/** Laeuft VOR der Reparatur der Zitate: Das fehlende Zeichen verschiebt sonst alle Strings. */
export function ergaenzeSchluesselAnfang(json: string): string {
    // Nur am Zeilenanfang nach `{` oder `,` — im Fliesstext eines Feedbacks steht das nicht.
    return json.replace(/([{,][ \t]*\r?\n\s*)([A-Za-z_]\w*"\s*:)/g, '$1"$2');
}

/** Aus `[ … },` wird `[ … ],`, wenn danach ein Schluessel folgt. */
function berichtigeListenende(json: string): string {
    const offen: string[] = [];
    return json.replace(new RegExp(`${STRING}|[{}\\[\\]]`, 'g'), (treffer, stelle: number) => {
        if (treffer === '{' || treffer === '[') offen.push(treffer);
        if (treffer !== '}' && treffer !== ']') return treffer;

        const zuletzt = offen.pop();
        const weiterMitSchluessel = /^\s*,\s*"[^"\\]*"\s*:/.test(json.slice(stelle + 1));
        return treffer === '}' && zuletzt === '[' && weiterMitSchluessel ? ']' : treffer;
    });
}

function entferneLeeresObjektImObjekt(json: string): string {
    return json.replace(new RegExp(`${STRING}|,\\s*\\{\\s*\\{\\s*\\}\\s*\\}`, 'g'),
        treffer => treffer.startsWith('"') ? treffer : '');
}

/** Laeuft NACH der Reparatur der Zitate: Erst dann stimmt, was String ist und was Klammer. */
export function repariereKlammern(json: string): string {
    return entferneLeeresObjektImObjekt(berichtigeListenende(json));
}
