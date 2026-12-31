import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AblaufSection } from '../../../src/components/settings/AblaufSection';
import { LesemodellWahl } from '../../../src/components/settings/LesemodellWahl';
import { BatchHeader } from '../../../src/components/batch/BatchHeader';
import { useAblaufStore } from '../../../src/hooks/store/useAblaufStore';

/** „Ablauf bei Scans“ (31.12.2026): die Wahl in den Einstellungen und was sie am Stapel aendert. */
const kopf = (p: Partial<React.ComponentProps<typeof BatchHeader>> = {}) => render(
    <BatchHeader credits={100} ocrCreditsRequired={4} totalPendingCredits={2} pendingCount={2} loading={false}
        onShowConfirm={jest.fn()} avvAccepted {...p} />
);

beforeEach(() => {
    localStorage.clear();
    act(() => useAblaufStore.setState({ ablauf: 'schritte' }));
});

describe('Ablauf bei Scans', () => {
    it('zeigt „Automatisch“ zuerst und merkt sich die Wahl', () => {
        act(() => useAblaufStore.setState({ ablauf: 'automatisch' }));
        render(<AblaufSection />);
        expect(screen.getAllByRole('radio').map(r => r.dataset.testid)).toEqual(['ablauf-automatisch', 'ablauf-schritte']);
        expect(screen.getByTestId('ablauf-automatisch')).toHaveAttribute('aria-checked', 'true');

        fireEvent.click(screen.getByTestId('ablauf-schritte'));

        expect(screen.getByTestId('ablauf-schritte')).toHaveAttribute('aria-checked', 'true');
        expect(localStorage.getItem('koreki_ablauf_scans')).toBe('schritte');
    });

    it.each([[null, 'automatisch'], ['automatisch', 'automatisch'], ['schritte', 'schritte']])('gemerkt ist %s → startet mit %s', (gemerkt, erwartet) => {
        if (gemerkt) localStorage.setItem('koreki_ablauf_scans', gemerkt);
        jest.isolateModules(() => {
            expect(require('../../../src/hooks/store/useAblaufStore').useAblaufStore.getState().ablauf).toBe(erwartet);
        });
    });

    it('Schritt für Schritt: erst Bilderkennung, Korrigieren gesperrt', () => {
        kopf();
        expect(screen.getByRole('button', { name: /Bilderkennung/ })).toBeInTheDocument();
        expect(screen.getByTestId('korrigieren')).toBeDisabled();
    });

    it('Automatisch: nur noch „Korrigieren“, sofort bereit', () => {
        useAblaufStore.setState({ ablauf: 'automatisch' });
        const onShowConfirm = jest.fn();
        kopf({ onShowConfirm });
        expect(screen.queryByRole('button', { name: /Bilderkennung/ })).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('korrigieren'));
        expect(onShowConfirm).toHaveBeenCalledWith('process');
    });

    it('Automatisch: das Guthaben muss fuer Lesen UND Korrigieren reichen', () => {
        useAblaufStore.setState({ ablauf: 'automatisch' });
        kopf({ credits: 5 });
        expect(screen.getByTestId('korrigieren')).toBeDisabled();
    });
});

describe('Modell für die Bilderkennung', () => {
    it('erklaert sich erst, wenn ein eigenes Modell gewaehlt ist', () => {
        const wahl = (wert: string) => <LesemodellWahl wert={wert} onWahl={jest.fn()} modelle={[{ kennung: 'leser', name: 'Leser' }]} hinweis="Hinweis." />;
        const { rerender } = render(wahl(''));
        expect(screen.getByText('Wie für die Korrektur')).toBeInTheDocument();
        expect(screen.queryByText('Experimentell')).not.toBeInTheDocument();

        rerender(wahl('leser'));
        expect(screen.getByText('Experimentell')).toBeInTheDocument();
    });

    it('zeigt ein gespeichertes Modell auch, wenn der Server es gerade nicht meldet', () => {
        render(<LesemodellWahl wert="weg" onWahl={jest.fn()} modelle={[]} hinweis="Hinweis." />);
        expect(screen.getByText('weg')).toBeInTheDocument();
    });
});
