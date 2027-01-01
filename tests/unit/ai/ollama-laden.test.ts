/** @jest-environment node */
import { LADEN_ABGEBROCHEN, ladeFehlerText, leseLadeZeile, zaehleDownload, zeilenAus } from '../../../src/lib/ai/ollama-laden';

const strom = (...pakete: string[]) => new ReadableStream<Uint8Array>({
    start(c) {
        pakete.forEach(p => c.enqueue(new TextEncoder().encode(p)));
        c.close();
    }
});

describe('Fortschritt eines Modell-Downloads', () => {
    it('setzt Zeilen zusammen, die ueber eine Paketgrenze gehen', async () => {
        const zeilen: string[] = [];
        for await (const z of zeilenAus(strom('{"a":1}\n{"b"', ':2}\n', '{"c":3}'))) zeilen.push(z);
        expect(zeilen).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
    });

    it('zaehlt alle Teile zusammen und springt bei einem neuen Teil nicht zurueck', () => {
        const d = zaehleDownload(100);
        expect(d.nimm({ status: 'pulling manifest' })).toEqual({ phase: 'vorbereiten', geladen: 0, gesamt: 100 });
        expect(d.nimm({ digest: 'x', total: 90, completed: 45 })).toEqual({ phase: 'laden', geladen: 45, gesamt: 100 });
        d.nimm({ digest: 'x', total: 90, completed: 90 });
        // `completed` fehlt bei Ollama, solange von einem Teil nichts da ist.
        expect(d.nimm({ digest: 'y', total: 10 })).toEqual({ phase: 'laden', geladen: 90, gesamt: 100 });
        expect(d.nimm({ status: 'verifying sha256 digest' }).phase).toBe('pruefen');
        expect(d.istFertig()).toBe(false);
        d.nimm({ status: 'success' });
        expect(d.istFertig()).toBe(true);
    });

    it('macht aus Ollamas Meldungen Saetze, die weiterhelfen', () => {
        expect(ladeFehlerText('pull model manifest: file does not exist')).toMatch(/gibt es bei Ollama nicht/);
        expect(ladeFehlerText('write /models/x: no space left on device')).toMatch(/Speicherplatz/);
        expect(ladeFehlerText('The model requires a newer version of Ollama')).toMatch(/zu alt/);
        expect(ladeFehlerText('etwas Unbekanntes')).toBe(LADEN_ABGEBROCHEN);
        expect(() => zaehleDownload().nimm({ error: 'no space left on device' })).toThrow(/Speicherplatz/);
    });

    it('uebernimmt nur die bekannten Felder', () => {
        expect(leseLadeZeile('kein json')).toBeNull();
        expect(leseLadeZeile('{"status":"success","geheim":"x","total":"7"}')).toEqual({ status: 'success' });
    });
});
