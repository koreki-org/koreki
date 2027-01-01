import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { LaufBalken } from '@/components/ui/LaufBalken';
import { useEinrichtungStore, type Schritt } from '@/hooks/store/useEinrichtungStore';
import { useModellLadenStore } from '@/hooks/store/useModellLadenStore';
import { EMPFOHLENES_OLLAMA_MODELL, anzeigeName } from '@/components/settings/ollama-vorschlaege';
import { OLLAMA_DOWNLOAD_BYTES, restMinuten } from '@/lib/ai/ki-einrichtung';
import { Rahmen, Zeile, alsGb } from './Rahmen';

const REIHENFOLGE: Schritt[] = ['holen', 'installieren', 'modell', 'test'];
const MODELL = anzeigeName(EMPFOHLENES_OLLAMA_MODELL);

/** Balken mit „7,4 von 17,7 GB, noch etwa 14 Minuten“. */
const Download: React.FC<{ geladen: number; gesamt: number }> = ({ geladen, gesamt }) => {
    const beginn = useRef<{ zeit: number; geladen: number } | null>(null);
    const [minuten, setMinuten] = useState<number | null>(null);

    useEffect(() => {
        if (geladen <= 0) return;
        const jetzt = { zeit: Date.now(), geladen };
        beginn.current ??= jetzt;
        setMinuten(restMinuten(beginn.current, jetzt, gesamt));
    }, [geladen, gesamt]);

    return (
        <div className="space-y-2">
            <p className="m-0">{geladen > 0 ? `${alsGb(geladen).replace(' GB', '')} von ${alsGb(gesamt)}` : 'Download beginnt'}{minuten !== null && `, noch etwa ${minuten} ${minuten === 1 ? 'Minute' : 'Minuten'}`}</p>
            <LaufBalken fortschritt={geladen > 0 && gesamt > 0 ? { fertig: Math.round(geladen / 1e8) / 10, gesamt: Math.round(gesamt / 1e8) / 10, einheit: 'GB' } : undefined} />
        </div>
    );
};

/** Bild 3: Es laeuft, steht still oder ist gescheitert. */
export const LaufSchritt: React.FC<{ zurDemo: { text: string; onClick: () => void } }> = ({ zurDemo }) => {
    const { schritt, stehtBei, mitOllama, geholt, fehler, weiter, halteAn, zeige } = useEinrichtungStore();
    const modellStand = useModellLadenStore(s => s.stand);
    const laeuft = schritt !== null;
    const stelle = REIHENFOLGE.indexOf(stehtBei ?? (mitOllama ? 'holen' : 'modell'));
    const marke = (letzter: Schritt, nummer: number): React.ReactNode =>
        stelle > REIHENFOLGE.indexOf(letzter) ? <Check size={14} className="text-success" aria-label="Fertig" /> : nummer;
    const ersteNummer = mitOllama ? 2 : 1;
    const ollamaTitel = stelle > 1 ? 'Ollama ist installiert' : schritt === 'holen' ? 'Ollama wird geladen' : schritt === 'installieren' ? 'Ollama wird installiert' : 'Ollama installieren';
    const modellTitel = stelle > 2 ? `${MODELL} ist geladen` : schritt === 'modell' ? `${MODELL} wird geladen` : `${MODELL} laden`;
    /** Im Fenster von Ollama kann Koreki nichts anhalten. */
    const anhalten = schritt === 'installieren' ? undefined : { text: 'Anhalten', onClick: halteAn };

    return (
        <Rahmen
            titel={fehler ? fehler.titel : laeuft ? 'Deine KI wird eingerichtet' : 'Angehalten'}
            text={fehler ? fehler.text : laeuft
                ? 'Du kannst Koreki schon benutzen und die Demo ansehen. Lass Koreki dabei geöffnet.'
                : 'Was schon geladen ist, bleibt erhalten.'}
            links={fehler ? { text: 'Anbieter in der EU nutzen', onClick: () => zeige('anbieter') } : laeuft ? anhalten : zurDemo}
            rechts={laeuft ? zurDemo : { text: fehler ? 'Nochmal versuchen' : 'Weiterladen', onClick: () => void weiter() }}
        >
            <ol className="m-0 list-none space-y-4 p-0" aria-live="polite">
                {mitOllama && (
                    <Zeile marke={marke('installieren', 1)} titel={ollamaTitel}>
                        {schritt === 'holen' && <Download geladen={geholt.geladen} gesamt={geholt.gesamt || OLLAMA_DOWNLOAD_BYTES} />}
                        {schritt === 'installieren' && 'Klick im Fenster von Ollama auf „Install“ und warte, bis es fertig ist.'}
                    </Zeile>
                )}
                <Zeile marke={marke('modell', ersteNummer)} titel={modellTitel} aktiv={stelle >= 2}>
                    {schritt === 'modell' && (modellStand?.phase === 'pruefen'
                        ? 'Wird geprüft. Gleich fertig.'
                        : <Download geladen={modellStand?.geladen ?? 0} gesamt={modellStand?.gesamt ?? 0} />)}
                </Zeile>
                <Zeile marke={marke('test', ersteNummer + 1)} titel="Kurzer Test" aktiv={stelle >= 3}>
                    {schritt === 'test' ? 'Koreki liest eine Beispielzeile. Beim ersten Mal dauert das etwas.' : 'Koreki liest eine Beispielzeile.'}
                </Zeile>
            </ol>
        </Rahmen>
    );
};
