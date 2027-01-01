import React, { useState } from 'react';
import { CheckCircle2, Globe, Laptop, Loader2, Network, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { beurteileGrafik, type RechnerBefund } from '@/lib/ai/ki-einrichtung';
import { useEinrichtungStore, type Ansicht } from '@/hooks/store/useEinrichtungStore';
import { Rahmen } from './Rahmen';

interface WahlSchrittProps {
    /** `null`, solange der Rechner noch geprueft wird. */
    befund: RechnerBefund | null;
    /** „Erst die Demo ansehen“, oder zurueck, wenn schon eine Korrektur offen ist. */
    spaeter: { text: string; onClick: () => void };
}

type Ziel = Extract<Ansicht, 'bestaetigen' | 'anbieter' | 'netz'>;

interface Weg {
    ziel: Ziel;
    icon: LucideIcon;
    titel: string;
    text: string;
    hinweis?: { text: string; ton: 'gut' | 'warnung' };
}

const GRAFIK_HINWEIS = {
    genuegt: { text: 'Deine Grafikkarte reicht aus.', ton: 'gut' },
    'zu-klein': { text: 'Deine Grafikkarte ist dafür zu klein. Eine Arbeit würde sehr lange dauern oder gar nicht fertig werden.', ton: 'warnung' },
    unbekannt: { text: 'Dafür braucht dein Rechner eine Grafikkarte mit 24 GB Speicher. Koreki konnte das nicht prüfen.', ton: 'warnung' }
} as const;

/** Bild 1: Welche KI? Passt die Grafikkarte nicht, steht der Anbieter in der EU vorn. */
export const WahlSchritt: React.FC<WahlSchrittProps> = ({ befund, spaeter }) => {
    const zeige = useEinrichtungStore(s => s.zeige);
    const [eigeneWahl, setEigeneWahl] = useState<Ziel | null>(null);
    const urteil = befund && beurteileGrafik(befund);
    const lokalEmpfohlen = urteil === 'genuegt';
    const gewaehlt = eigeneWahl ?? (lokalEmpfohlen ? 'bestaetigen' : 'anbieter');

    const lokal: Weg = {
        ziel: 'bestaetigen', icon: Laptop, titel: 'Auf diesem Rechner',
        text: 'Keine Schülerarbeit verlässt dein Gerät. Kostenlos.',
        hinweis: urteil ? GRAFIK_HINWEIS[urteil] : undefined
    };
    const anbieter: Weg = {
        ziel: 'anbieter', icon: Globe, titel: 'Bei einem Anbieter in der EU',
        text: 'Läuft auf jedem Rechner. Du brauchst einen Zugangsschlüssel und zahlst beim Anbieter.',
        hinweis: urteil === 'zu-klein' ? { text: 'Für deinen Rechner empfohlen.', ton: 'gut' } : undefined
    };
    const netz: Weg = {
        ziel: 'netz', icon: Network, titel: 'Auf einem anderen Rechner im Netz',
        text: 'Zum Beispiel auf dem KI-Rechner deiner Schule. Du brauchst nur die Adresse.'
    };
    const wege = lokalEmpfohlen ? [lokal, anbieter, netz] : [anbieter, lokal, netz];

    if (!befund) {
        return (
            <Rahmen titel="Welche KI soll für dich arbeiten?">
                <p className="flex items-center gap-2 m-0 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Koreki sieht nach, was dein Rechner kann.</p>
            </Rahmen>
        );
    }

    return (
        <Rahmen titel="Welche KI soll für dich arbeiten?" text="Ändern kannst du das jederzeit in den Einstellungen." links={spaeter} rechts={{ text: 'Weiter', onClick: () => zeige(gewaehlt) }}>
            <div className="grid gap-3" role="radiogroup" aria-label="Welche KI">
                {wege.map(({ ziel, icon: Icon, titel, text, hinweis }) => (
                    <Button
                        key={ziel}
                        variant="outline"
                        role="radio"
                        aria-checked={gewaehlt === ziel}
                        onClick={() => setEigeneWahl(ziel)}
                        className={`h-auto p-4 justify-start gap-4 whitespace-normal text-left ${gewaehlt === ziel ? 'border-primary bg-primary/5' : ''}`}
                    >
                        <Icon className={`w-5 h-5 shrink-0 self-start mt-0.5 ${gewaehlt === ziel ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden="true" />
                        <span className="flex-1">
                            <span className="block text-sm font-semibold text-foreground">{titel}</span>
                            <span className="block text-sm font-normal text-muted-foreground">{text}</span>
                            {hinweis && (
                                <span className={`mt-1 block text-sm font-medium ${hinweis.ton === 'gut' ? 'text-success' : 'text-warning'}`}>{hinweis.text}</span>
                            )}
                        </span>
                        {gewaehlt === ziel && <CheckCircle2 className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />}
                    </Button>
                ))}
            </div>
        </Rahmen>
    );
};
