import extractImageHandler from '../../src/pages/api/extract-image';
import { executeMistralRequest } from '../../src/lib/ai/mistral-provider';
import { executeOpenAIRequest } from '../../src/lib/ai/openai-provider';
import { executeOllamaRequest } from '../../src/lib/ai/ollama-logic';
import { AIProviderError } from '../../src/lib/ai/provider-error';
import { performBillingAction } from '../../src/lib/billing';
import { isLocalInstance } from '../../src/lib/env-context';
import { MISTRAL_OCR_MODEL } from '../../src/lib/ai/constants';

jest.mock('../../src/lib/billing', () => ({
    // Der Compliance-Riegel vor dem Anbieter-Aufruf: null = darf verarbeiten.
    checkCompliance: jest.fn(async () => null),
    resolveActiveWorkspace: jest.fn(async () => ({ activeWorkspaceId: 'ws-1' })),
    performBillingAction: jest.fn(async () => true),
    checkCreditsAvailable: jest.fn(async () => null),
    checkAiBudget: jest.fn(async () => null)
}));

jest.mock('../../src/lib/prisma', () => ({
    __esModule: true,
    default: {
        user: { findUnique: jest.fn(() => ({ id: 'u-1', activeWorkspaceId: 'ws-1' })) },
        systemSettings: { findUnique: jest.fn(() => ({})) }
    }
}));

jest.mock('../../src/lib/ai/mistral-provider', () => ({ executeMistralRequest: jest.fn() }));
jest.mock('../../src/lib/ai/openai-provider', () => ({ executeOpenAIRequest: jest.fn() }));
jest.mock('../../src/lib/ai/ollama-logic', () => ({ executeOllamaRequest: jest.fn() }));

jest.mock('../../src/lib/env-context', () => ({
    isLocalInstance: jest.fn(() => false),
    isKeycloakAuth: jest.fn(() => false)
}));

jest.mock('../../src/lib/security', () => ({
    withSecurity: (handler: any) => async (req: any, res: any) => {
        req.user = { claims: { sub: 'user-id-123' } };
        return handler(req, res);
    },
    requireUserId: (req: any) => req.user?.claims?.sub
}));

jest.mock('../../src/lib/logger', () => ({
    // `security` gehoert zwingend dazu: sanitizeClientAiSettings meldet darueber
    // verworfene Anbieter-Adressen. Fehlt die Methode, laeuft die Route in ihren
    // Catch-Block und der Test misst einen Fehler statt der Weiche.
    logger: { error: jest.fn(), warn: jest.fn(), debug: jest.fn(), info: jest.fn(), security: jest.fn() }
}));

/**
 * Waechter fuer die Anbieter-Weiche der Bilderkennung.
 *
 * Die Weiche ist eine einzige Zeile in extract-image.ts:
 *   const useOpenAI = settings?.provider === 'openai-compatible' || isComplex;
 *
 * Sie entscheidet, ob eine Seite an Mistrals dedizierten OCR-Endpunkt geht oder an
 * Qwen. Beides ist gewollt — aber die Zuordnung darf sich nicht unbemerkt drehen:
 * Der Schalter "Hohe Genauigkeit" heisst fuer die Lehrkraft "langsamer, dafuer
 * Handschrift", und ein Vertauschen wuerde bei ausgeschaltetem Schalter still das
 * teure Modell ziehen (oder umgekehrt Handschrift durch das falsche Modell jagen).
 *
 * Zusaetzlich festgehalten: Die OCR-Aktion laeuft ueber `action: 'ocr'`, nicht ueber
 * 'vision'. 'vision' waere mistral-large ueber /chat/completions und damit gerade
 * NICHT der OCR-Endpunkt.
 *
 * GELTUNGSBEREICH — der Schalter existiert nur im SaaS:
 * BatchHeader blendet ihn unter `!isLocalInstance() && provider === 'mistral'` ein.
 * In Community und Desktop ist er ausgeblendet, `ocrStrategy` bleibt auf 'standard'
 * und `isComplex` damit dauerhaft false. Dort fuehrt kein Weg ueber den Schalter zum
 * Qwen-Pfad; wer dort Handschrift verarbeiten will, wechselt den Provider (eigener
 * openai-kompatibler Endpunkt oder Ollama-Vision).
 *
 * Serverseitig ist die Weiche dennoch fuer alle Editionen dieselbe — extract-image
 * wertet `isLocalInstance` nicht aus. Die Faelle unten gelten deshalb unveraendert,
 * nur sind die Schalterstellungen ausserhalb des SaaS nicht frei waehlbar.
 */
