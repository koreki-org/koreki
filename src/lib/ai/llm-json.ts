/**
 * JSON aus einer Modell-Antwort lesen.
 * 🧩
 *
 * Sprachmodelle liefern selten sauberes JSON. Sie packen es in einen
 * Markdown-Block, stellen einen Denkblock voran, lassen ein Anfuehrungszeichen
 * im Fliesstext unmaskiert oder brechen mitten im Satz ab.
 *
 * WARUM DIESE DATEI EXISTIERT
 * ---------------------------
 * Es gab zwei unabhaengige Implementierungen davon — eine in `ollama-logic`,
 * eine in `openai-provider`. Beide korrekt, beide gepflegt, und beide mit
 * Faehigkeiten, die der jeweils anderen fehlten:
 *
 * - `ollama-logic` entfernte nur `<thought>` und `<reasoning>`. Qwen3 schreibt
 *   aber `<think>`. Enthaelt dieser Denkblock selbst eine geschweifte Klammer —
 *   und beim Nachdenken ueber JSON tut er das —, greift die gierige Extraktion
 *   daneben und die ganze Korrektur scheitert. Genau der Fall, fuer den der
 *   lokale Pfad gedacht ist.
 * - `openai-provider` kannte weder `escapeInnerQuotes` noch die
 *   LaTeX-Rettung: unmaskierte Anfuehrungszeichen und einfach maskierte
 *   Formeln fielen dort durch.
 * - Die Reparatur abgeschnittener Antworten gab es nur bei `openai-provider`.
 *
 * Zwei Kopien derselben Aufgabe laufen auseinander, sobald jemand nur eine
 * anfasst. Hier steht die Vereinigung beider — jeder Anbieter kann ab jetzt
 * alles, was vorher nur einer konnte.
 *
 * Die Reparaturen sind nach Eingriffstiefe geordnet und werden nur so weit
 * angewendet, wie noetig: valides JSON wird nie angefasst.
 */

import { toErrorMessage } from '@/lib/error-message';
import { ergaenzeSchluesselAnfang, repariereKlammern } from './llm-json-struktur';

/**
 * Denkbloecke entfernen.
 *
 * Jedes Modell hat seine eigene Schreibweise. Das `(<\/tag>|$)` faengt den Fall
 * ab, dass die Antwort mitten im Denkblock abbricht — dann fehlt das
 * schliessende Tag, und ohne die Alternative bliebe der ganze Rest stehen.
 */
export function stripThinkingBlocks(raw: string): string {
    return raw
        .replace(/<think>[\s\S]*?(<\/think>|$)/gi, '')
        .replace(/<thought>[\s\S]*?(<\/thought>|$)/gi, '')
        .replace(/<reasoning>[\s\S]*?(<\/reasoning>|$)/gi, '')
        .replace(/<chain_of_thought>[\s\S]*?(<\/chain_of_thought>|$)/gi, '')
        .replace(/<channel>[\s\S]*?(<\/channel>|$)/gi, '')
        .replace(/<annotation>[\s\S]*?(<\/annotation>|$)/gi, '')
        .replace(/\[thought\][\s\S]*?(\[\/thought\]|$)/gi, '')
        .replace(/\[think\][\s\S]*?(\[\/think\]|$)/gi, '')
        .trim();
}

/**
 * Den JSON-Teil aus der Antwort herausschneiden.
 *
 * Beginnt die Antwort mit einer Klammer, ist sie selbst das JSON. Sonst zuerst ein
 * Markdown-Block mit JSON darin. Sonst gierig von der ersten oeffnenden bis zur letzten
 * schliessenden Klammer. Ob Objekt oder Feld entschieden wird, haengt daran,
 * was zuerst kommt.
 */
