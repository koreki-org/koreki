import fs from 'fs';
import path from 'path';
import {
    KI_HINWEIS_FUSSZEILE,
    KI_HINWEIS_KURZ,
    pdfKennzeichnung,
    excelKennzeichnung,
    htmlKennzeichnung
} from '@/lib/ai-disclosure';

/**
 * Kennzeichnung KI-erzeugter Texte.
 *
 * Der Inhaltstest allein reicht nicht: Die eigentliche Fehlerklasse ist der
 * NEUE Exportweg, der die Kennzeichnung schlicht vergisst. Deshalb pruefen die
 * Waechter unten die Ausgabestellen selbst — jede Datei, die ein PDF erzeugt,
 * muss setProperties aufrufen, und Excel-Dateien duerfen nur ueber den
 * gemeinsamen Schreibpunkt entstehen.
 */

const SRC = path.join(process.cwd(), 'src');

function sammleDateien(dir: string, treffer: string[] = []): string[] {
    for (const eintrag of fs.readdirSync(dir, { withFileTypes: true })) {
        const voll = path.join(dir, eintrag.name);
        if (eintrag.isDirectory()) sammleDateien(voll, treffer);
        else if (/\.(ts|tsx)$/.test(eintrag.name)) treffer.push(voll);
    }
    return treffer;
}

const DATEIEN = sammleDateien(SRC).map((p) => ({ pfad: p, inhalt: fs.readFileSync(p, 'utf8') }));
const relativ = (p: string) => path.relative(process.cwd(), p).replace(/\\/g, '/');

describe('Kennzeichnung KI-erzeugter Inhalte', () => {
    it('nennt die Herkunft im Hinweistext, ohne zu warnen', () => {
        expect(KI_HINWEIS_FUSSZEILE).toMatch(/KI-generiert/i);
        expect(KI_HINWEIS_FUSSZEILE).toMatch(/Lehrkraft/i);
        expect(KI_HINWEIS_KURZ).toMatch(/KI-generiert/i);
    });

    it('legt eine maschinenlesbare Kennung in die PDF-Eigenschaften', () => {
        const props = pdfKennzeichnung('Feedback Beispiel');
        expect(props.title).toBe('Feedback Beispiel');
        expect(props.keywords).toMatch(/AI-generated/);
        expect(props.creator).toBe('Koreki');
    });

    it('legt eine maschinenlesbare Kennung in die Excel-Eigenschaften', () => {
        const props = excelKennzeichnung();
        expect(props.Category).toMatch(/AI-generated/);
        expect(props.Comments).toBe(KI_HINWEIS_FUSSZEILE);
    });

    it('legt eine maschinenlesbare Kennung fuer Webseiten bereit', () => {
        const meta = htmlKennzeichnung();
        expect(meta.generator).toMatch(/AI-generated/);
        expect(meta.aiGenerated).toMatch(/AI-generated/);
    });
});

describe('Waechter: kein Ausgabeweg ohne Kennzeichnung', () => {
    it('jede PDF-erzeugende Datei setzt Dateieigenschaften', () => {
        const ohne = DATEIEN.filter(
            (d) => /new jsPDF\(/.test(d.inhalt) && !/setProperties\(/.test(d.inhalt)
        ).map((d) => relativ(d.pfad));

        expect(ohne).toEqual([]);
    });

    it('die Seite, die Schuelern Feedback zeigt, traegt die Kennzeichnung', () => {
        // Der digitale Rueckmeldezettel ist der einzige Ausgabeweg ohne Datei —
        // und ausgerechnet der zur betroffenen Person.
        const seite = DATEIEN.find((d) => d.pfad.endsWith(path.join('pages', 'view.tsx')));
        expect(seite).toBeDefined();
        expect(seite!.inhalt).toMatch(/htmlKennzeichnung\(\)/);
        expect(seite!.inhalt).toMatch(/KI_HINWEIS_KURZ/);
    });

    it('der Kommentar, der nach Moodle geht, traegt die Kennzeichnung', () => {
        // Zweiter Weg ohne Datei (07.12.2026): Feedback als Moodle-Kommentar. Er war bis zum Entwurf der
        // Betriebsanleitung ungekennzeichnet — dieser Waechter kannte nur Dateien und view.tsx.
        // Wer an Moodle eintraegt, muss den Kommentar ueber `alsMoodleKommentar` bauen, und der traegt den Hinweis.
        const eintragend = DATEIEN.filter((d) => /trageInMoodleEin\(/.test(d.inhalt) && !d.pfad.includes(path.join('lib', 'moodle', 'moodle-client')));
        expect(eintragend.length).toBeGreaterThan(0);
        for (const d of eintragend) expect({ datei: relativ(d.pfad), baut: /eintragPlanFuer|alsMoodleKommentar/.test(d.inhalt) }).toEqual({ datei: relativ(d.pfad), baut: true });
        const bau = DATEIEN.find((d) => d.pfad.endsWith(path.join('lib', 'moodle', 'moodle-eintrag.ts')));
        expect(bau!.inhalt).toMatch(/KI_HINWEIS_KURZ/);
    });

    it('Excel-Dateien entstehen nur ueber den gemeinsamen Schreibpunkt', () => {
        const ohne = DATEIEN.filter(
            (d) =>
                /XLSX\.write\(/.test(d.inhalt) &&
                !d.pfad.endsWith(path.join('lib', 'excel', 'utils.ts'))
        ).map((d) => relativ(d.pfad));

        expect(ohne).toEqual([]);
    });
});
