/** @jest-environment node */
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { fetch as echtesFetch } from 'undici';
import type { NextApiResponse } from 'next';
import type { AuthenticatedRequest } from '../../src/lib/security';

const isLocalInstance = jest.fn(() => true);
jest.mock('../../src/lib/env-context', () => ({ isLocalInstance: () => isLocalInstance() }));
jest.mock('../../src/lib/security', () => ({
    withSecurity: (handler: object, optionen: unknown) => Object.assign(handler, { optionen })
}));

import route from '../../src/pages/api/admin/ollama';

/**
 * Gegen zwei echte HTTP-Server: ein nachgestelltes Ollama und die Route davor. Ein
 * gemockter Strom zeigte nicht, ob Anhalten wirklich bis zu Ollama durchschlaegt.
 */
let ollama: Server, koreki: Server, ollamaUrl = '', korekiUrl = '';
let getrennt: Promise<void>;
const lausche = (s: Server) => new Promise<string>(ok => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

const attrappe = global.fetch;
beforeAll(async () => {
    // jest.setup.js ersetzt `fetch` durch eine Attrappe; hier geht es um echte Verbindungen.
    global.fetch = echtesFetch as unknown as typeof fetch;
    ollama = createServer((req, res) => {
        if (req.url === '/api/tags') return void res.end(JSON.stringify({ models: [{ name: 'a:1', size: 5 }, {}] }));
        if (req.url === '/api/version') return void res.end('{"version":"0.40.26"}');
        let rumpf = '';
        req.on('data', d => { rumpf += d; }).on('end', () => {
            const { model } = JSON.parse(rumpf);
            if (model === 'fehlt') { res.statusCode = 500; return void res.end('{"error":"pull model manifest: file does not exist"}'); }
            res.write('{"status":"pulling x","digest":"x","total":10,"completed":4,"intern":"y"}\n');
            if (model === 'endlos') getrennt = new Promise(ok => res.on('close', () => ok()));
            else res.end('{"status":"success"}\n');
        });
    });
    koreki = createServer((req, res) => {
        let rumpf = '';
        req.on('data', d => { rumpf += d; }).on('end', () => {
            const antwort = Object.assign(res, {
                status(code: number) { res.statusCode = code; return antwort; },
                json(wert: unknown) { res.end(JSON.stringify(wert)); return antwort; }
            });
            const anfrage = Object.assign(req, { body: JSON.parse(rumpf) });
            void route(anfrage as unknown as AuthenticatedRequest, antwort as unknown as NextApiResponse);
        });
    });
    [ollamaUrl, korekiUrl] = await Promise.all([lausche(ollama), lausche(koreki)]);
});
afterAll(() => { global.fetch = attrappe; [ollama, koreki].forEach(s => { s.closeAllConnections(); s.close(); }); });
beforeEach(() => isLocalInstance.mockReturnValue(true));

const rufe = (rumpf: unknown, signal?: AbortSignal) => fetch(korekiUrl, { method: 'POST', body: JSON.stringify(rumpf), signal });

describe('/api/admin/ollama', () => {
    it('ist nur fuer die Verwaltung und nur in lokalen Instanzen offen', async () => {
        expect(route).toHaveProperty('optionen', { requireAdmin: 'SYS' });
        isLocalInstance.mockReturnValue(false);
        expect((await rufe({ aktion: 'pruefen', url: ollamaUrl })).status).toBe(403);
    });

    it.each([
        { aktion: 'pruefen', url: 'file:///etc/passwd' },
        { aktion: 'laden', url: 'http://x', modell: 'a b' },
        { aktion: 'loeschen', url: 'http://x' }
    ])('weist %j ab', async (rumpf) => {
        expect((await rufe(rumpf)).status).toBe(400);
    });

    it('nennt Modelle und Version', async () => {
        expect(await (await rufe({ aktion: 'pruefen', url: `${ollamaUrl}/` })).json()).toEqual({ erreichbar: true, modelle: ['a:1'], version: '0.40.26' });
    });

    it('sagt, warum Ollama nicht erreichbar ist', async () => {
        const befund = await (await rufe({ aktion: 'pruefen', url: 'http://127.0.0.1:1' })).json();
        expect(befund.erreichbar).toBe(false);
        expect(befund.grund).toMatch(/nicht erreichbar/);
    });

    it('reicht den Fortschritt weiter, ohne fremde Felder', async () => {
        const antwort = await rufe({ aktion: 'laden', url: ollamaUrl, modell: 'qwen3.8:27b-mtp-q4_K_M' });
        expect(antwort.headers.get('cache-control')).toContain('no-transform');
        expect((await antwort.text()).trim().split('\n').map(z => JSON.parse(z))).toEqual([
            { status: 'pulling x', digest: 'x', total: 10, completed: 4 },
            { status: 'success' }
        ]);
    });

    it('meldet ein unbekanntes Modell verstaendlich', async () => {
        const antwort = await rufe({ aktion: 'laden', url: ollamaUrl, modell: 'fehlt' });
        expect(antwort.status).toBe(502);
        expect((await antwort.json()).message).toMatch(/gibt es bei Ollama nicht/);
    });

    it('beendet den Download bei Ollama, wenn die Lehrkraft anhaelt', async () => {
        const abbruch = new AbortController();
        const antwort = await rufe({ aktion: 'laden', url: ollamaUrl, modell: 'endlos' }, abbruch.signal);
        await antwort.body?.getReader().read();
        abbruch.abort();
        await getrennt;
    });
});