export function extractJsonCandidate(text: string): string {
    // Beginnt die Antwort selbst mit `{` oder `[`, IST sie das JSON — ein Codeblock
    // darin steht in einem Textwert. GEFUNDEN AM 24.10.2026: Eine Musterlösung mit
    // Python-Code in Aufgabe 2c; die Analyse schrieb ihn korrekt als ```python … ```
    // in "content", und die Blocksuche nahm genau diesen Code als Antwort. Jede
    // Musterlösung mit Codeblock scheiterte so am Lesen.
    //
    // Sonst gilt nur ein Block ohne Sprachangabe oder mit `json`, dessen Inhalt
    // mit `{` oder `[` beginnt — ein ```python-Block ist nie die Antwort.
    const getrimmt = text.trim();
    const block = /^[[{]/.test(getrimmt)
        ? undefined
        : Array.from(getrimmt.matchAll(/```([a-z]*)\s*([\s\S]*?)\s*```/gi))
            .find(m => (m[1] === '' || m[1].toLowerCase() === 'json') && /^[[{]/.test(m[2].trim()));
    const body = block ? block[2].trim() : getrimmt;

    const firstCurly = body.indexOf('{');
    const firstSquare = body.indexOf('[');
    const istFeld = firstSquare !== -1 && (firstCurly === -1 || firstSquare < firstCurly);

    const treffer = istFeld ? body.match(/\[[\s\S]*\]/) : body.match(/\{[\s\S]*\}/);
    return treffer ? treffer[0].trim() : body;
}

/**
 * Maskiert Anfuehrungszeichen, die ein Modell innerhalb eines JSON-Strings
 * unmaskiert gelassen hat.
 *
 * Der Scanner unterscheidet dafuer zwischen Schluessel- und Wert-Strings, weil
 * nur so eindeutig ist, welches Anfuehrungszeichen einen String wirklich
 * beendet:
 * - in einem Schluessel beendet ausschliesslich ein folgendes ":" den String
 * - in einem Wert beenden ausschliesslich ",", "}" oder "]" den String
 *
 * Ohne diese Unterscheidung wird ein Zitat im Fliesstext wie
 * `die klassische "Falle":` als Schluesselende gelesen — der String bricht dort
 * ab und der Rest wird zu Syntaxmuell.
 *
 * Bewusste Grenze: Ein Anfuehrungszeichen, dem im Fliesstext ein Komma folgt
 * (`er sagte "hallo", dann ging er`), bleibt mit lokalem Lookahead
 * unentscheidbar und wird weiterhin als Stringende gewertet.
 *
 * AUSNAHME — DEUTSCHE ANFUEHRUNGSZEICHEN (21.10.2026). Ist im selben String ein
 * „ geoeffnet und noch nicht mit “ geschlossen, ist das naechste gerade `"` sein
 * Schlusszeichen — eindeutig, ohne Lookahead. Es wird zu “. Anlass: `qwen3.8`
 * auf Ollama schreibt ohne JSON-Vorgabe `„Arbeitsplätze", weil …`; das Komma
 * dahinter liess die Antwort als Ganzes scheitern (Koreki Desktop, Korrektur).
 */
export function escapeInnerQuotes(jsonStr: string): string {
    let result = '';
    let inString = false;
    let stringIsKey = false;
    const containers: string[] = [];
    let lastMeaningful = '';
    // Ein im aktuellen String geoeffnetes „, das noch auf sein Schlusszeichen wartet.
    let deutschesZitatOffen = false;

    const nextNonWhitespaceFrom = (from: number): { char: string; index: number } => {
        let k = from;
        while (k < jsonStr.length) {
            const c = jsonStr[k];
            if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') {
                return { char: c, index: k };
            }
            k++;
        }
        return { char: '', index: -1 };
    };

    /**
     * Steht nach dem Komma an `kommaIdx` der Anfang des naechsten Eintrags? Im Objekt
     * ein Schluessel (`"…":`), im Feld ein String. Nur dann kann ein MASKIERTES `\"`
     * davor ein Stringende sein, das das Modell faelschlich maskiert hat.
     */
    const folgtEintrag = (kommaIdx: number): boolean => {
        const { char: naechstes, index } = nextNonWhitespaceFrom(kommaIdx + 1);
        if (naechstes !== '"') return false;
        if (containers[containers.length - 1] === '[') return true;
        for (let m = index + 1; m < jsonStr.length; m++) {
            if (jsonStr[m] === '"' && jsonStr[m - 1] !== '\\') return nextNonWhitespaceFrom(m + 1).char === ':';
        }
        return false;
    };

    let i = 0;
    while (i < jsonStr.length) {
        const char = jsonStr[i];

        // EINFACHE ANFUEHRUNGSZEICHEN ALS JSON-STRING (13.11.2026). Ausserhalb eines
        // Strings ist `'` in JSON nie erlaubt. `qwen3.8` schrieb in einer Korrektur
        // mit 13 Aufgaben einmal `'name': 'Aufgabe 5.3.2',` — vermutlich die Regel
        // „eigene Zitate nur in '…'" aus correction/system.md, auf das JSON selbst
        // uebertragen. Die ganze Korrektur war unlesbar. Steht ein `'` dort, wo ein
        // Schluessel oder Wert beginnt, und schliesst ein `'` mit passendem Zeichen
        // dahinter (`:` beim Schluessel, `,` `}` `]` beim Wert), wird daraus ein
        // gewoehnlicher String. Apostrophe im Inneren (`Schüler's`) stoeren nicht:
        // sie haben kein solches Zeichen hinter sich.
        if (!inString && char === "'") {
            const oben = containers[containers.length - 1];
            const istSchluessel = oben === '{' && (lastMeaningful === '{' || lastMeaningful === ',');
            const istWert = lastMeaningful === ':' || (oben === '[' && (lastMeaningful === '[' || lastMeaningful === ','));
            let ende = -1;
            for (let m = i + 1; (istSchluessel || istWert) && m < jsonStr.length && jsonStr[m] !== '\n'; m++) {
                if (jsonStr[m] !== "'") continue;
                const danach = nextNonWhitespaceFrom(m + 1).char;
                if (istSchluessel ? danach === ':' : (danach === ',' || danach === '}' || danach === ']')) {
                    ende = m;
                    break;
                }
            }
            if (ende !== -1) {
                result += '"' + jsonStr.slice(i + 1, ende).replace(/(?<!\\)"/g, '\\"') + '"';
                lastMeaningful = '"';
                i = ende + 1;
                continue;
            }
        }

        // SCHLUESSEL OHNE OEFFNENDES `"` (17.11.2026): qwen3.8 schrieb `name": "A 3.2"`;
        // acht Korrekturen einer Klasse scheiterten so (Mitschnitt). Ein Bezeichner mit
        // `":` oder `:` dahinter wird an Schluesselposition zum Schluessel.
        if (!inString && /[A-Za-z_]/.test(char) && containers[containers.length - 1] === '{') {
            const fehlt = lastMeaningful === '{' || lastMeaningful === ','
                ? /^([A-Za-z_][A-Za-z0-9_]*)"?(?=\s*:)/.exec(jsonStr.slice(i, i + 64)) : null;
            if (fehlt) {
                result += `"${fehlt[1]}"`;
                lastMeaningful = '"';
                i += fehlt[0].length;
                continue;
            }
        }

        if (char !== '"') {
            result += char;
            if (inString) {
                if (char === '„') deutschesZitatOffen = true;
                else if (char === '“' || char === '”') deutschesZitatOffen = false;
            }
            if (!inString) {
                if (char === '{' || char === '[') {
                    containers.push(char);
                } else if (char === '}' || char === ']') {
                    containers.pop();
                }
                if (char !== ' ' && char !== '\t' && char !== '\n' && char !== '\r') {
                    lastMeaningful = char;
                }
            }
            i++;
            continue;
        }

        let backslashes = 0;
        let j = i - 1;
        while (j >= 0 && jsonStr[j] === '\\') {
            backslashes++;
            j--;
        }
        const isEscaped = backslashes % 2 === 1;

        if (!inString) {
            // Ein Schlüssel steht nur direkt hinter "{" oder "," innerhalb eines Objekts.
            inString = true;
            deutschesZitatOffen = false;
            stringIsKey = containers[containers.length - 1] === '{'
                && (lastMeaningful === '{' || lastMeaningful === ',');
            result += char;
            lastMeaningful = char;
            i++;
            continue;
        }

        if (deutschesZitatOffen && !stringIsKey && !isEscaped) {
            result += '“';
            deutschesZitatOffen = false;
            i++;
            continue;
        }

        // Ein MASKIERTES `\"` schliesst ein offenes „ ebenso — es ist schon gueltiges
        // JSON und bleibt stehen. GEFUNDEN AM 24.10.2026: qwen3.8 schrieb in der Analyse
        // `„… gar nichts.\"`. Das Zitat galt danach weiter als offen, und das ECHTE Ende
        // des Textwerts wurde zu “ — die ganze Antwort war unlesbar.
        if (deutschesZitatOffen && isEscaped) {
            deutschesZitatOffen = false;
        }

        const { char: nextNonWhitespace, index: nextIdx } = nextNonWhitespaceFrom(i + 1);

        let isStructural = stringIsKey
            ? nextNonWhitespace === ':'
            : nextNonWhitespace === ',' || nextNonWhitespace === '}' || nextNonWhitespace === ']';

        // MASKIERTES `\"` VOR EINEM KOMMA (13.11.2026). Es ist gueltiges JSON und gehoert
        // in den String — ein Stringende ist es nur, wenn danach wirklich der naechste
        // Eintrag beginnt. Bis hierhin genuegte das Komma: Jede Musterloesung mit Code
        // zerbrach, denn dort steht es ueberall — `VALUES (\"Schokoladeneis\",300, …)`,
        // `print(\"Die Kosten …\",Zone, …)`. Die Reparatur entfernte den Backslash, der
        // String endete mitten im Code, und die Aufgabenerkennung einer IHK-Pruefung
        // scheiterte zweimal identisch (nachgestellt am Mitschnitt).
        if (isStructural && isEscaped && !stringIsKey && nextNonWhitespace === ',' && !folgtEintrag(nextIdx)) {
            isStructural = false;
        }

        // Fehlendes Komma zwischen Wert und folgendem Schlüssel: "...wert" "key": ...
        let nextKeyMatched = false;
        if (!isStructural && !stringIsKey && nextNonWhitespace === '"') {
            let nextQuoteIdx = -1;
            let m = nextIdx + 1;
            while (m < jsonStr.length) {
                if (jsonStr[m] === '"' && jsonStr[m - 1] !== '\\') {
                    nextQuoteIdx = m;
                    break;
                }
                m++;
            }
            if (nextQuoteIdx !== -1 && nextNonWhitespaceFrom(nextQuoteIdx + 1).char === ':') {
                isStructural = true;
                nextKeyMatched = true;
            }
        }

        if (isStructural) {
            if (isEscaped && result.endsWith('\\')) {
                result = result.slice(0, -1);
            }
            inString = false;
            result += char;
            lastMeaningful = char;
            if (nextKeyMatched) {
                result += ',';
                lastMeaningful = ',';
            }
        } else if (isEscaped) {
            result += char;
        } else {
            result += '\\"';
        }
        i++;
    }
    return result;
}

/**
 * LaTeX-Befehle, deren erster Buchstabe zugleich eine gültige JSON-Escape-Sequenz bildet.
 *
 * `\text` ist aus Sicht von JSON.parse ein Tabulator gefolgt von "ext", `\frac` ein
 * Seitenvorschub gefolgt von "rac". Schreibt ein Modell LaTeX nur einfach maskiert,
 * wird der Befehl beim Parsen still zerstört — die Rechnung in der Musterlösung ist
 * danach unlesbar. Nur Befehle nach \b \f \n \r \t sind betroffen; alle anderen
 * (z. B. `\alpha`) deckt die allgemeine Backslash-Reparatur darunter bereits ab.
 */
const LATEX_COMMANDS_COLLIDING_WITH_JSON_ESCAPES = [
    // \t
    'text', 'textbf', 'textit', 'times', 'theta', 'tau', 'tan', 'tfrac', 'to', 'top', 'triangle',
    // \f
    'frac', 'forall', 'flat', 'frown',
    // \b
    'beta', 'bar', 'binom', 'bmod', 'boxed', 'bullet', 'big', 'bigg',
    // \n
    'nabla', 'neq', 'not', 'nu', 'nrightarrow',
    // \r
    'rightarrow', 'right', 'rho', 'rangle', 'rfloor', 'rceil'
];

const LATEX_ESCAPE_COLLISION_PATTERN = new RegExp(
    `(?<!\\\\)\\\\(?=(?:${LATEX_COMMANDS_COLLIDING_WITH_JSON_ESCAPES.join('|')})(?![a-zA-Z]))`,
    'g'
);

/**
 * Repariert die typischen JSON-Verstöße von Sprachmodellen, bevor JSON.parse greift.
 */
export function repairJsonString(jsonStr: string): string {
    // 1. Unmaskierte Anführungszeichen innerhalb von Strings maskieren
    let repaired = escapeInnerQuotes(jsonStr);
    // 2. Einfach maskierte LaTeX-Befehle retten, bevor JSON sie als Steuerzeichen liest
    repaired = repaired.replace(LATEX_ESCAPE_COLLISION_PATTERN, '\\\\');
    // 3. Unmaskierte Backslashes reparieren (LaTeX, Pfade)
    repaired = repaired.replace(/(?<!\\)\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})/g, '\\\\');
    // 4. Echte Zeilenumbrüche innerhalb von Strings maskieren
    repaired = repaired.replace(/"((?:[^"\\]|\\[\s\S])*)"/g, (match, p1) => {
        return '"' + p1.replace(/\n/g, '\\n').replace(/\r/g, '\\r') + '"';
    });
    return repaired;
}

