import { warteMitAbbruch, ueberDesktopProxy } from '@/lib/ai/desktop-proxy';
import { GUTHABEN_MESSAGE } from '@/lib/ai/provider-error';

const mockInvoke = jest.fn();
jest.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => mockInvoke(...args) }), { virtual: true });
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), security: jest.fn() } }));

/**
 * Abbruch-Rennen fuer den Desktop-Proxy (Layer 1)
 * 🖥️
 *
 * Ein Rust-Aufruf kennt kein `AbortSignal`. Damit der Stopp-Knopf im
 * Desktop-Betrieb trotzdem wirkt, laeuft er gegen ein Versprechen, das beim
 * Abbruch ablehnt. Diese Konstruktion stand viermal im Repo.
 */
describe('warteMitAbbruch', () => {
    it('reicht das Ergebnis durch, wenn kein Signal uebergeben wird', async () => {
        await expect(warteMitAbbruch(Promise.resolve('fertig'))).resolves.toBe('fertig');
    });

    it('reicht das Ergebnis durch, solange nicht abgebrochen wird', async () => {
        const controller = new AbortController();
        await expect(warteMitAbbruch(Promise.resolve('fertig'), controller.signal)).resolves.toBe('fertig');
    });

    /**
     * Der Aufrufer muss den Abbruch vom echten Fehlschlag unterscheiden koennen:
     * bei Abbruch geht die Datei zurueck auf "wartet", bei einem Fehler wird sie
     * rot. Beides haengt am `name` des Fehlers.
     */
    it('meldet den Abbruch als AbortError', async () => {
        const controller = new AbortController();
        const nieFertig = new Promise<string>(() => { /* bleibt offen */ });

        const lauf = warteMitAbbruch(nieFertig, controller.signal);
        controller.abort();

        await expect(lauf).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('bricht sofort ab, wenn das Signal schon vor dem Start gesetzt war', async () => {
        const controller = new AbortController();
        controller.abort();

        const nieFertig = new Promise<string>(() => { /* bleibt offen */ });
        await expect(warteMitAbbruch(nieFertig, controller.signal))
            .rejects.toMatchObject({ name: 'AbortError' });
    });

    /**
     * Der Grund fuer `{ once: true }`.
     *
     * Bei einem Stapel von fuenfzig Arbeiten laeuft dieselbe Funktion fuenfzig
     * Mal mit DEMSELBEN Signal — es lebt so lange wie der ganze Lauf. Ohne
     * `once` bliebe jeder Zuhoerer daran haengen.
     */
    it('haeuft bei wiederholten Aufrufen keine Zuhoerer auf demselben Signal an', async () => {
        const controller = new AbortController();
        let angemeldet = 0;
        let einmalig = 0;

        const original = controller.signal.addEventListener.bind(controller.signal);
        controller.signal.addEventListener = ((typ: string, hoerer: EventListener, optionen?: AddEventListenerOptions) => {
            angemeldet++;
            if (optionen && optionen.once) einmalig++;
            return original(typ, hoerer, optionen);
        }) as typeof controller.signal.addEventListener;

        for (let i = 0; i < 50; i++) {
            await warteMitAbbruch(Promise.resolve(i), controller.signal);
        }

        expect(angemeldet).toBe(50);
        // Jeder einzelne raeumt sich nach dem ersten Ereignis selbst ab.
        expect(einmalig).toBe(50);
    });

    it('laesst einen echten Fehler unveraendert durch', async () => {
        const controller = new AbortController();
        const kaputt = Promise.reject(new Error('Proxy nicht erreichbar'));

        await expect(warteMitAbbruch(kaputt, controller.signal))
            .rejects.toThrow('Proxy nicht erreichbar');
    });
});

/**
 * Leeres Guthaben am Desktop (09.12.2026). Ohne Koreki-Server sieht die Lehrkraft
 * die Meldung des Fehlers unveraendert — bisher den rohen Text des Rust-Proxys.
 */
describe('ueberDesktopProxy — Fehler des Anbieters', () => {
    const anfrage = { url: 'https://api.example.invalid/v1/chat/completions', apiKey: 'k', body: {}, kontext: 'Desktop Proxy Fehler' };

    it('meldet HTTP 402 als aufgebrauchtes Guthaben', async () => {
        mockInvoke.mockRejectedValueOnce('Proxy HTTP 402 Payment Required: {"error":"insufficient balance"}');
        await expect(ueberDesktopProxy(anfrage)).rejects.toMatchObject({ message: GUTHABEN_MESSAGE, upstreamStatus: 402 });
    });

    it('laesst andere Anbieter-Fehler wie bisher', async () => {
        mockInvoke.mockRejectedValueOnce('Proxy HTTP 401 Unauthorized: nope');
        await expect(ueberDesktopProxy(anfrage)).rejects.toThrow('Desktop Proxy Fehler: Proxy HTTP 401 Unauthorized: nope');
    });
});
