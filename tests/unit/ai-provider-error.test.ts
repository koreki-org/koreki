import {
    AIConfigError,
    AIProviderError,
    GUTHABEN_MESSAGE,
    isAIProviderError,
    resolveAiHttpError
} from '../../src/lib/ai/provider-error';

jest.mock('../../src/lib/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), security: jest.fn() }
}));

describe('resolveAiHttpError', () => {
    describe('Anbieter-Fehler behalten ihren Status', () => {
        // Der Kern der Regression: Ein abgelehnter Schlüssel kam als 500 an und war
        // damit von einem echten Absturz nicht zu unterscheiden.
        it.each([401, 403])('uebersetzt Upstream-%i in 502 mit Zugangs-Hinweis', (upstream) => {
            const { status, message } = resolveAiHttpError(
                new AIProviderError('Mittwald', upstream, 'Authentication error.'),
                'Fallback'
            );
            expect(status).toBe(502);
            expect(message).toContain('Zugang abgelehnt');
            expect(message).toContain('Kontingent');
        });

        it('gibt niemals 401 zurueck — das loest im apiClient einen teuren Retry aus', () => {
            const statuses = [400, 401, 402, 403, 404, 422, 429, 500, 502, 503];
            for (const upstream of statuses) {
                const { status } = resolveAiHttpError(
                    new AIProviderError('Mittwald', upstream, ''),
                    'Fallback'
                );
                expect(status).not.toBe(401);
            }
        });

        it('reicht 429 als 429 durch', () => {
            const { status, message } = resolveAiHttpError(
                new AIProviderError('Mistral', 429, 'rate limited'),
                'Fallback'
            );
            expect(status).toBe(429);
            expect(message).toContain('überlastet');
        });

        it.each([400, 404, 422])('meldet Upstream-%i als abgelehnte Anfrage', (upstream) => {
            const { status, message } = resolveAiHttpError(
                new AIProviderError('Mittwald', upstream, 'model not found'),
                'Fallback'
            );
            expect(status).toBe(502);
            expect(message).toContain('Modell');
        });

        it('meldet Upstream-5xx als nicht erreichbar', () => {
            const { status, message } = resolveAiHttpError(
                new AIProviderError('Ollama', 503, ''),
                'Fallback'
            );
            expect(status).toBe(502);
            expect(message).toContain('nicht erreichbar');
        });
    });

    describe('Der Antworttext des Anbieters bleibt auf dem Server', () => {
        it('reicht das Upstream-Detail nicht an den Client durch', () => {
            const detail = 'Bearer sk-cmJrGEHEIM im Request-Header abgelehnt';
            const { message } = resolveAiHttpError(
                new AIProviderError('Mittwald', 401, detail),
                'Fallback'
            );
            expect(message).not.toContain('sk-cmJr');
            expect(message).not.toContain(detail);
        });
    });

    describe('Nutzerseitige Faelle behalten Vorrang', () => {
        it('meldet fehlende Credits als 402 mit Originaltext', () => {
            const { status, message } = resolveAiHttpError(
                new Error('Nicht genügend Credits vorhanden.'),
                'Fallback'
            );
            expect(status).toBe(402);
            expect(message).toBe('Nicht genügend Credits vorhanden.');
        });

        it('meldet fehlende AVV-Zustimmung als 403', () => {
            const { status } = resolveAiHttpError(new Error('AVV nicht akzeptiert'), 'Fallback');
            expect(status).toBe(403);
        });

        it('stellt Credits ueber einen gleichzeitigen Anbieter-Fehler', () => {
            // Billing wirft, bevor der Anbieter überhaupt gefragt wird — die
            // fachliche Meldung darf nicht von einem 502 verdeckt werden.
            const err = new AIProviderError('Mittwald', 401, '');
            (err as unknown as { message: string }).message = 'Nicht genügend Credits';
            expect(resolveAiHttpError(err, 'Fallback').status).toBe(402);
        });
    });

    describe('Konfigurations- und Rueckfallpfade', () => {
        it('meldet einen fehlenden Schluessel als 503', () => {
            const { status, message } = resolveAiHttpError(
                new AIConfigError('Mittwald/OpenAI API-Key fehlt.'),
                'Fallback'
            );
            expect(status).toBe(503);
            expect(message).toBe('Mittwald/OpenAI API-Key fehlt.');
        });

        it('erkennt ein Rate-Limit weiterhin am Text (Desktop-Proxy ohne Status)', () => {
            const { status } = resolveAiHttpError(
                new Error('Desktop Proxy Fehler: rate limit exceeded'),
                'Fallback'
            );
            expect(status).toBe(429);
        });

        it('faellt fuer unbekannte Fehler auf 500 zurueck', () => {
            expect(resolveAiHttpError(new Error('Kaputt'), 'Fallback')).toEqual({
                status: 500,
                message: 'Kaputt'
            });
        });

        it('nutzt die Fallback-Meldung, wenn der Fehler keinen Text traegt', () => {
            expect(resolveAiHttpError(new Error(''), 'Fallback-Meldung')).toEqual({
                status: 500,
                message: 'Fallback-Meldung'
            });
        });
    });
});