/** Entfernt Kommata, die unmittelbar vor einer schliessenden Klammer stehen. */
export function dropTrailingCommas(jsonStr: string): string {
    return jsonStr.replace(/,\s*([\]\}])/g, '$1').trim();
}

/**
 * Schliesst, was eine abgeschnittene Antwort offen gelassen hat.
 *
 * Reisst das Token-Budget mitten im JSON, fehlen Anfuehrungszeichen und
 * Klammern. Das angefangene Feld ist ohnehin unbrauchbar und wird verworfen;
 * alles davor bleibt erhalten. Fuer eine Korrektur ist das der Unterschied
 * zwischen "acht von zehn Aufgaben bewertet" und "gar nichts".
 */
export function repairTruncatedJson(str: string): string {
    let s = str.trim();

    // Ein angefangenes Feld wird NUR verworfen, wenn der Text tatsaechlich
    // mitten in einem String endet.
    //
    // Diese Bedingung ist der ganze Punkt: die gierige Entnahme oben schneidet
    // bereits bei der letzten schliessenden Klammer ab, sodass haeufig ein
    // vollstaendiges Feld am Ende steht und nur die Klammern fehlen. Ohne die
    // Pruefung wirft die Regel darunter genau dieses vollstaendige Feld weg —
    // das Ergebnis ist gueltiges JSON mit einer fehlenden Bewertung, und
    // niemand merkt es.
    if (analysiereStruktur(s).inString) {
        // Angefangenes Feld mit Doppelpunkt: `..., "punkte": 2`
        s = s.replace(/,\s*"[^"]*"?\s*:\s*"?[^"]*$/, '');
        // Angefangener Schluessel ohne Doppelpunkt: `..., "punk`
        s = s.replace(/,\s*"[^"]*$/, '');
    }
    s = s.replace(/,\s*$/, '');

    const { inString, offen } = analysiereStruktur(s);
    if (inString) s += '"';

    for (let i = offen.length - 1; i >= 0; i--) {
        s += offen[i] === '{' ? '}' : ']';
    }
    return s;
}

