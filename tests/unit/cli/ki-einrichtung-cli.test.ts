/**
 * Die KI-Frage des Installationsassistenten (Community, Einzelplatz und mehrere Lehrkraefte).
 * Zugesagt ist: ein vorhandenes Ollama verwenden und nie veraendern, sonst Container.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { EMPFOHLENES_OLLAMA_MODELL, OLLAMA_VORSCHLAEGE } from '@/components/settings/ollama-vorschlaege';
import { ANBIETER_VOREINSTELLUNGEN } from '@/lib/ai/anbieter-voreinstellungen';

const WURZEL = path.resolve(__dirname, '../../..');
const HIER = 'http://127.0.0.1:11434';
const NETZ = 'http://10.0.0.5:11434';
const QWEN = EMPFOHLENES_OLLAMA_MODELL;
const KARTE_24_GB = 24564;

interface Fall {
    antworten: string[]; plattform?: string; grafik?: number; toolkit?: boolean; frei?: number;
    ollama?: Record<string, string[]>; erreicht?: boolean; start?: boolean;
}
interface Anbieter { id: string; adresse?: string; modell?: string }
interface Lauf {
    plan: { art: string; laden: boolean; env: Record<string, string> };
    env: string; text: string; fragen: string[]; befehle: string[]; uebrig: string[];
    MODELL: { id: string; name: string; gb: number }; ANBIETER: Anbieter[];
}

const lauf = (fall: Fall): Lauf => {
    const r = spawnSync(process.execPath, [path.join(WURZEL, 'tests/fixtures/cli/ki-lauf.mjs'), JSON.stringify(fall)], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    return JSON.parse(r.stdout);
};
const quelle = (datei: string) => fs.readFileSync(path.join(WURZEL, datei), 'utf8').replace(/\r\n/g, '\n');

describe('Installationsassistent: Ollama auf diesem Rechner', () => {
    it('verwendet ein vorhandenes Ollama, ohne Container und ohne Download', () => {
        const { plan, befehle } = lauf({ antworten: ['1'], grafik: KARTE_24_GB, ollama: { [HIER]: [QWEN] }, start: true });
        expect(plan).toMatchObject({ art: 'lokal', laden: false, env: { KOREKI_KI_ANBIETER: 'ollama', KOREKI_KI_OLLAMA_URL: 'http://host.docker.internal:11434' } });
        expect(plan.env).not.toHaveProperty('COMPOSE_PROFILES');
        expect(befehle.filter(b => /pull|systemctl/.test(b))).toEqual([]);
    });

    it('sagt unter Linux, was an Ollama fehlt, und aendert es nicht selbst', () => {
        const { text, befehle } = lauf({ antworten: ['1'], grafik: KARTE_24_GB, ollama: { [HIER]: [QWEN] }, erreicht: false, start: true });
        expect(text).toContain('OLLAMA_HOST=0.0.0.0');
        expect(text).toContain('Firewall');
        expect(befehle.join('\n')).not.toContain('systemctl');
    });

    it('richtet unter Linux ohne Ollama den Container ein und laedt das Modell dort', () => {
        const { plan, env, befehle } = lauf({ antworten: ['1', 'j'], grafik: KARTE_24_GB, start: true });
        expect(plan).toMatchObject({ art: 'container', laden: true });
        expect(env).toContain("COMPOSE_PROFILES='ollama'");
        expect(env).toContain("KOREKI_KI_OLLAMA_URL='http://ollama:11434'");
        expect(befehle.some(b => b.includes(`ollama ollama pull ${QWEN}`) || b.includes(`ollama pull ${QWEN}`))).toBe(true);
    });

    it('warnt bei zu kleiner Karte, laesst den Weg aber offen', () => {
        expect(lauf({ antworten: ['1', 'j', 'j'], grafik: 16380 }).plan.art).toBe('container');
        expect(lauf({ antworten: ['1', '', '4'], grafik: 16380 }).plan.art).toBe('spaeter');
    });

    it('wartet, bis Docker die Grafikkarte nutzen kann', () => {
        const { plan, text } = lauf({ antworten: ['1', '', 'n'], grafik: KARTE_24_GB, toolkit: false });
        expect(text).toContain('NVIDIA Container Toolkit');
        expect(plan).toMatchObject({ art: 'container', laden: false });
    });

    it('fuehrt ohne NVIDIA-Karte oder bei zu wenig Platz zurueck zur Auswahl', () => {
        expect(lauf({ antworten: ['1', '4'] }).text).toContain('keine NVIDIA-Grafikkarte');
        const voll = lauf({ antworten: ['1', '', '4'], grafik: KARTE_24_GB, frei: 12 });
        expect(voll.text).toContain('nur 12 GB frei');
        expect(voll.plan.art).toBe('spaeter');
    });

    it.each(['win32', 'darwin'])('legt unter %s keinen Container an, sondern wartet auf Ollama', plattform => {
        const { plan, text, befehle } = lauf({ antworten: ['1', 'z', '4'], plattform });
        expect(text).toContain('https://ollama.com/download');
        expect(plan.art).toBe('spaeter');
        expect(befehle).toEqual([]);
    });
});

describe('Installationsassistent: die anderen Wege', () => {
    it('ergaenzt die Adresse des KI-Rechners und laedt das Modell dort', () => {
        const { plan, befehle } = lauf({ antworten: ['2', '10.0.0.5', ''], ollama: { [NETZ]: [] }, start: true });
        expect(plan).toMatchObject({ art: 'netz', laden: true, env: { KOREKI_KI_OLLAMA_URL: NETZ } });
        expect(befehle).toContain(`POST ${NETZ}/api/pull ${JSON.stringify({ model: QWEN })}`);
    });

    it('hilft weiter, wenn dort niemand antwortet', () => {
        const { plan, text } = lauf({ antworten: ['2', '10.0.0.5', 't'] });
        expect(text).toContain('Prüfe drei Dinge');
        expect(plan).toMatchObject({ art: 'netz', laden: false });
    });

    it('erkennt, dass „localhost“ dieser Rechner ist', () => {
        const { plan } = lauf({ antworten: ['2', 'localhost'], ollama: { [HIER]: [QWEN] } });
        expect(plan.env.KOREKI_KI_OLLAMA_URL).toBe('http://host.docker.internal:11434');
    });

    it('uebernimmt den Schluessel eines Anbieters so, dass die .env heil bleibt', () => {
        const { env } = lauf({ antworten: ['3', '1', " sk-'a$b#c "] });
        expect(env).toContain("KOREKI_KI_SCHLUESSEL='sk-a$b#c'");
        expect(lauf({ antworten: ['3', '3', 'abc'] }).env).toContain("MISTRAL_API_KEY='abc'");
    });

    it('traegt bei „Später“ nichts ein', () => {
        expect(lauf({ antworten: ['4'], start: true })).toMatchObject({ env: '', befehle: [] });
    });
});

describe('Installationsassistent passt zum Rest von Koreki', () => {
    const { MODELL, ANBIETER, env } = lauf({ antworten: ['3', '2', 'abc'] });

    it('empfiehlt dasselbe Modell wie die Einstellungen', () => {
        expect(MODELL).toEqual({ id: QWEN, name: OLLAMA_VORSCHLAEGE[0].name, gb: OLLAMA_VORSCHLAEGE[0].gb });
    });

    it('kennt dieselben Anbieter mit denselben Adressen und Modellen', () => {
        expect(ANBIETER.filter(a => a.adresse).map(({ id, adresse, modell }) => ({ id, adresse, modell })))
            .toEqual(ANBIETER_VOREINSTELLUNGEN.map(({ id, adresse, modell }) => ({ id, adresse, modell })));
    });

    it.each(['docker-compose.community.yml', 'docker-compose.community-multi-full.yml', 'docker-compose.community-multi-app.yml'])(
        '%s reicht jede Angabe durch und startet Ollama nur auf Wunsch', datei => {
            const compose = quelle(datei);
            const namen = env.split('\n').map(zeile => zeile.split('=')[0]).filter(name => name.startsWith('KOREKI_KI_'));
            for (const name of [...namen, 'KOREKI_KI_OLLAMA_URL', 'KOREKI_KI_OLLAMA_MODELL']) expect(compose).toContain(`\${${name}:-}`);
            expect(compose).toContain('profiles: ["ollama"]');
            expect(compose).toContain('host.docker.internal:host-gateway');
        });

    it('gibt den Ollama-Container nicht ins Netz frei', () => {
        expect(quelle('docker-compose.ollama.yml')).not.toMatch(/^\s*ports:/m);
    });

    it('fragt beim Einzeiler fuer Linux das Terminal, nicht den Download', () => {
        expect(quelle('scripts/install/install.sh')).toContain('"$@" < /dev/tty');
    });
});
