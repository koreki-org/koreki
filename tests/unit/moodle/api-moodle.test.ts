/**
 * @jest-environment node
 */
/**
 * Moodle-Routen in Community (Layer 2: Route + echte Ablage im Temp-Ordner, Moodle gemockt).
 *
 * Zusicherungen: Der Schlüssel geht nie zurück an den Browser; ein Schlüssel, den Moodle
 * ablehnt, wird nicht gespeichert; jede Lehrkraft ruft Moodle nur mit ihrem eigenen Zugang;
 * im SaaS gibt es die Routen nicht. Alle Werte erfunden.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import type { AuthenticatedRequest } from '@/lib/security';
import verbindung from '@/pages/api/moodle/verbindung';
import aufruf from '@/pages/api/moodle/aufruf';
import { isLocalInstance } from '@/lib/env-context';

jest.mock('@/lib/env-context', () => ({ isLocalInstance: jest.fn(() => true), isKeycloakAuth: jest.fn(() => false) }));

let angemeldet = 'lehrkraft-a';
jest.mock('@/lib/security', () => ({
    withSecurity: (handler: (req: AuthenticatedRequest, res: NextApiResponse) => Promise<void>) =>
        async (req: AuthenticatedRequest, res: NextApiResponse) => {
            Object.assign(req, { user: { isAuthenticated: true, claims: { sub: angemeldet } } });
            return handler(req, res);
        },
    requireUserId: (req: AuthenticatedRequest) => req.user.claims?.sub ?? '',
}));

const SCHLUESSEL = 'abcdef0123456789abcdef0123456789';
const SITE_INFO = { sitename: 'Moodle der Musterschule', fullname: 'Erika Beispiel', functions: [{ name: 'local_koreki_list_quizzes' }, { name: 'local_koreki_get_attempts' }, { name: 'local_koreki_grade' }] };
const fetchMock = jest.fn();
let ordner: string;
const altesAppData = process.env.APPDATA;

interface Antwort { status: number; rumpf: unknown }
async function rufe(route: typeof verbindung, method: string, body?: unknown): Promise<Antwort> {
    const ergebnis: Antwort = { status: 0, rumpf: undefined };
    const res = {
        status(code: number) { ergebnis.status = code; return res; },
        setHeader() { return res; },
        json(rumpf: unknown) { ergebnis.rumpf = rumpf; return res; },
    };
    await route({ method, body } as unknown as NextApiRequest as AuthenticatedRequest, res as unknown as NextApiResponse);
    return ergebnis;
}

const moodleAntwortet = (rumpf: unknown) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(rumpf), { status: 200 }));

beforeEach(() => {
    ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'koreki-moodle-api-'));
    process.env.APPDATA = ordner;
    delete process.env.MOODLE_URL;
    angemeldet = 'lehrkraft-a';
    fetchMock.mockReset();
    global.fetch = fetchMock;
    jest.mocked(isLocalInstance).mockReturnValue(true);
});

afterEach(() => {
    fs.rmSync(ordner, { recursive: true, force: true });
    process.env.APPDATA = altesAppData;
});

describe('/api/moodle/verbindung', () => {
    it('verbindet, speichert und gibt den Schlüssel nie zurück', async () => {
        moodleAntwortet(SITE_INFO);
        const verbunden = await rufe(verbindung, 'POST', { adresse: 'https://moodle.schule.example/login/index.php', schluessel: SCHLUESSEL });
        expect(verbunden.status).toBe(200);
        expect(verbunden.rumpf).toMatchObject({ adresse: 'https://moodle.schule.example', test: { nutzer: 'Erika Beispiel', fehlendeFunktionen: [] } });

        const stand = await rufe(verbindung, 'GET');
        expect(stand.rumpf).toEqual({ adresse: 'https://moodle.schule.example', adresseZentral: false, eigeneAdresseErlaubt: true, schluesselGespeichert: true });
        expect(JSON.stringify([verbunden.rumpf, stand.rumpf])).not.toContain(SCHLUESSEL);
    });

    it('speichert einen abgelehnten Schlüssel nicht', async () => {
        moodleAntwortet({ exception: 'moodle_exception', errorcode: 'invalidtoken' });
        const antwort = await rufe(verbindung, 'POST', { adresse: 'https://moodle.schule.example', schluessel: 'falsch' });
        expect(antwort).toMatchObject({ status: 400, rumpf: { art: 'schluessel' } });
        expect((await rufe(verbindung, 'GET')).rumpf).toMatchObject({ schluesselGespeichert: false });
    });

    it('ein leeres Schlüsselfeld nimmt den gespeicherten', async () => {
        moodleAntwortet(SITE_INFO);
        await rufe(verbindung, 'POST', { adresse: 'https://moodle.schule.example', schluessel: SCHLUESSEL });
        moodleAntwortet(SITE_INFO);
        expect((await rufe(verbindung, 'POST', {})).status).toBe(200);
        expect((fetchMock.mock.calls[1][1].body as URLSearchParams).get('wstoken')).toBe(SCHLUESSEL);
    });

    it('mit MOODLE_URL zählt nur die Adresse der Schul-IT', async () => {
        process.env.MOODLE_URL = 'https://moodle.schule.example';
        moodleAntwortet(SITE_INFO);
        await rufe(verbindung, 'POST', { adresse: 'https://anderswo.example', schluessel: SCHLUESSEL });
        expect(fetchMock.mock.calls[0][0]).toBe('https://moodle.schule.example/webservice/rest/server.php');
        expect((await rufe(verbindung, 'GET')).rumpf).toMatchObject({ adresse: 'https://moodle.schule.example', adresseZentral: true });
    });

    it('lehnt unbekannte Felder ab', async () => {
        expect((await rufe(verbindung, 'POST', { schluessel: SCHLUESSEL, nutzer: 'jemand-anders' })).status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('Trennen löscht den Zugang', async () => {
        moodleAntwortet(SITE_INFO);
        await rufe(verbindung, 'POST', { adresse: 'https://moodle.schule.example', schluessel: SCHLUESSEL });
        await rufe(verbindung, 'DELETE');
        expect((await rufe(verbindung, 'GET')).rumpf).toMatchObject({ schluesselGespeichert: false });
    });

    it('gibt es im SaaS nicht', async () => {
        jest.mocked(isLocalInstance).mockReturnValue(false);
        expect((await rufe(verbindung, 'GET')).status).toBe(403);
    });
});

describe('/api/moodle/aufruf', () => {
    it('ruft Moodle mit dem Zugang der angemeldeten Lehrkraft', async () => {
        moodleAntwortet(SITE_INFO);
        await rufe(verbindung, 'POST', { adresse: 'https://moodle.schule.example', schluessel: SCHLUESSEL });
        fetchMock.mockResolvedValueOnce(new Response('{"quizzes":[]}', { status: 200 }));
        const antwort = await rufe(aufruf, 'POST', { funktion: 'local_koreki_list_quizzes' });
        expect(antwort).toEqual({ status: 200, rumpf: { text: '{"quizzes":[]}' } });
        expect((fetchMock.mock.calls[1][1].body as URLSearchParams).get('wstoken')).toBe(SCHLUESSEL);
    });

    it('eine andere Lehrkraft kommt nicht an diesen Zugang', async () => {
        moodleAntwortet(SITE_INFO);
        await rufe(verbindung, 'POST', { adresse: 'https://moodle.schule.example', schluessel: SCHLUESSEL });
        angemeldet = 'lehrkraft-b';
        const antwort = await rufe(aufruf, 'POST', { funktion: 'local_koreki_list_quizzes' });
        expect(antwort).toMatchObject({ status: 400, rumpf: { art: 'nicht-verbunden' } });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('lässt nur die Funktionen des Dienstes „Koreki“ zu', async () => {
        const antwort = await rufe(aufruf, 'POST', { funktion: 'core_user_get_users', parameter: {} });
        expect(antwort.status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
