import React from 'react';
import { DIESER_RECHNER, OLLAMA_DOWNLOAD_BYTES, fehlenderPlatz, type RechnerBefund } from '@/lib/ai/ki-einrichtung';
import { EMPFOHLENES_OLLAMA_MODELL, anzeigeName, groesseInBytes } from '@/components/settings/ollama-vorschlaege';
import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { Rahmen, alsGb } from './Rahmen';

const Posten: React.FC<{ titel: string; children: React.ReactNode }> = ({ titel, children }) => (
    <div className="rounded-lg bg-muted p-4">
        <p className="m-0 text-sm font-medium text-foreground">{titel}</p>
        <p className="m-0 mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
);

/** Bild 2: Was geladen wird, und ob es auf die Festplatte passt. */
export const BestaetigenSchritt: React.FC<{ befund: RechnerBefund; onNeuPruefen: () => void }> = ({ befund, onNeuPruefen }) => {
    const { zeige, starte } = useEinrichtungStore();
    const modellBytes = groesseInBytes(EMPFOHLENES_OLLAMA_MODELL) ?? 0;
    const fehlt = fehlenderPlatz(befund, modellBytes);
    const ohneOllama = !befund.ollamaInstalliert;
    /** Nur unter Windows installiert Koreki selbst; anderswo braucht Ollama Administratorrechte. */
    const vonHand = ohneOllama && befund.plattform !== 'windows';

    return (
        <Rahmen
            titel="Das wird geladen"
            links={{ text: 'Zurück', onClick: () => zeige('wahl') }}
            rechts={fehlt > 0
                ? { text: 'Nochmal prüfen', onClick: onNeuPruefen }
                : { text: vonHand ? 'Ollama ist installiert' : 'Herunterladen und einrichten', onClick: () => void starte(DIESER_RECHNER, befund) }}
        >
            {ohneOllama && !vonHand && (
                <Posten titel={`Ollama, ${alsGb(OLLAMA_DOWNLOAD_BYTES)}`}>Das Programm, das die KI auf deinem Rechner ausführt. Von ollama.com.</Posten>
            )}
            {vonHand && (
                <Posten titel="Ollama, von dir installiert">
                    Öffne ein Terminal und gib ein: <code className="select-all font-mono text-foreground">curl -fsSL https://ollama.com/install.sh | sh</code>
                </Posten>
            )}
            <Posten titel={`${anzeigeName(EMPFOHLENES_OLLAMA_MODELL)}, ${alsGb(modellBytes)}`}>Liest die Handschrift und macht die Vorschläge.</Posten>

            {fehlt > 0 ? (
                <p className="m-0 text-sm text-destructive" role="alert">
                    Auf deiner Festplatte sind nur {alsGb(befund.freiBytes ?? 0)} frei. Mach noch {alsGb(fehlt)} Platz.
                </p>
            ) : befund.freiBytes !== null && (
                <p className="m-0 text-sm text-muted-foreground">Auf deiner Festplatte sind {alsGb(befund.freiBytes)} frei. Das reicht.</p>
            )}
            {ohneOllama && !vonHand && fehlt === 0 && (
                <p className="m-0 text-sm text-muted-foreground">Nach dem Download öffnet sich das Fenster von Ollama. Klick dort auf „Install“.</p>
            )}
        </Rahmen>
    );
};