describe('extract-image: Anbieter-Weiche der Bilderkennung (SaaS)', () => {
    let res: any;

    const baseBody = (isComplex: boolean | undefined, provider: string) => ({
        buffers: ['YmFzZTY0'],
        mimeType: 'image/jpeg',
        pageCount: 1,
        ...(isComplex === undefined ? {} : { isComplex }),
        settings: { provider, mistralKey: 'm-key', openaiKey: 'o-key', openaiUrl: 'https://example.invalid/v1', openaiModel: 'Qwen3.6-35B-A3B-FP8' }
    });

    const run = async (body: any) => {
        const req: any = { method: 'POST', body, url: '/api/extract-image' };
        await (extractImageHandler as any)(req, res);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.MISTRAL_API_KEY = 'mock-mistral-key';
        process.env.OPENAI_API_KEY = 'mock-openai-key';
        res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() };
        (executeMistralRequest as jest.Mock).mockResolvedValue({ text: 'mistral-text', usage: {} });
        (executeOpenAIRequest as jest.Mock).mockResolvedValue({ text: 'openai-text', usage: {} });
        (executeOllamaRequest as jest.Mock).mockResolvedValue({ text: 'ollama-text', usage: {} });
        (isLocalInstance as jest.Mock).mockReturnValue(false);
    });

    it('nimmt bei ausgeschaltetem Schalter Mistral, nicht Qwen', async () => {
        await run(baseBody(false, 'mistral'));

        expect(executeMistralRequest).toHaveBeenCalled();
        expect(executeOpenAIRequest).not.toHaveBeenCalled();
    });

    it('ruft dabei den dedizierten OCR-Endpunkt auf, nicht die Vision-Aktion', async () => {
        await run(baseBody(false, 'mistral'));

        expect((executeMistralRequest as jest.Mock).mock.calls[0][0]).toBe('ocr');
    });

    it('laesst dem Provider die Wahl des OCR-Modells (kein Override am Aufrufort)', async () => {
        // Der vierte Parameter darf kein abweichendes OCR-Modell erzwingen — sonst
        // liefe die zentrale Konstante ins Leere.
        await run(baseBody(false, 'mistral'));

        const options = (executeMistralRequest as jest.Mock).mock.calls[0][3] || {};
        expect(options.model).toBeUndefined();
        // Feste Version statt beweglicher Kennung — siehe tests/unit/model-pinning-governance.test.ts.
        // Diese Zeile ist als Bremsschwelle gedacht: Ein Modellwechsel MUSS hier auffallen.
        expect(MISTRAL_OCR_MODEL).toBe('mistral-ocr-4-1');
    });

    it('schaltet bei eingeschaltetem Schalter auf Qwen um', async () => {
        await run(baseBody(true, 'mistral'));

        expect(executeOpenAIRequest).toHaveBeenCalled();
        expect(executeMistralRequest).not.toHaveBeenCalled();
    });

    it('bleibt ohne Angabe des Schalters bei Mistral', async () => {
        // Fehlt das Feld, darf die Route NICHT ins teure Modell rutschen.
        await run(baseBody(undefined, 'mistral'));

        expect(executeMistralRequest).toHaveBeenCalled();
        expect(executeOpenAIRequest).not.toHaveBeenCalled();
    });

    it('respektiert eine ausdrueckliche Anbieterwahl auch bei ausgeschaltetem Schalter', async () => {
        await run(baseBody(false, 'openai-compatible'));

        expect(executeOpenAIRequest).toHaveBeenCalled();
        expect(executeMistralRequest).not.toHaveBeenCalled();
    });

    /** 13.12.2026: Ohne anderen Startwert liefe der zweite Versuch in dieselbe Schleife. */
    it.each([['ollama', executeOllamaRequest], ['openai-compatible', executeOpenAIRequest]])('reicht den zweiten Leseversuch an %s durch', async (anbieter, aufruf) => {
        const body = baseBody(true, anbieter);
        await run({ ...body, settings: { ...body.settings, visionFehlversuche: 1 } });

        expect((aufruf as jest.Mock).mock.calls[0][1]).toMatchObject({ fehlversuche: 1 });
    });

    /** Geteilte Seiten (29.12.2026, `lib/bild-zuschnitt`). */
    it('reicht beide Haelften einer Seite in einem Aufruf an Ollama und rechnet eine Seite ab', async () => {
        await run({ ...baseBody(true, 'ollama'), buffers: [['oben', 'unten'], 'ganz'], pageCount: 2 });

        expect((executeOllamaRequest as jest.Mock).mock.calls.map(c => c[1].seitenBilder)).toEqual([['oben', 'unten'], ['ganz']]);
        expect((performBillingAction as jest.Mock).mock.calls[0][0].creditCost).toBe(2);
    });

    it('reicht beide Haelften auch an den OpenAI-kompatiblen Anbieter', async () => {
        await run({ ...baseBody(true, 'mistral'), buffers: [['oben', 'unten']] });

        expect((executeOpenAIRequest as jest.Mock).mock.calls.map(c => c[1].seitenBilder)).toEqual([['oben', 'unten']]);
        expect((performBillingAction as jest.Mock).mock.calls[0][0].creditCost).toBe(1);
    });

    it('verlangt die ganze Seite, wenn der Anbieter die Anfrage ablehnt, und rechnet nichts ab', async () => {
        (executeOpenAIRequest as jest.Mock).mockRejectedValueOnce(new AIProviderError('KI', 400));
        await run({ ...baseBody(true, 'mistral'), buffers: [['oben', 'unten']] });

        expect((res.json as jest.Mock).mock.calls[0][0].ganzeSeite).toBe(true);
        expect(performBillingAction).not.toHaveBeenCalled();
    });

    it('verlangt fuer Mistral OCR die ganze Seite', async () => {
        await run({ ...baseBody(false, 'mistral'), buffers: [['oben', 'unten']] });

        expect(res.status).toHaveBeenCalledWith(400);
        expect((res.json as jest.Mock).mock.calls[0][0].ganzeSeite).toBe(true);
        expect(executeMistralRequest).not.toHaveBeenCalled();
    });

    it('weist eine Seite aus drei Teilen ab', async () => {
        await run({ ...baseBody(false, 'ollama'), buffers: [['1', '2', '3']] });

        expect(res.status).toHaveBeenCalledWith(400);
        expect(executeMistralRequest).not.toHaveBeenCalled();
        expect(executeOllamaRequest).not.toHaveBeenCalled();
    });

    it('liest mit dem eigenen Lesemodell, wenn eines gewaehlt ist', async () => {
        const mit = (provider: string, felder: Record<string, string>) => {
            const body = baseBody(false, provider);
            return { ...body, settings: { ...body.settings, ...felder } };
        };
        await run(mit('ollama', { ollamaModel: 'korrektur', ollamaLesemodell: 'leser' }));
        expect((executeOllamaRequest as jest.Mock).mock.calls[0][2].ollamaModel).toBe('leser');

        await run(mit('openai-compatible', { openaiLesemodell: 'leser' }));
        expect((executeOpenAIRequest as jest.Mock).mock.calls[0][4].model).toBe('leser');
    });

    it('laesst Ollama-Instanzen unberuehrt', async () => {
        await run(baseBody(true, 'ollama'));

        expect(executeOllamaRequest).toHaveBeenCalled();
        expect(executeMistralRequest).not.toHaveBeenCalled();
        expect(executeOpenAIRequest).not.toHaveBeenCalled();
    });
});