/**
 * Speichermangel auf dem lokalen KI-Server (20.10.2026): Ein Handyfoto forderte im
 * Bild-Encoder 17 GB an. Der Rohtext bleibt im Protokoll, die Lehrkraft bekommt
 * eine Meldung, mit der sie etwas anfangen kann.
 */
/**
 * Leeres Guthaben oder erreichtes Limit (09.12.2026): DeutschlandGPT antwortet mit 402.
 * Das ist kein falscher Schluessel und braucht keinen Administrator.
 */
describe('Guthaben aufgebraucht (Upstream-402)', () => {
    it('meldet Aufladen statt "Zugang abgelehnt", als 502 und ohne Anbieter-Text', () => {
        const { status, message } = resolveAiHttpError(
            new AIProviderError('OpenAI-kompatibler Anbieter', 402, 'Insufficient balance: https://example.invalid/aufladen'),
            'Fallback'
        );
        expect(status).toBe(502);
        expect(message).toBe(GUTHABEN_MESSAGE);
        expect(message).not.toContain('example.invalid');
    });
});

describe('Speichermangel auf dem KI-Server', () => {
    const OLLAMA_OOM = 'an error was encountered while running the model: cudaMalloc failed: out of memory\n'
        + 'ggml_gallocr_reserve_n_impl: failed to allocate CUDA0 buffer of size 17183641344';

    it('wird als Grafikspeicher-Problem gemeldet, nicht als "nicht erreichbar"', () => {
        const { status, message } = resolveAiHttpError(new AIProviderError('Ollama', 500, OLLAMA_OOM), 'Fallback');
        expect(status).toBe(502);
        expect(message).toContain('Grafikspeicher');
        expect(message).not.toContain('cudaMalloc');
    });

    it('andere Serverfehler bleiben "nicht erreichbar"', () => {
        const { message } = resolveAiHttpError(new AIProviderError('Ollama', 500, 'model runner has unexpectedly stopped'), 'Fallback');
        expect(message).toContain('nicht erreichbar');
    });
});

describe('AIProviderError', () => {
    it('bewahrt Anbieter, Status und Detail fuer den Server-Log', () => {
        const err = new AIProviderError('Mittwald', 401, 'Authentication error.');
        expect(isAIProviderError(err)).toBe(true);
        expect(err.provider).toBe('Mittwald');
        expect(err.upstreamStatus).toBe(401);
        expect(err.upstreamDetail).toBe('Authentication error.');
    });

    it('traegt bei 402 schon selbst die Guthaben-Meldung — ohne Server sieht die Lehrkraft genau diesen Text', () => {
        expect(new AIProviderError('OpenAI-kompatibler Anbieter', 402, 'Insufficient balance').message).toBe(GUTHABEN_MESSAGE);
        expect(new AIProviderError('Mittwald', 401).message).not.toBe(GUTHABEN_MESSAGE);
    });

    it('erkennt fremde Fehler nicht faelschlich als Anbieter-Fehler', () => {
        expect(isAIProviderError(new Error('irgendwas'))).toBe(false);
        expect(isAIProviderError(null)).toBe(false);
    });
});
