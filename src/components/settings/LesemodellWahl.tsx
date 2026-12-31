import React from 'react';
import Dropdown from '@/components/ui/Dropdown';
import { Input } from '@/components/ui/Input';
import { EXPERIMENTELL_KENNZEICHEN } from '@/lib/ai/gepruefte-konfiguration';

interface LesemodellWahlProps {
    /** Das gewaehlte Lesemodell; leer = dasselbe wie fuer die Korrektur. */
    wert?: string;
    onWahl: (modell: string) => void;
    /** Modelle zur Auswahl. Fehlt die Liste, wird die Kennung eingetippt (eigene Adresse). */
    modelle?: { kennung: string; name: string }[];
    /** Was die Wahl bedeutet — steht nur da, wenn ein eigenes Modell gewaehlt ist. */
    hinweis: string;
    /** Warum die Liste gerade nicht alle Modelle zeigt. */
    unvollstaendig?: string;
}

const WIE_KORREKTUR = 'Wie für die Korrektur';

/**
 * „Modell für die Bilderkennung“ — eine Zeile unter der Modellwahl (31.12.2026).
 *
 * Bewusst klein: Der Standard („Wie für die Korrektur“) reicht den meisten, und ein
 * zweites Kartenfeld neben den Modellkarten saehe aus wie eine zweite Pflichtwahl.
 * Der erklaerende Satz erscheint erst, wenn er etwas zu erklaeren hat.
 */
export const LesemodellWahl: React.FC<LesemodellWahlProps> = ({ wert = '', onWahl, modelle, hinweis, unvollstaendig }) => {
    // Ein gespeichertes Modell, das gerade nicht in der Liste steht (Server aus), bleibt sichtbar.
    const liste = modelle && wert && !modelle.some(m => m.kennung === wert)
        ? [...modelle, { kennung: wert, name: wert }]
        : modelle;

    return (
        <div className="space-y-1.5" data-testid="lesemodell">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground ml-1">Modell für die Bilderkennung</span>
                {liste ? (
                    <Dropdown
                        size="sm"
                        className="sm:w-60"
                        value={wert}
                        onValueChange={onWahl}
                        options={[{ value: '', label: WIE_KORREKTUR }, ...liste.map(m => ({ value: m.kennung, label: m.name }))]}
                    />
                ) : (
                    <Input
                        aria-label="Modell für die Bilderkennung"
                        placeholder={WIE_KORREKTUR}
                        value={wert}
                        onChange={e => onWahl(e.target.value)}
                        className="h-8 text-xs sm:w-60"
                    />
                )}
            </div>
            {unvollstaendig && <p className="text-xs text-muted-foreground ml-1 m-0">{unvollstaendig}</p>}
            {wert && (
                <p className="text-xs text-muted-foreground ml-1 m-0">
                    <span className="font-medium text-warning">{EXPERIMENTELL_KENNZEICHEN}</span> · {hinweis}
                </p>
            )}
        </div>
    );
};
