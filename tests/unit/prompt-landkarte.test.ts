import { readFileSync, readdirSync, lstatSync } from 'fs';
import { join, relative, sep, basename } from 'path';

/**
 * Wächter: Landkarte der Prompts
 * 🗺️
 *
 * `src/prompts/README.md` listet jede Vorlage mit Schicht und Inhalt. Eine
 * Landkarte, die nicht stimmt, ist schlimmer als keine — deshalb prüft dieser
 * Test, dass sie vollständig ist, nichts aufführt, was es nicht gibt, und dass
 * keine Vorlage herumliegt, die der Code gar nicht lädt.
 *
 * ANLASS (27.11.2026): 62 Vorlagen ohne Verzeichnis. Zwei davon waren seit
 * Monaten unbenutzt, eine dritte fast wortgleich mit einer vierten, und
 * dieselbe Regel stand in bis zu vier Dateien. Der Überblick fehlte — nicht der
 * Wille zur Ordnung.
 */

const PROMPTS = join(process.cwd(), 'src', 'prompts');
const SRC = join(process.cwd(), 'src');
const LANDKARTE = join(PROMPTS, 'README.md');

const dateienUnter = (pfad: string): string[] =>
    lstatSync(pfad).isDirectory() ? readdirSync(pfad).flatMap(e => dateienUnter(join(pfad, e))) : [pfad];

const relativ = (von: string, pfad: string) => relative(von, pfad).split(sep).join('/');

const vorlagen = dateienUnter(PROMPTS)
    .filter(f => f.endsWith('.md') && f !== LANDKARTE)
    .map(f => relativ(PROMPTS, f))
    .sort();

const eingetragen = Array.from(readFileSync(LANDKARTE, 'utf8').matchAll(/^\|\s*`([^`]+\.md)`\s*\|/gm))
    .map(m => m[1]);

describe('Landkarte der Prompts', () => {
    it('führt jede Vorlage auf', () => {
        const fehlt = vorlagen.filter(v => !eingetragen.includes(v));
        expect(fehlt).toEqual([]);
    });

    it('führt nichts auf, was es nicht gibt', () => {
        const verwaist = eingetragen.filter(e => !vorlagen.includes(e));
        expect(verwaist).toEqual([]);
    });

    it('führt jede Vorlage genau einmal auf', () => {
        const doppelt = eingetragen.filter((e, i) => eingetragen.indexOf(e) !== i);
        expect(doppelt).toEqual([]);
    });

    it('enthält keine Vorlage, die der Code nicht lädt', () => {
        const code = dateienUnter(SRC)
            .filter(f => /\.tsx?$/.test(f))
            .map(f => ({ ordner: relativ(SRC, join(f, '..')), text: readFileSync(f, 'utf8') }));

        const unbenutzt = vorlagen.filter(v => {
            const ziel = `prompts/${v}`;
            return !code.some(({ ordner, text }) =>
                // Absoluter oder relativer Import, der auf genau diese Datei zeigt.
                Array.from(text.matchAll(/from\s+['"]([^'"]+\.md)['"]/g)).some(m => {
                    const spec = m[1];
                    if (spec.startsWith('@/')) return spec.slice(2) === ziel;
                    const aufgeloest = join(ordner, spec).split(sep).join('/');
                    return aufgeloest === ziel || aufgeloest.endsWith(`/${ziel}`) || (basename(spec) === basename(v) && aufgeloest.endsWith(v));
                }));
        });
        expect(unbenutzt).toEqual([]);
    });
});
