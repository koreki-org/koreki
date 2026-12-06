/**
 * @jest-environment node
 */
/**
 * Selbst eingestellte Adressen in der CSP (Layer 1).
 *
 * Lokale Instanzen nehmen die Adressen aus den Cookies `koreki_ollama_url` und `koreki_openai_url`
 * in `connect-src` auf; im SaaS bleibt die Liste fest, sonst höbe ein gesetztes Cookie die
 * Schranke gegen das Abfließen von Daten auf. Bis zum 06.12.2026 stand die Regel zweimal
 * ausgeschrieben und war ungeprüft. Moodle gehört bewusst nicht dazu: Community spricht Moodle
 * über den eigenen Server an, der Browser nie.
 */
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { isLocalInstance } from '@/lib/env-context';

jest.mock('@/lib/env-context', () => ({ isLocalInstance: jest.fn(() => true) }));

const connectSrc = (cookies: Record<string, string>): string[] => {
    const anfrage = new NextRequest('http://localhost:3000/app', {
        headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ') },
    });
    const csp = middleware(anfrage).headers.get('Content-Security-Policy') ?? '';
    const regel = csp.match(/connect-src([^;]*);/)?.[1] ?? '';
    return regel.trim().split(/\s+/);
};

describe('CSP: selbst eingestellte Adressen', () => {
    it.each([
        ['koreki_ollama_url', 'http://gpu-server.schule.example:11434/', 'http://gpu-server.schule.example:11434'],
        ['koreki_openai_url', 'https://llm.schule.example/v1', 'https://llm.schule.example'],
    ])('lokale Instanz: %s erweitert connect-src', (cookie, adresse, origin) => {
        jest.mocked(isLocalInstance).mockReturnValue(true);
        expect(connectSrc({ [cookie]: adresse })).toContain(origin);
    });

    it('SaaS: kein Cookie erweitert connect-src', () => {
        jest.mocked(isLocalInstance).mockReturnValue(false);
        const regel = connectSrc({
            koreki_ollama_url: 'http://gpu-server.schule.example:11434',
            koreki_openai_url: 'https://llm.schule.example/v1',
        });
        expect(regel.join(' ')).not.toMatch(/schule\.example/);
    });

    it('ignoriert eine kaputte Adresse', () => {
        jest.mocked(isLocalInstance).mockReturnValue(true);
        expect(connectSrc({ koreki_openai_url: 'kein url' }).join(' ')).not.toMatch(/kein/);
    });

    it('Moodle erweitert connect-src nicht — das spricht der Server an', () => {
        jest.mocked(isLocalInstance).mockReturnValue(true);
        expect(connectSrc({ koreki_moodle_url: 'https://moodle.schule.example' }).join(' ')).not.toMatch(/moodle/);
    });
});
