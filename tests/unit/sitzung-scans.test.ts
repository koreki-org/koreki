import type { BatchFile } from '../../src/types';
import { ohneBinaerdaten, scanGroessen, packeScans, mitGespeichertenScans, fehltVorschauDatei } from '../../src/lib/sitzung-scans';

// Erfundene Dateien — keine echten Scans.
const sammel = new File([new Uint8Array(300)], 'klasse.pdf', { type: 'application/pdf' });
const einzel = new File([new Uint8Array(30)], 'einzel.pdf', { type: 'application/pdf' });

const arbeit = (felder: Partial<BatchFile>): BatchFile => ({ name: 'x', status: 'done', result: null, ...felder } as BatchFile);

// Zwei Teile desselben Sammel-PDFs (nach der Schere), eins davon geschwaerzt, dazu eine Einzeldatei.
const arbeiten = [
    arbeit({ files: [sammel], pageRange: [1, 2], isRedacted: true, redactedDataUrls: ['data:image/jpeg;base64,AAAA'] }),
    arbeit({ files: [sammel], pageRange: [3, 4] }),
    arbeit({ files: [einzel] }),
];

describe('Scans in der .koreki-Datei', () => {
    it('laesst Vorschauen und Dateien immer weg, geschwaerzte Bilder bleiben nur bei „geschwaerzt“', () => {
        const ohne = JSON.parse(JSON.stringify(arbeiten[0], ohneBinaerdaten('ohne')));
        expect(ohne.files).toBeUndefined();
        expect(ohne.redactedDataUrls).toBeUndefined();
        expect(ohne.pageRange).toEqual([1, 2]);
        const geschwaerzt = JSON.parse(JSON.stringify({ ...arbeiten[0], previewDataUrls: ['x'] }, ohneBinaerdaten('geschwaerzt')));
        expect(geschwaerzt.redactedDataUrls).toHaveLength(1);
        expect(geschwaerzt.previewDataUrls).toBeUndefined();
    });

    it('rechnet die Groessen — das Sammel-PDF zaehlt nur einmal', () => {
        const g = scanGroessen(arbeiten, 1000);
        expect(g.ohne).toBe(1000);
        expect(g.original).toBe(1000 + (400 + 40) + (40 + 40));
        // Geschwaerzt: Bild der ersten Arbeit + Sammel-PDF (fuer die ungeschwaerzte zweite) + Einzeldatei.
        expect(g.geschwaerzt).toBe(1000 + 'data:image/jpeg;base64,AAAA'.length + (400 + 40) + (40 + 40));
        expect(g.ohneSchwaerzung).toBe(2);
    });

    it('ohne Dateien bzw. ohne Schwaerzung gibt es die Art nicht', () => {
        expect(scanGroessen([arbeit({})], 500)).toMatchObject({ original: null, geschwaerzt: null });
        expect(scanGroessen([arbeit({ files: [einzel] })], 500).geschwaerzt).toBeNull();
    });

    it('packt jede Datei einmal und stellt sie beim Oeffnen wieder her — geteilt bleibt geteilt', async () => {
        const scans = await packeScans(arbeiten, 'original');
        expect(scans?.dateien).toHaveLength(2);
        expect(scans?.zuordnung).toEqual([[0], [0], [1]]);

        const geoeffnet = mitGespeichertenScans(arbeiten.map(a => ({ ...a, files: undefined })), scans);
        expect(geoeffnet[0].files?.[0].name).toBe('klasse.pdf');
        expect(geoeffnet[0].files?.[0].size).toBe(300);
        expect(geoeffnet[0].files?.[0]).toBe(geoeffnet[1].files?.[0]);
        expect(geoeffnet[2].files?.[0].name).toBe('einzel.pdf');
    });

    it('geschwaerzt: geschwaerzte Arbeit ohne Datei, die anderen mit Original', async () => {
        const scans = await packeScans(arbeiten, 'geschwaerzt');
        expect(scans?.zuordnung).toEqual([null, [0], [1]]);
        expect(scans?.dateien.map(d => d.name)).toEqual(['klasse.pdf', 'einzel.pdf']);
    });

    it('ohne Scans: nichts gepackt, nichts veraendert; Nachlade-Hinweis nur, wo wirklich etwas fehlt', async () => {
        expect(await packeScans(arbeiten, 'ohne')).toBeUndefined();
        const liste = [arbeit({})];
        expect(mitGespeichertenScans(liste, undefined)).toBe(liste);
        expect(fehltVorschauDatei(arbeit({}))).toBe(true);
        expect(fehltVorschauDatei(arbeit({ isRedacted: true, redactedDataUrls: ['x'] }))).toBe(false);
    });
});
