import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OllamaConfig } from '../../../src/components/settings/OllamaConfig';
import { fetchOllamaModels, pingOllama } from '../../../src/lib/ai/ollama-logic';
import { OLLAMA_VORSCHLAEGE } from '../../../src/components/settings/ollama-vorschlaege';

jest.mock('../../../src/lib/ai/ollama-logic', () => ({
    ...jest.requireActual('../../../src/lib/ai/ollama-logic'),
    pingOllama: jest.fn(),
    fetchOllamaModels: jest.fn()
}));

/**
 * ANLASS (31.12.2026): War der Ollama-Server nicht erreichbar, bot „Modell für die
 * Bilderkennung“ nur „Wie für die Korrektur“ an — ohne ein Wort, warum.
 */
const oeffne = (onSave = jest.fn(), ollamaLesemodell = '') => {
    render(<OllamaConfig mitLesemodell onSave={onSave} settings={{ ollamaUrl: 'http://x', ollamaModel: OLLAMA_VORSCHLAEGE[0].id, ollamaLesemodell }} />);
    return within(screen.getByTestId('lesemodell'));
};

describe('Modell für die Bilderkennung über Ollama', () => {
    it('bietet ohne Verbindung die Vorschlaege an und sagt, was los ist', async () => {
        (pingOllama as jest.Mock).mockResolvedValue({ success: false, isSelfSigned: false, version: '' });
        const onSave = jest.fn();
        const feld = oeffne(onSave);
        expect(await feld.findByText(/Ollama antwortet gerade nicht/)).toBeInTheDocument();

        fireEvent.click(feld.getByRole('button'));
        fireEvent.click(await screen.findByText(OLLAMA_VORSCHLAEGE[1].name, { selector: '[data-testid=lesemodell] *' }));
        expect(onSave).toHaveBeenCalledWith({ ollamaLesemodell: OLLAMA_VORSCHLAEGE[1].id });
    });

    it('zeigt mit Verbindung genau die Modelle des Servers', async () => {
        (pingOllama as jest.Mock).mockResolvedValue({ success: true, isSelfSigned: false, version: '1' });
        (fetchOllamaModels as jest.Mock).mockResolvedValue({ models: [OLLAMA_VORSCHLAEGE[0].id, 'eigener-leser:9b'] });
        const feld = oeffne();
        await waitFor(() => expect(fetchOllamaModels).toHaveBeenCalled());
        fireEvent.click(feld.getByRole('button'));
        expect(await screen.findByText('eigener-leser:9b')).toBeInTheDocument();
        expect(feld.queryByText(/antwortet gerade nicht/)).not.toBeInTheDocument();
    });
});