/**
 * Zaehlt, was am Ende des Textes noch offen steht.
 *
 * Grundlage sowohl fuer die Frage "ist die Antwort abgeschnitten?" als auch
 * fuer das Schliessen selbst — beides muss zwingend dieselbe Sicht auf den
 * Text haben, sonst repariert die eine Seite, was die andere gar nicht als
 * kaputt erkannt hat.
 */
function analysiereStruktur(jsonStr: string): { inString: boolean; offen: string[] } {
    const offen: string[] = [];
    let inString = false;
    let isEscaped = false;

    for (let i = 0; i < jsonStr.length; i++) {
        const char = jsonStr[i];
        if (char === '"' && !isEscaped) {
            inString = !inString;
        } else if (!inString) {
            if (char === '{' || char === '[') offen.push(char);
            else if (char === '}' || char === ']') offen.pop();
        }
        isEscaped = (char === '\\' && !isEscaped);
    }

    return { inString, offen };
}

/**
 * Bricht die Antwort mittendrin ab?
 *
 * Erkennbar an einem offenen String oder offenen Klammern am Ende. Ein bloss
 * fehlerhaftes JSON (unmaskiertes Anfuehrungszeichen, Schlusskomma) ist
 * dagegen ausbalanciert — die Unterscheidung entscheidet, welche Reparatur
 * ueberhaupt zustaendig ist.
 */
