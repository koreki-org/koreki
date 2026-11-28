import { readFileSync, readdirSync, lstatSync } from 'fs';
import { join, relative, sep } from 'path';

/**
 * Wächter: Anweisungen an das Modell stehen in Vorlagen, nicht im Code
 * 📜🚧
 *
 * REGEL: Der Code setzt Tatsachen ein — Aufgabennamen, Punktzahlen, Befunde der
 * Sandbox. Was das Modell TUN soll, steht als Vorlage unter `src/prompts/`.
 * Dort gilt die Schichtenordnung des Skills `prompt-engineering`, dort sucht man
 * eine Regel, und dort sieht man Widersprüche.
 *
 * ANLASS (27.11.2026): Im Engine-Bericht stand seit dem 13.07.2026 an jedem
 * Formel-Kriterium der Satz „als ERFÜLLT zu werten, wenn die mathematische
 * Struktur stimmt“. Die Formel-Regel im Skill sagte das Gegenteil, und das
 * Modell folgte dem Satz im Code, weil er näher am Kriterium stand. Das
 * Aufräumen der Prompt-Schichten im Sommer hatte nur `src/prompts/` angesehen.
 * Eine Suche fand danach weitere Anweisungen im Code, darunter drei
 * Bewertungsregeln.
 *
 * Was als Anweisung zählt: ein Text im Code, mindestens MINDESTLAENGE Zeichen
 * lang, mit einem Wort, das sich an das Modell richtet — ein Imperativ am
 * Satzanfang („Nutze“, „Gib“, „Extrahiere“) oder ein Verstärker („WICHTIG“,
 * „NIEMALS“, „Du MUSST“). Geprüft werden die Teile, die Prompts bauen.
 *
 * Altfälle sind eingefroren und dürfen nur weniger werden. Ausnahmen stehen
 * einzeln und begründet in der Zeile darüber, `// PROMPT-AUSNAHME: <Grund>` —
 * kein Pfadmuster. Gedacht für Texte, die nur aussehen wie eine Anweisung
 * (Fehlermeldung an die Lehrkraft, Demo-Daten), und für Werkzeug-Beschreibungen,
 * die zur Funktion gehören wie ihre Parameter.
 *
 * Gegenstück: `prompt-abbild.test.ts` zeigt den fertigen Prompt. Dieser Wächter
 * sorgt dafür, dass man beim Lesen eines Unterschieds weiß, wo er herkommt.
 */

const SRC = join(process.cwd(), 'src');

/** Wo Prompts gebaut werden. Ordner werden vollständig durchsucht. */
const GEPRUEFT = ['lib', 'pages/api', 'hooks/useModelSolutionAutopilot.ts'];

const MINDESTLAENGE = 60;

const ANWEISUNG = new RegExp(
    '(?:^|[^\\p{L}])('
    + 'Du bist|Du MUSST|MUSST|NIEMALS|ZWINGEND|STRIKT|WICHTIG|ACHTUNG|KRITISCH|AUSSCHLIESSLICH'
    + '|You are|You must|Please fix'
    + '|Antworte|Nutze|Bewerte|Gib|Extrahiere|Analysiere|Berücksichtige|Verwende|Generiere|Erstelle'
    + '|Beachte|Ignoriere|Übernimm|Vermeide|Setze|Korrigiere|Halte|Achte|Prüfe|Rate'
    + '|Bitte (?:extrahiere|korrigiere|erstelle|generiere|analysiere|antworte|bewerte|beachte)'
    + '|zu werten|zu vergeben'
    + ')(?![\\p{L}])',
    'u'
);

/**
 * Altfälle je Datei (Stand 27.11.2026). Dürfen nur weniger werden; wer einen
 * Text in eine Vorlage verschiebt, setzt die Zahl hier herunter.
 */
const ALTFAELLE: Record<string, number> = {
    // Extraktions-Kontext, Simulator.
    'lib/ai/prompt-builder.ts': 5,
    // Punktzahl-Vorgaben und Nutzerauftrag beim Auswerten der Musterloesung.
    'lib/grading/calc-trace-generator.ts': 2,
    'hooks/useModelSolutionAutopilot.ts': 3,
    'lib/grading/graph-generator.ts': 1,
    // Bitten um einen zweiten Versuch nach ungueltiger Antwort.
    'lib/ai/ai-orchestrator.ts': 1,
    'pages/api/generate-graph.ts': 1,
    'pages/api/generate-calc-trace.ts': 1,
    'lib/ai/local-grading-pass.ts': 1,
    'lib/ai/tool-validation.ts': 2,
};

interface Fund { datei: string; zeile: number; text: string }

const BS = String.fromCharCode(92);

