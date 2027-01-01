import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OllamaConfig } from '../../../src/components/settings/OllamaConfig';
import { installierteFassung, OLLAMA_VORSCHLAEGE, vorhandeneFassung } from '../../../src/components/settings/ollama-vorschlaege';
import { ladeOllamaModell, pruefeOllama } from '../../../src/lib/ai/ollama-verwaltung';
import { useModellLadenStore } from '../../../src/hooks/store/useModellLadenStore';
import type { AppSettings } from '../../../src/types';

jest.mock('../../../src/lib/ai/ollama-verwaltung', () => ({ pruefeOllama: jest.fn(), ladeOllamaModell: jest.fn() }));

const pruefe = pruefeOllama as jest.Mock;
const lade = ladeOllamaModell as jest.Mock;
const [QWEN38, QWEN4] = OLLAMA_VORSCHLAEGE.map(v => v.id);
const meldet = (...modelle: string[]) => ({ erreichbar: true, modelle, version: '1', selbstsigniert: false });
const NICHT_DA = { erreichbar: false, modelle: [], version: '', selbstsigniert: false };

const oeffne = (settings: Partial<AppSettings> = {}, onSave = jest.fn()) => {
    render(<OllamaConfig mitLesemodell onSave={onSave} settings={{ ollamaUrl: 'http://ki-rechner:11434', ollamaModel: QWEN38, ...settings }} />);
    return onSave;
};

beforeEach(() => {
    jest.clearAllMocks();
    useModellLadenStore.setState({ modell: null, stand: null, fehler: null });
});

/**
 * ANLASS (31.12.2026): War der Ollama-Server nicht erreichbar, bot „Modell für die
 * Bilderkennung“ nur „Wie für die Korrektur“ an — ohne ein Wort, warum.
 */
describe('Modell für die Bilderkennung über Ollama', () => {
    const feld = () => within(screen.getByTestId('lesemodell'));

    it('bietet ohne Verbindung die Vorschlaege an und sagt, was los ist', async () => {
        pruefe.mockResolvedValue(NICHT_DA);
        const onSave = oeffne();
        expect(await feld().findByText(/Ollama antwortet gerade nicht/)).toBeInTheDocument();
        expect(screen.queryByTestId('modell-stand')).not.toBeInTheDocument();

        fireEvent.click(feld().getByRole('button'));
        fireEvent.click(await screen.findByText(OLLAMA_VORSCHLAEGE[1].name, { selector: '[data-testid=lesemodell] *' }));
        expect(onSave).toHaveBeenCalledWith({ ollamaLesemodell: QWEN4 });
    });

    it('zeigt mit Verbindung genau die Modelle des Servers', async () => {
        pruefe.mockResolvedValue(meldet(QWEN38, 'eigener-leser:9b'));
        oeffne();
        await screen.findByText('Geladen');
        fireEvent.click(feld().getByRole('button'));
        expect(await screen.findByText('eigener-leser:9b')).toBeInTheDocument();
        expect(feld().queryByText(/antwortet gerade nicht/)).not.toBeInTheDocument();
    });
});

