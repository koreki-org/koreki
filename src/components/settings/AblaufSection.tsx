import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAblaufStore, type Ablauf } from '@/hooks/store/useAblaufStore';

const WAHL: { id: Ablauf; name: string; beschreibung: string }[] = [
    { id: 'automatisch', name: 'Automatisch', beschreibung: 'Koreki liest und korrigiert in einem Durchgang. Du prüfst am Ende neben der Handschrift.' },
    { id: 'schritte', name: 'Schritt für Schritt', beschreibung: 'Du prüfst den erkannten Text, bevor korrigiert wird.' },
];

/**
 * „Ablauf bei Scans“ — ganz oben in den Einstellungen, fuer jede Lehrkraft (31.12.2026).
 * Die Wahl gehoert der einzelnen Lehrkraft, s. `useAblaufStore`.
 */
export const AblaufSection: React.FC = () => {
    const { ablauf, setAblauf } = useAblaufStore();

    return (
        <section className="mb-6 pb-6 border-b border-border">
            <h3 id="ablauf-titel" className="text-xs font-medium text-muted-foreground mb-3">Ablauf bei Scans</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-labelledby="ablauf-titel">
                {WAHL.map(w => {
                    const gewaehlt = ablauf === w.id;
                    return (
                        <Button
                            key={w.id}
                            variant="outline"
                            role="radio"
                            aria-checked={gewaehlt}
                            data-testid={`ablauf-${w.id}`}
                            onClick={() => setAblauf(w.id)}
                            className={`h-full py-3 px-4 items-start justify-between gap-2 whitespace-normal rounded-xl ${gewaehlt ? 'border-primary bg-primary/5' : ''}`}
                        >
                            <span className="text-left">
                                <span className="block text-sm font-semibold text-foreground mb-0.5">{w.name}</span>
                                <span className="block text-xs text-muted-foreground font-normal leading-relaxed">{w.beschreibung}</span>
                            </span>
                            {/* Platz bleibt frei, damit der Text beim Umschalten nicht springt. */}
                            <CheckCircle2 size={16} className={`shrink-0 mt-0.5 ${gewaehlt ? 'text-primary' : 'invisible'}`} />
                        </Button>
                    );
                })}
            </div>
        </section>
    );
};