/** Zeichenketten einer Quelldatei, ohne Kommentare und ohne `${…}`-Einschübe. */
function texteIn(quelle: string): { zeile: number; text: string; vermerk: boolean }[] {
    const zeilen = quelle.split('\n');
    const funde: { zeile: number; text: string; vermerk: boolean }[] = [];
    let i = 0;
    let zeile = 1;
    while (i < quelle.length) {
        const c = quelle[i];
        const n = quelle[i + 1];
        if (c === '\n') { zeile++; i++; continue; }
        if (c === '/' && n === '/') { while (i < quelle.length && quelle[i] !== '\n') i++; continue; }
        if (c === '/' && n === '*') {
            i += 2;
            while (i < quelle.length && !(quelle[i] === '*' && quelle[i + 1] === '/')) { if (quelle[i] === '\n') zeile++; i++; }
            i += 2;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') {
            const start = zeile;
            let tiefe = 0;
            let text = '';
            i++;
            while (i < quelle.length) {
                const z = quelle[i];
                if (z === BS) { text += quelle[i + 1] === 'n' ? ' ' : quelle[i + 1]; i += 2; continue; }
                if (z === '\n') zeile++;
                if (c === '`' && z === '$' && quelle[i + 1] === '{') { tiefe++; i += 2; continue; }
                if (c === '`' && tiefe > 0) { if (z === '{') tiefe++; if (z === '}') tiefe--; i++; continue; }
                if (z === c) break;
                if (c !== '`' && z === '\n') break;
                text += z;
                i++;
            }
            i++;
            const davor = (zeilen[start - 2] ?? '') + (zeilen[start - 1] ?? '');
            funde.push({ zeile: start, text, vermerk: /\/\/\s*PROMPT-AUSNAHME:\s*\S/.test(davor) });
            continue;
        }
        i++;
    }
    return funde;
}

const dateienUnter = (pfad: string): string[] => {
    if (!lstatSync(pfad).isDirectory()) return [pfad];
    return readdirSync(pfad).flatMap(e => dateienUnter(join(pfad, e)));
};

const relativ = (pfad: string) => relative(SRC, pfad).split(sep).join('/');

function alleFunde(): Fund[] {
    return GEPRUEFT
        .flatMap(g => dateienUnter(join(SRC, g)))
        .filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('.d.ts'))
        .flatMap(pfad => texteIn(readFileSync(pfad, 'utf8'))
            .filter(t => !t.vermerk && t.text.length >= MINDESTLAENGE && ANWEISUNG.test(t.text))
            .map(t => ({ datei: relativ(pfad), zeile: t.zeile, text: t.text })));
}

describe('Prompt-Text im Code', () => {
    const funde = alleFunde();
    const jeDatei = funde.reduce<Record<string, Fund[]>>((acc, f) => {
        (acc[f.datei] = acc[f.datei] || []).push(f);
        return acc;
    }, {});

    it('enthält keine neuen Anweisungen an das Modell', () => {
        const zuviel = Object.entries(jeDatei)
            .filter(([datei, liste]) => liste.length > (ALTFAELLE[datei] ?? 0))
            .flatMap(([datei, liste]) => [
                `${datei}: ${liste.length} statt höchstens ${ALTFAELLE[datei] ?? 0}`,
                ...liste.map(f => `    :${f.zeile} — ${f.text.replace(/\s+/g, ' ').slice(0, 90)}`),
            ]);

        if (zuviel.length > 0) {
            throw new Error(
                'PROMPT-TEXT IM CODE: Anweisungen an das Modell gehören in eine Vorlage unter src/prompts/.\n'
                + 'Der Code setzt nur Tatsachen ein. Ist es keine Anweisung (Fehlermeldung, Demo-Daten),\n'
                + 'in die Zeile darüber: // PROMPT-AUSNAHME: <Grund>\n  - '
                + zuviel.join('\n  - ')
            );
        }
    });

    it('hat keine veralteten Altfälle', () => {
        const veraltet = Object.entries(ALTFAELLE)
            .filter(([datei, zahl]) => (jeDatei[datei]?.length ?? 0) < zahl)
            .map(([datei, zahl]) => `${datei}: eingetragen ${zahl}, gefunden ${jeDatei[datei]?.length ?? 0}`);

        if (veraltet.length > 0) {
            throw new Error('PROMPT-TEXT-BASELINE VERALTET — Zahl in ALTFAELLE heruntersetzen: 🎉\n  - ' + veraltet.join('\n  - '));
        }
    });

    it('erkennt den Satz, der den Anlass gab', () => {
        const anlass = '` - HINWEIS: Formeln sind als ERFÜLLT (${p}) zu werten, wenn die mathematische Struktur stimmt, auch bei Auslassung der linken Seite (z. B. nur U/R) oder bei Nutzung von Basis-Variablen wie R statt Rges!`';
        // Er traegt keinen Imperativ am Satzanfang — nur "HINWEIS" und "ERFÜLLT".
        // Genau deshalb steht er hier: Der Wächter muss ihn trotzdem sehen.
        const [fund] = texteIn(anlass);
        expect(fund.text.length).toBeGreaterThanOrEqual(MINDESTLAENGE);
        expect(ANWEISUNG.test(fund.text)).toBe(true);
    });
});
