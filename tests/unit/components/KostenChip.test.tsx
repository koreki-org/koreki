import React from 'react';
import { act, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { KostenChip } from '@/components/batch/parts/KostenChip';
import { erfasseAufruf, setzeKostenZurueck } from '@/lib/ai/kosten-erfassung';
import type { TokenVerbrauch } from '@/lib/ai/chat-types';

/**
 * Kosten-Anzeige in der Detaillierten Analyse (Layer 1)
 *
 * Sie erscheint nur, wenn der Anbieter einen Betrag genannt hat, und sagt
 * „mind.“, sobald Aufrufe ohne Betrag dazwischen lagen.
 */

const mitKosten = (cost: number): TokenVerbrauch => ({ prompt_tokens: 1, cost } as TokenVerbrauch);

describe('KostenChip', () => {
    beforeEach(() => act(() => setzeKostenZurueck()));

    it('ohne Betrag erscheint nichts', () => {
        act(() => erfasseAufruf('correction', { prompt_tokens: 1 }));
        const { container } = render(<KostenChip />);
        expect(container).toBeEmptyDOMElement();
    });

    it('zeigt die Summe und folgt neuen Aufrufen', () => {
        act(() => erfasseAufruf('correction', mitKosten(0.4)));
        render(<KostenChip />);
        expect(screen.getByText('KI-Kosten:')).toBeInTheDocument();
        expect(screen.getByText(/^0,40\s€$/)).toBeInTheDocument();

        act(() => erfasseAufruf('vision', mitKosten(0.44)));
        expect(screen.getByText(/^0,84\s€$/)).toBeInTheDocument();
    });

    it('mit Aufrufen ohne Betrag steht „mind.“ davor', () => {
        act(() => {
            erfasseAufruf('ocr', { prompt_tokens: 1 });
            erfasseAufruf('correction', mitKosten(0.4));
        });
        render(<KostenChip />);
        expect(screen.getByText(/^mind\. 0,40\s€$/)).toBeInTheDocument();
    });
});
