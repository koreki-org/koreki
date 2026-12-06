/**
 * @jest-environment node
 */
/**
 * Moodle-Zugang auf dem Community-Server (Layer 1, echte Dateien in einem Temp-Ordner).
 *
 * Zusicherungen: Der Schlüssel liegt verschlüsselt und je Anmeldung getrennt; die Anmeldekennung
 * steht nicht im Klartext in der Datei; im Mehrbenutzer-Betrieb geht der Server nur an die von
 * der Schul-IT festgelegte Adresse. Alle Werte erfunden.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { isKeycloakAuth } from '@/lib/env-context';
import { MoodleFehler } from '@/lib/moodle/moodle-antwort';
import {
    leseServerZugang,
    loescheServerZugang,
    sendeAnMoodle,
    speichereServerZugang,
    wirksameAdresse,
    zentraleMoodleAdresse,
} from '@/lib/moodle/moodle-server';

jest.mock('@/lib/env-context', () => ({ isKeycloakAuth: jest.fn(() => false), isLocalInstance: jest.fn(() => true) }));

const SCHLUESSEL = 'abcdef0123456789abcdef0123456789';
let ordner: string;
const altesAppData = process.env.APPDATA;

beforeEach(() => {
    ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'koreki-moodle-'));
    process.env.APPDATA = ordner;
    delete process.env.MOODLE_URL;
    delete process.env.KOREKI_MOODLE_SECRET;
    jest.mocked(isKeycloakAuth).mockReturnValue(false);
});

afterEach(() => {
    fs.rmSync(ordner, { recursive: true, force: true });
    process.env.APPDATA = altesAppData;
});

const ablageText = () => fs.readFileSync(path.join(ordner, 'koreki', 'moodle', 'zugaenge.json'), 'utf-8');

describe('Ablage je Anmeldung', () => {
    it('speichert verschlüsselt und liest wieder', async () => {
        await speichereServerZugang('lehrkraft-a@schule', { adresse: 'https://moodle.schule.example', schluessel: SCHLUESSEL });
        expect(leseServerZugang('lehrkraft-a@schule')).toEqual({ adresse: 'https://moodle.schule.example', schluessel: SCHLUESSEL });
        expect(ablageText()).not.toContain(SCHLUESSEL);
        expect(ablageText()).not.toContain('lehrkraft-a');
    });

    it('trennt Lehrkräfte voneinander', async () => {
        await speichereServerZugang('lehrkraft-a', { adresse: null, schluessel: SCHLUESSEL });
        expect(leseServerZugang('lehrkraft-b')).toBeNull();
        await speichereServerZugang('lehrkraft-b', { adresse: null, schluessel: 'anderer-schluessel' });
        expect(leseServerZugang('lehrkraft-a')?.schluessel).toBe(SCHLUESSEL);
        await loescheServerZugang('lehrkraft-a');
        expect(leseServerZugang('lehrkraft-a')).toBeNull();
        expect(leseServerZugang('lehrkraft-b')?.schluessel).toBe('anderer-schluessel');
    });

    it('behandelt einen Eintrag als nicht gespeichert, wenn sich das Geheimnis geändert hat', async () => {
        process.env.KOREKI_MOODLE_SECRET = 'erstes-geheimnis';
        await speichereServerZugang('lehrkraft-a', { adresse: null, schluessel: SCHLUESSEL });
        process.env.KOREKI_MOODLE_SECRET = 'anderes-geheimnis';
        expect(leseServerZugang('lehrkraft-a')).toBeNull();
    });
});

describe('Welche Adresse der Server anspricht', () => {
    it('die zentrale Adresse gewinnt', () => {
        process.env.MOODLE_URL = 'https://moodle.schule.example/moodle/';
        expect(zentraleMoodleAdresse()).toBe('https://moodle.schule.example/moodle');
        expect(wirksameAdresse('https://anderswo.example')).toBe('https://moodle.schule.example/moodle');
    });

    it('eine ungültige MOODLE_URL zählt nicht', () => {
        process.env.MOODLE_URL = 'http://moodle.schule.example';
        expect(zentraleMoodleAdresse()).toBeNull();
    });

    it('Einzelbetrieb: die eigene Adresse', () => {
        expect(wirksameAdresse('https://moodle.schule.example')).toBe('https://moodle.schule.example');
    });

    it('Mehrbenutzer-Betrieb ohne MOODLE_URL: keine eigene Adresse', () => {
        jest.mocked(isKeycloakAuth).mockReturnValue(true);
        expect(() => wirksameAdresse('https://intern.schule.example')).toThrow(/Schul-IT/);
    });
});

describe('sendeAnMoodle', () => {
    const fetchMock = jest.fn();
    beforeEach(() => {
        fetchMock.mockReset();
        global.fetch = fetchMock;
    });

    it('schickt ein Formular an den REST-Endpunkt und folgt keiner Weiterleitung', async () => {
        fetchMock.mockResolvedValueOnce(new Response('{"quizzes":[]}', { status: 200 }));
        await sendeAnMoodle('https://moodle.schule.example', SCHLUESSEL, 'local_koreki_get_attempts', { cmid: 11, wstoken: 'untergeschoben' });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://moodle.schule.example/webservice/rest/server.php');
        expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
        const rumpf = init.body as URLSearchParams;
        expect(rumpf.get('wstoken')).toBe(SCHLUESSEL);
        expect(rumpf.getAll('wstoken')).toHaveLength(1);
        expect(rumpf.get('wsfunction')).toBe('local_koreki_get_attempts');
        expect(rumpf.get('cmid')).toBe('11');
    });

    it('eine Weiterleitung gilt als „kein Moodle“', async () => {
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://anderswo.example' } }));
        await expect(sendeAnMoodle('https://moodle.schule.example', SCHLUESSEL, 'local_koreki_list_quizzes')).rejects.toMatchObject({ art: 'kein-moodle' });
    });

    it('meldet ein unerreichbares Moodle mit Ursache', async () => {
        fetchMock.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause: new Error('self-signed certificate') }));
        const fehler = await sendeAnMoodle('https://moodle.schule.example', SCHLUESSEL, 'local_koreki_list_quizzes').catch((err: unknown) => err);
        expect(fehler).toBeInstanceOf(MoodleFehler);
        expect(fehler).toMatchObject({ art: 'netz', message: expect.stringMatching(/self-signed certificate/) });
    });

    it('lehnt http im Netz ab, bevor etwas gesendet wird', async () => {
        await expect(sendeAnMoodle('http://moodle.schule.example', SCHLUESSEL, 'local_koreki_list_quizzes')).rejects.toMatchObject({ art: 'adresse' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