describe('Modell laden aus den Einstellungen', () => {
    it('laedt ein fehlendes Modell, zeigt den Stand und holt danach die Liste neu', async () => {
        pruefe.mockResolvedValueOnce(meldet(QWEN4)).mockResolvedValue(meldet(QWEN4, QWEN38));
        let fertig = () => {};
        lade.mockImplementation(({ aufStand }) => {
            aufStand({ phase: 'laden', geladen: 7.4e9, gesamt: 17.7e9 });
            return new Promise<void>(ok => { fertig = ok; });
        });
        const onSave = oeffne();

        expect(await screen.findByText(/Qwen 3.8 ist noch nicht geladen/)).toBeInTheDocument();
        // Die Karte bleibt gewaehlt; am 01.01.2027 sprang die Wahl auf „Eigene Modell-Konfiguration“.
        expect(screen.queryByLabelText('Manueller Modell-Tag')).not.toBeInTheDocument();
        expect(screen.getByText(/auf dem Rechner mit Ollama gespeichert/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Laden (17,7 GB)' }));

        expect(lade).toHaveBeenCalledWith(expect.objectContaining({ adresse: 'http://ki-rechner:11434', modell: QWEN38, erwartet: 17.7e9 }));
        expect(await screen.findByText(/7,4 von 17,7 GB/)).toBeInTheDocument();
        await act(async () => fertig());
        expect(await screen.findByText('Geladen')).toBeInTheDocument();
        // Frueher wurde aus der Wahl stillschweigend das andere Qwen, das schon da war.
        expect(onSave).not.toHaveBeenCalled();
    });

    it('bietet auch ein fehlendes Modell fuer die Bilderkennung an', async () => {
        pruefe.mockResolvedValue(meldet(QWEN38));
        oeffne({ ollamaLesemodell: 'gemma4:31b' });
        expect(await screen.findByText(/Gemma 31B ist noch nicht geladen/)).toBeInTheDocument();
        expect(screen.getByText('Geladen')).toBeInTheDocument();
    });

    it('rueckt den Knopf nach dem Klick auf eine Karte ins Bild, beim Oeffnen nicht', async () => {
        const rolle = jest.fn();
        Element.prototype.scrollIntoView = rolle;
        pruefe.mockResolvedValue(meldet());
        const Huelle = () => {
            const [settings, setSettings] = React.useState<Partial<AppSettings>>({ ollamaModel: QWEN38 });
            return <OllamaConfig settings={settings as AppSettings} onSave={neu => setSettings(alt => ({ ...alt, ...neu }))} />;
        };
        render(<Huelle />);
        await screen.findByText(/Qwen 3.8 ist noch nicht geladen/);
        expect(rolle).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /^Qwen 4/ }));
        expect(await screen.findByText(/Qwen 4 ist noch nicht geladen/)).toBeInTheDocument();
        expect(rolle).toHaveBeenCalledTimes(1);
    });

    it('haelt an, ohne einen Fehler zu melden', async () => {
        pruefe.mockResolvedValue(meldet());
        lade.mockImplementation(({ signal }) => new Promise((_, nein) => signal.addEventListener('abort', () => nein(new Error('aborted')))));
        oeffne();
        fireEvent.click(await screen.findByRole('button', { name: /^Laden/ }));
        fireEvent.click(await screen.findByRole('button', { name: 'Anhalten' }));
        expect(await screen.findByRole('button', { name: /^Laden/ })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('zeigt den Grund, wenn das Laden scheitert', async () => {
        pruefe.mockResolvedValue(meldet());
        lade.mockRejectedValue(new Error('Kein Speicherplatz.'));
        oeffne();
        fireEvent.click(await screen.findByRole('button', { name: /^Laden/ }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Kein Speicherplatz.');
    });

    it('zeigt einen laufenden Download auch beim anderen gewaehlten Modell', async () => {
        pruefe.mockResolvedValue(meldet());
        useModellLadenStore.setState({ modell: QWEN4, stand: { phase: 'laden', geladen: 1e9, gesamt: 37e9 } });
        oeffne();
        expect(await screen.findByText('Qwen 4 wird geladen')).toBeInTheDocument();
        expect(screen.getByText(/Danach kannst du Qwen 3.8 laden/)).toBeInTheDocument();
    });

    it('nennt den Grund, den der Koreki-Server kennt', async () => {
        pruefe.mockResolvedValue({ ...NICHT_DA, grund: 'Der KI-Server ki-rechner:11434 ist nicht erreichbar.' });
        oeffne();
        await waitFor(() => expect(screen.getByText(/ki-rechner:11434 ist nicht erreichbar/)).toBeInTheDocument());
    });
});

describe('vorhandeneFassung', () => {
    it('nimmt nur dasselbe Modell, nie ein anderes derselben Marke', () => {
        expect(vorhandeneFassung(QWEN38, [QWEN4])).toBeUndefined();
        expect(vorhandeneFassung(QWEN38, ['qwen3.8:latest'])).toBe('qwen3.8:latest');
        expect(vorhandeneFassung('gemma4:31b', ['gemma4:12b', 'gemma4:31b-it-q4_K_M'])).toBe('gemma4:31b-it-q4_K_M');
        expect(vorhandeneFassung('gemma4:31b', ['gemma4:12b'])).toBeUndefined();
        expect(vorhandeneFassung('mein-modell', ['mein-modell:latest'])).toBe('mein-modell:latest');
        expect(vorhandeneFassung('mein-modell:9b', ['mein-modell:latest'])).toBeUndefined();
        expect(installierteFassung({ ollamaModel: QWEN38 }, [QWEN4])).toEqual({});
    });
});
