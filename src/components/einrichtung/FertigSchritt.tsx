import React from 'react';
import { DIESER_RECHNER } from '@/lib/ai/ki-einrichtung';
import { EMPFOHLENES_OLLAMA_MODELL, anzeigeName } from '@/components/settings/ollama-vorschlaege';
import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { Rahmen } from './Rahmen';

/** Bild 4: Was der Test ergeben hat, auch wenn es nicht gut ist. */
export const FertigSchritt: React.FC<{ hatArbeit: boolean; onBeginnen: () => void }> = ({ hatArbeit, onBeginnen }) => {
    const { adresse, ergebnis, zeige } = useEinrichtungStore();
    const ort = adresse === DIESER_RECHNER ? 'auf diesem Rechner' : 'auf dem KI-Rechner';
    return (
        <Rahmen
            titel="Deine KI ist bereit"
            text={`${anzeigeName(EMPFOHLENES_OLLAMA_MODELL)} läuft ${ort}. ${ergebnis?.gelesen ? 'Die Beispielzeile wurde richtig gelesen.' : 'Die Beispielzeile wurde nicht ganz richtig gelesen. Prüfe die ersten Arbeiten besonders genau.'}`}
            links={ergebnis?.passt === false ? { text: 'Anbieter in der EU nutzen', onClick: () => zeige('anbieter') } : undefined}
            rechts={{ text: hatArbeit ? 'Zurück zu Koreki' : 'Erste Korrektur beginnen', onClick: onBeginnen }}
        >
            {ergebnis?.passt === false && (
                <p className="m-0 text-sm font-medium text-warning">Das Modell passt nicht ganz auf die Grafikkarte. Die Korrektur wird langsam.</p>
            )}
            <p className="m-0 text-sm text-muted-foreground">Ändern kannst du das jederzeit in den Einstellungen.</p>
        </Rahmen>
    );
};
