/** @jest-environment node */
const umgebung = { tauri: false, desktop: false, lokal: true };
jest.mock('../../../src/lib/env-context', () => ({
    hasTauriRuntime: () => umgebung.tauri,
    isDesktopTarget: () => umgebung.desktop,
    isLocalInstance: () => umgebung.lokal
}));
jest.mock('../../../src/lib/api-client', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('../../../src/lib/ai/ollama-logic', () => ({
    normalizeOllamaUrl: (u: string) => (u.startsWith('http') ? u : `http://${u}`),
    pingOllama: jest.fn(async () => ({ success: true, isSelfSigned: true, version: '9' })),
    fetchOllamaModels: jest.fn(async () => ({ models: ['a:1'] }))
}));
const invoke = jest.fn();
let empfaenger: (e: { payload: string }) => void = () => {};
const abmelden = jest.fn();
jest.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }), { virtual: true });
jest.mock('@tauri-apps/api/event', () => ({ listen: async (_: string, cb: typeof empfaenger) => { empfaenger = cb; return abmelden; } }), { virtual: true });

import { apiClient } from '../../../src/lib/api-client';
import { pingOllama } from '../../../src/lib/ai/ollama-logic';
import { ladeOllamaModell, pruefeOllama } from '../../../src/lib/ai/ollama-verwaltung';

const post = apiClient.post as jest.Mock;
const lade = (signal = new AbortController().signal, aufStand = jest.fn()) =>
    ladeOllamaModell({ adresse: 'ki:11434', modell: 'a:1', signal, aufStand }).then(() => aufStand);

beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(umgebung, { tauri: false, desktop: false, lokal: true });
});

describe('Wer fragt Ollama?', () => {
    it('Community: der Koreki-Server, denn er schickt auch die Korrekturen', async () => {
        post.mockResolvedValue(new Response(JSON.stringify({ erreichbar: true, modelle: ['b:1'], version: '1' })));
        expect(await pruefeOllama('ki:11434')).toMatchObject({ erreichbar: true, modelle: ['b:1'] });
        expect(post).toHaveBeenCalledWith('/api/admin/ollama', { aktion: 'pruefen', url: 'http://ki:11434' });
        expect(pingOllama).not.toHaveBeenCalled();
    });

    it('Desktop: die App selbst', async () => {
        umgebung.tauri = true;
        expect(await pruefeOllama('ki:11434')).toEqual({ erreichbar: true, modelle: ['a:1'], version: '9', selbstsigniert: true });
        expect(post).not.toHaveBeenCalled();
    });
});

describe('Modell laden', () => {
    it('Community: liest den Fortschritt vom Server', async () => {
        post.mockResolvedValue(new Response('{"digest":"x","total":10,"completed":4}\n{"status":"success"}\n'));
        expect((await lade()).mock.calls[0][0]).toEqual({ phase: 'laden', geladen: 4, gesamt: 10 });
    });

    it('meldet einen Strom, der vor dem Ende abreisst', async () => {
        post.mockResolvedValue(new Response('{"digest":"x","total":10,"completed":4}\n'));
        await expect(lade()).rejects.toThrow(/abgebrochen/);
    });

    it('Desktop: meldet den Grund von Ollama, nicht nur „abgelehnt“', async () => {
        umgebung.tauri = true;
        invoke.mockImplementation(async () => { empfaenger({ payload: '{"error":"no space left on device"}' }); throw 'Ollama hat den Download abgelehnt.'; });
        await expect(lade()).rejects.toThrow(/Speicherplatz/);
        expect(abmelden).toHaveBeenCalled();
    });

    it('Desktop: haelt den Download an', async () => {
        umgebung.tauri = true;
        const abbruch = new AbortController();
        let ende = () => {};
        invoke.mockImplementation((befehl: string) => {
            if (befehl === 'stop_ollama_pull_command') { ende(); return Promise.resolve(); }
            return new Promise<void>(ok => { ende = ok; abbruch.abort(); });
        });
        await expect(lade(abbruch.signal)).rejects.toThrow();
        expect(invoke).toHaveBeenCalledWith('stop_ollama_pull_command');
    });
});