export function wirktAbgeschnitten(jsonStr: string): boolean {
    const { inString, offen } = analysiereStruktur(jsonStr);
    return inString || offen.length > 0;
}

/** Wirft der Aufrufer, wenn keine Stufe zum Ziel gefuehrt hat. */
export class LlmJsonParseError extends Error {
    constructor(message: string, readonly rawResponse: string) {
        super(message);
        this.name = 'LlmJsonParseError';
    }
}

/**
 * Liest JSON aus einer Modell-Antwort.
 *
 * Die Stufen sind nach Eingriffstiefe geordnet und werden nacheinander
 * versucht. Die erste, die durchgeht, gewinnt — valides JSON erreicht die
 * Reparaturen also nie. Das ist wichtig, weil jede Reparatur eine Annahme
 * darueber trifft, was das Modell gemeint hat; je weniger davon noetig ist,
 * desto naeher ist das Ergebnis an der Antwort.
 */
export function parseLlmJson<T = unknown>(raw: string): T {
    const roh = extractJsonCandidate(stripThinkingBlocks(raw));

    // Abgeschnittenes wird ZUERST geschlossen, nicht als letzte Stufe.
    //
    // Andernfalls setzt `repairJsonString` an einem halben Objekt an und kann
    // daraus gueltiges, aber falsches JSON machen: der Parser ist dann
    // zufrieden, waehrend ein Feld still verschwunden ist. Ein stiller
    // Datenverlust in einer Korrektur ist schlimmer als ein Fehlschlag — den
    // sieht der Lehrer wenigstens.
    //
    // GEFUNDEN BEIM LESEN, 18.08.2026: Diese Reihenfolge ist richtig, die
    // Entscheidung davor war es nicht. `wirktAbgeschnitten` zaehlt die
    // Anfuehrungszeichen auf dem UNREPARIERTEN Text — also bevor
    // `escapeInnerQuotes` die unmaskierten Zitate im Fliesstext geschlossen
    // hat. Ein einziges davon (eine Zoll-Angabe: `notierte 5" statt 5 cm`)
    // macht die Zaehlung ungerade, die vollstaendige Antwort gilt als
    // abgeschnitten, und die Reparatur haengt ihr `"}]}` an. Danach ist nichts
    // mehr zu retten: die GESAMTE Korrektur schlaegt fehl, obwohl dieselbe
    // Antwort ohne diese Stufe sauber durchgeht (nachgestellt).
    //
    // Die Abschneide-Deutung behaelt deshalb den Vorrang — sie wird nur nicht
    // mehr als einzige zugelassen. Erst wenn KEINE Stufe darauf zum Ziel
    // fuehrt, wird die Antwort auch als vollstaendig gelesen. Ein stiller
    // Datenverlust kommt dadurch nicht hinzu: Ergibt die Abschneide-Reparatur
    // gueltiges JSON, gewinnt sie wie bisher.
    const kandidaten = wirktAbgeschnitten(roh) ? [repairTruncatedJson(roh), roh] : [roh];

    const stufen: ((s: string) => string)[] = [
        s => s,
        repairJsonString,
        s => repairJsonString(dropTrailingCommas(s))
    ];

    const lesarten = kandidaten.flatMap(kandidat => stufen.map(aufbereiten => () => aufbereiten(kandidat)));
    // Zuletzt Tippfehler in der Struktur, an der ganzen Antwort — siehe llm-json-struktur.ts.
    lesarten.push(() => repariereKlammern(repairJsonString(dropTrailingCommas(ergaenzeSchluesselAnfang(roh)))));
    let letzterFehler = '';
    for (const lesart of lesarten) {
        try {
            return JSON.parse(lesart()) as T;
        } catch (e) {
            letzterFehler = toErrorMessage(e);
        }
    }
    throw new LlmJsonParseError(
        `JSON-Parse fehlgeschlagen (${letzterFehler}). \n\nAnfang: [${raw.slice(0, 100)}]\n\nEnde: [${raw.slice(-100)}]\n\nLänge: ${raw.length}`,
        raw
    );
}
