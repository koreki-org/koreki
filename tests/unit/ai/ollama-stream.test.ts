import { leseOllamaStream, OllamaAbbruchFehler } from '../../../src/lib/ai/ollama-stream';
import { istFestgefahren, kuerzeSchleife } from '../../../src/lib/ocr-schleife';

/**
 * Antwort von Ollama zusammensetzen (Layer 1)
 * 📥
 *
 * Ollama streamt zeilenweise JSON. Ein Datenpaket endet aber selten auf einer
 * Zeilengrenze — die halbe Zeile am Ende muss aufgehoben und vorne an das
 * naechste Paket geklebt werden.
 *
 * REGRESSION, 17.08.2026. Der Node-Zweig (serverseitig: Community und SaaS) tat
 * das nicht. Er zerlegte jedes Paket fuer sich und warf weg, was ueber die
 * Grenze reichte — an JEDER Grenze, nicht nur am Ende. Im Bewertungstext fehlte
 * damit potenziell mitten im Satz ein Stueck, und weil das Ergebnis gueltiges
 * JSON blieb, fiel es nirgends auf.
 *
 * Ursache war eine Kopie: Web- und Node-Zweig standen untereinander, mit
 * derselben Schleife zweimal ausgeschrieben. Nur eine der beiden Fassungen
 * wurde je nachgebessert. Der Duplikat-Waechter konnte das nicht sehen — er
 * vergleicht ueber Dateigrenzen, nicht innerhalb einer Datei.
 */

/** Ollama-Zeile, wie sie tatsaechlich ueber die Leitung geht. */
const zeile = (text: string) => JSON.stringify({ message: { content: text } }) + '\n';

/** Die Abschlusszeile, mit der Ollama jede vollstaendige Antwort beendet. */
const abschluss = JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop' }) + '\n';

/** Node-Rumpf: liefert Zeichenketten-Pakete. */
const alsNodeStream = (pakete: string[]) => ({
    async *[Symbol.asyncIterator]() {
        for (const p of pakete) yield { toString: () => p };
    }
});

/** Web-Rumpf: liefert Bytes ueber einen Reader. */
const alsWebStream = (pakete: string[]) => {
    const encoder = new TextEncoder();
    let i = 0;
    return {
        getReader: () => ({
            read: async () =>
                i < pakete.length
                    ? { done: false, value: encoder.encode(pakete[i++]) }
                    : { done: true, value: undefined }
        })
    };
};

