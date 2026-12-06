/**
 * Der Weg von Koreki zu Moodle (Layer 1, Netz gemockt).
 *
 * Community geht über den eigenen Server und schickt dabei nur Funktion und Parameter — nie
 * einen Schlüssel. Der Desktop geht über den Rust-Befehl mit dem Zugang aus dem Tresor.
 * Alle Werte erfunden.
 */
import { invoke } from '@tauri-apps/api/core';
import { apiClient } from '@/lib/api-client';
import { hasTauriRuntime } from '@/lib/env-context';
import { MoodleFehler } from '@/lib/moodle/moodle-antwort';
import { holeMoodleTests, holeMoodleVersuche } from '@/lib/moodle/moodle-client';
import { leseDesktopZugang } from '@/lib/moodle/moodle-desktop-ablage';

jest.mock('@/lib/env-context', () => ({ hasTauriRuntime: jest.fn(() => false), isLocalInstance: jest.fn(() => true) }));
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ apiClient: { post: jest.fn(), get: jest.fn(), fetch: jest.fn() } }));
jest.mock('@/lib/moodle/moodle-desktop-ablage', () => ({ leseDesktopZugang: jest.fn() }));

const post = jest.mocked(apiClient.post);

const serverAntwortet = (status: number, rumpf: unknown) =>
    post.mockResolvedValueOnce({ ok: status < 400, status, json: async () => rumpf } as Response);

const fehlerVon = async (p: Promise<unknown>): Promise<MoodleFehler> => {
    try {
        await p;
    } catch (err) {
        if (err instanceof MoodleFehler) return err;
        throw err;
    }
    throw new Error('kein Fehler geworfen');
};

beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasTauriRuntime).mockReturnValue(false);
});

describe('Community: über den eigenen Server', () => {
    it('schickt nur Funktion und Parameter, keinen Schlüssel', async () => {
        serverAntwortet(200, { text: JSON.stringify({ quizname: 'KA 1', attempts: [] }) });
        await holeMoodleVersuche(11);
        expect(post).toHaveBeenCalledWith('/api/moodle/aufruf', { funktion: 'local_koreki_get_attempts', parameter: { cmid: 11 } }, { signal: undefined });
        expect(JSON.stringify(post.mock.calls[0])).not.toMatch(/wstoken|schluessel/);
    });

    it('wertet Moodles Antwort im Browser aus', async () => {
        serverAntwortet(200, { text: JSON.stringify({ exception: 'moodle_exception', errorcode: 'invalidtoken' }) });
        expect((await fehlerVon(holeMoodleTests())).art).toBe('schluessel');
    });

    it('übernimmt die Meldung des Servers', async () => {
        serverAntwortet(400, { art: 'nicht-verbunden', message: 'Moodle ist noch nicht verbunden. Verbinde dich in den Einstellungen.' });
        const fehler = await fehlerVon(holeMoodleTests());
        expect(fehler).toMatchObject({ art: 'nicht-verbunden', message: expect.stringMatching(/Einstellungen/) });
    });

    it('meldet einen Serverfehler ohne lesbaren Rumpf allgemein', async () => {
        post.mockResolvedValueOnce({ ok: false, status: 502, json: async () => { throw new Error('kein JSON'); } } as unknown as Response);
        expect((await fehlerVon(holeMoodleTests())).art).toBe('netz');
    });

    it('reicht einen Abbruch unverändert weiter', async () => {
        const abbruch = Object.assign(new Error('abgebrochen'), { name: 'AbortError' });
        post.mockRejectedValueOnce(abbruch);
        await expect(holeMoodleTests()).rejects.toBe(abbruch);
    });
});

describe('Desktop: über Rust', () => {
    beforeEach(() => jest.mocked(hasTauriRuntime).mockReturnValue(true));

    it('geht mit dem Zugang aus dem Tresor über moodle_request', async () => {
        jest.mocked(leseDesktopZugang).mockResolvedValueOnce({ adresse: 'https://moodle.schule.example', schluessel: 'geheim123' });
        jest.mocked(invoke).mockResolvedValueOnce(JSON.stringify({ quizname: 'KA 1', attempts: [] }));
        await holeMoodleVersuche(11);
        expect(post).not.toHaveBeenCalled();
        expect(invoke).toHaveBeenCalledWith('moodle_request', {
            basisUrl: 'https://moodle.schule.example',
            schluessel: 'geheim123',
            funktion: 'local_koreki_get_attempts',
            parameter: { cmid: '11' },
        });
    });

    it('sagt, wenn noch nichts verbunden ist', async () => {
        jest.mocked(leseDesktopZugang).mockResolvedValueOnce(null);
        expect((await fehlerVon(holeMoodleTests())).art).toBe('nicht-verbunden');
        expect(invoke).not.toHaveBeenCalled();
    });

    it('übersetzt die Fehler des Rust-Befehls', async () => {
        jest.mocked(leseDesktopZugang).mockResolvedValue({ adresse: 'https://moodle.schule.example', schluessel: 'geheim123' });
        jest.mocked(invoke).mockRejectedValueOnce('adresse: Moodle muss ueber https:// erreichbar sein.');
        expect((await fehlerVon(holeMoodleTests())).art).toBe('adresse');
        jest.mocked(invoke).mockRejectedValueOnce('http: 404 Not Found');
        expect((await fehlerVon(holeMoodleTests())).art).toBe('kein-moodle');
        jest.mocked(invoke).mockRejectedValueOnce('netz: certificate verify failed');
        const netz = await fehlerVon(holeMoodleTests());
        expect(netz).toMatchObject({ art: 'netz', message: expect.stringMatching(/certificate verify failed/) });
    });
});