describe.each([
    ['Node-Stream', alsNodeStream],
    ['Web-Stream', alsWebStream]
])('leseOllamaStream (%s)', (_name, alsStream) => {
    /** Wie Ollama: die Pakete, dann die Abschlusszeile. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lese = (pakete: string[]) => leseOllamaStream(alsStream([...pakete, abschluss]) as any).then(a => a.text);
    /** Ohne Abschlusszeile — der Server hat den Strom mittendrin beendet. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const leseAbgebrochen = (pakete: string[]) => leseOllamaStream(alsStream(pakete) as any).then(a => a.text);

    it('setzt saubere Zeilen zusammen', async () => {
        expect(await lese([zeile('Hallo '), zeile('Welt')])).toBe('Hallo Welt');
    });

    /**
     * DER FALL, DER SERVERSEITIG VERLOREN GING. Die Zeile ist ueber zwei Pakete
     * verteilt — genau das passiert bei laengeren Antworten unter Last.
     */
    it('haelt eine Zeile zusammen, die ueber eine Paketgrenze reicht', async () => {
        const komplett = zeile('vollstaendiger Satz');
        const schnitt = Math.floor(komplett.length / 2);
        expect(await lese([komplett.slice(0, schnitt), komplett.slice(schnitt)]))
            .toBe('vollstaendiger Satz');
    });

    it('haelt auch eine ueber drei Pakete verteilte Zeile zusammen', async () => {
        const k = zeile('drei Teile');
        const d = Math.floor(k.length / 3);
        expect(await lese([k.slice(0, d), k.slice(d, 2 * d), k.slice(2 * d)])).toBe('drei Teile');
    });

    /** Ohne abschliessenden Zeilenumbruch darf das letzte Stueck nicht wegfallen. */
    it('wertet die letzte Zeile ohne Zeilenumbruch aus', async () => {
        const ohneUmbruch = (zeile('Schluss') + abschluss).trimEnd();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((await leseOllamaStream(alsStream([ohneUmbruch]) as any)).text).toBe('Schluss');
    });

    /** Ollama mischt Statusobjekte ohne `message` in den Strom. */
    it('uebergeht Zeilen ohne Inhalt', async () => {
        const gemischt = [
            zeile('A'),
            JSON.stringify({ done: false, model: 'llama3' }) + '\n',
            '\n',
            zeile('B')
        ];
        expect(await lese(gemischt)).toBe('AB');
    });

    it('uebergeht unlesbare Zeilen, statt abzubrechen', async () => {
        expect(await lese([zeile('A'), 'kein JSON\n', zeile('B')])).toBe('AB');
    });

    it('liefert bei einer leeren, aber abgeschlossenen Antwort eine leere Zeichenkette', async () => {
        expect(await lese([])).toBe('');
    });

    /**
     * REGRESSION, 19.10.2026. `qwen3.8` schrieb im JSON ein gerades `"` nach einem
     * deutschen „; die JSON-Vorgabe liess danach kein Zeichen mehr zu, und Ollama
     * beendete den Strom ohne Abschlusszeile. Der halbe Text ging als Antwort durch,
     * die Aufgaben bekamen still 0 Punkte.
     */
    it('meldet einen Strom ohne Abschlusszeile als Abbruch, statt den Rumpf zu liefern', async () => {
        await expect(leseAbgebrochen([zeile('{"tasks": [{"name": "Aufgabe a)", "correctionNotes": "Der Begriff „Personifikation"')]))
            .rejects.toThrow(OllamaAbbruchFehler);
    });

    it('nennt im Abbruch, wie weit die Antwort kam', async () => {
        await expect(leseAbgebrochen([zeile('12345')])).rejects.toThrow(/nach 5 Zeichen abgebrochen/);
    });

    it('meldet auch einen Strom ganz ohne Zeilen als Abbruch', async () => {
        await expect(leseAbgebrochen([])).rejects.toThrow(OllamaAbbruchFehler);
    });

    /**
     * Ollama meldet einen Fehler mitten im Strom (20.10.2026: Grafikspeicher bei der
     * Bilderkennung). Der Rohtext gehoert ins Protokoll, nicht in die Meldung.
     */
    it('macht aus einer Fehlerzeile im Strom einen Anbieter-Fehler mit Rohtext', async () => {
        const fehlerzeile = JSON.stringify({ error: 'cudaMalloc failed: out of memory' }) + '\n';
        await expect(leseAbgebrochen([fehlerzeile])).rejects.toMatchObject({
            name: 'AIProviderError',
            upstreamDetail: 'cudaMalloc failed: out of memory'
        });
    });

    /** 12.12.2026: Ollama bricht Schleifen selbst ab — beim Lesen soll die Seite neu drankommen. */
    it('liefert bei einem Schleifen-Abbruch nur fuer die Bilderkennung den Teiltext', async () => {
        const abbruch = JSON.stringify({ error: 'prediction aborted, token repeat limit reached' }) + '\n';
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const strom = () => alsStream([zeile('1a) Ein Switch ......'), abbruch]) as any;

        const { text } = await leseOllamaStream(strom(), { teiltextBeiWiederholung: true });
        expect(istFestgefahren(text)).toBe(true);
        expect(kuerzeSchleife(text)).toBe('1a) Ein Switch ......');

        await expect(leseOllamaStream(strom())).rejects.toMatchObject({ name: 'AIProviderError' });
    });

    it('andere Fehlerzeilen bleiben auch bei der Bilderkennung ein Fehler', async () => {
        const fehlerzeile = JSON.stringify({ error: 'cudaMalloc failed: out of memory' }) + '\n';
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await expect(leseOllamaStream(alsStream([fehlerzeile]) as any, { teiltextBeiWiederholung: true }))
            .rejects.toMatchObject({ name: 'AIProviderError' });
    });

    it('nennt im Abbruch keine Ursache, die es nicht kennt', async () => {
        await expect(leseAbgebrochen([])).rejects.toThrow(/nicht.*JSON|abgestürzt/);
        await expect(leseAbgebrochen([])).rejects.not.toThrow(/JSON-Vorgabe/);
    });

    /** Die Laengengrenze ist ein regulaerer Abschluss — nur ohne Abschlusszeile ist es ein Abbruch. */
    it('nimmt auch einen Abschluss wegen der Laengengrenze als Abschluss', async () => {
        const laenge = JSON.stringify({ done: true, done_reason: 'length' }) + '\n';
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((await leseOllamaStream(alsStream([zeile('Teil'), laenge]) as any)).text).toBe('Teil');
    });

    /**
     * ...aber der Grund reist mit. Bis zum 13.11.2026 ging er hier verloren, und eine
     * an der Grenze abgeschnittene Korrektur sah aus wie eine vollstaendige
     * (siehe laengengrenze.ts).
     */
    it('meldet, warum Ollama die Antwort beendet hat', async () => {
        const laenge = JSON.stringify({ done: true, done_reason: 'length' }) + '\n';
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((await leseOllamaStream(alsStream([zeile('Teil'), laenge]) as any)).abbruchgrund).toBe('length');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect((await leseOllamaStream(alsStream([zeile('Ganz'), abschluss]) as any)).abbruchgrund).toBe('stop');
    });
});

it('liefert ohne Antwortkoerper eine leere Zeichenkette', async () => {
    expect((await leseOllamaStream(null)).text).toBe('');
    expect((await leseOllamaStream(undefined)).text).toBe('');
});
