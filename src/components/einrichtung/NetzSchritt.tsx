import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { normalizeOllamaUrl } from '@/lib/ai/ollama-logic';
import { pruefeOllama } from '@/lib/ai/ollama-verwaltung';
import { EMPFOHLENES_OLLAMA_MODELL, anzeigeName, groesseInBytes, vorhandeneFassung } from '@/components/settings/ollama-vorschlaege';
import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { oeffneHandbuch } from '@/lib/handbuch';
import { Rahmen, Zeile, alsGb } from './Rahmen';

/** „192.168.1.50“ genuegt: Protokoll und der uebliche Anschluss von Ollama kommen dazu. */
export function vollstaendigeAdresse(eingabe: string): string {
    const roh = eingabe.trim();
    const mitProtokoll = /^https?:\/\//i.test(roh) ? roh : `http://${roh}`;
    const mitAnschluss = /^http:\/\/[^/:]+\/?$/i.test(mitProtokoll) ? `${mitProtokoll.replace(/\/$/, '')}:11434` : mitProtokoll;
    return normalizeOllamaUrl(mitAnschluss);
}

type Stand = { art: 'offen' | 'prueft' | 'fehlt' } | { art: 'gefunden'; adresse: string; modellDa: boolean };

/** Die KI laeuft auf einem anderen Rechner. Dort installiert Koreki nichts; es laedt nur das Modell, auf Klick. */
export const NetzSchritt: React.FC = () => {
    const { zeige, starte } = useEinrichtungStore();
    const [eingabe, setEingabe] = useState('');
    const [stand, setStand] = useState<Stand>({ art: 'offen' });

    const pruefe = async () => {
        setStand({ art: 'prueft' });
        const adresse = vollstaendigeAdresse(eingabe);
        const befund = await pruefeOllama(adresse);
        setStand(befund.erreichbar
            ? { art: 'gefunden', adresse, modellDa: !!vorhandeneFassung(EMPFOHLENES_OLLAMA_MODELL, befund.modelle) }
            : { art: 'fehlt' });
    };
    const name = anzeigeName(EMPFOHLENES_OLLAMA_MODELL);
    const hauptaktion = stand.art === 'gefunden'
        ? { text: stand.modellDa ? 'Weiter' : 'Modell dort laden', onClick: () => void starte(stand.adresse) }
        : { text: stand.art === 'fehlt' ? 'Nochmal prüfen' : 'Verbindung prüfen', onClick: () => void pruefe(), disabled: !eingabe.trim() || stand.art === 'prueft' };

    return (
        <Rahmen titel="Wo läuft deine KI?" links={{ text: 'Zurück', onClick: () => zeige('wahl') }} rechts={hauptaktion}>
            <div>
                <label htmlFor="ki-adresse" className="mb-2 block text-sm font-medium text-foreground">Adresse des KI-Rechners</label>
                <Input
                    id="ki-adresse"
                    placeholder="192.168.1.50"
                    value={eingabe}
                    onChange={e => { setEingabe(e.target.value); setStand({ art: 'offen' }); }}
                    onKeyDown={e => { if (e.key === 'Enter' && eingabe.trim()) void pruefe(); }}
                />
            </div>
            {stand.art === 'gefunden' && (
                <div className="space-y-2 text-sm text-muted-foreground" role="status">
                    <p className="m-0 flex items-center gap-2 font-medium text-success"><CheckCircle2 size={16} /> Ollama gefunden.</p>
                    <p className="m-0">{stand.modellDa
                        ? `${name} ist dort schon geladen.`
                        : `${name} fehlt dort noch, ${alsGb(groesseInBytes(EMPFOHLENES_OLLAMA_MODELL) ?? 0)}. Es wird auf dem KI-Rechner gespeichert, nicht auf deinem Gerät.`}</p>
                    <p className="m-0">Die Arbeiten gehen an diesen Rechner und sonst nirgendwohin.</p>
                </div>
            )}
            {stand.art === 'fehlt' && (
                <div className="space-y-4" role="alert">
                    <p className="m-0 text-sm font-medium text-foreground">Dort antwortet kein Ollama. Prüfe drei Dinge:</p>
                    <ol className="m-0 list-none space-y-3 p-0">
                        <Zeile marke={1} titel="Ollama ist auf dem KI-Rechner installiert und läuft." />
                        <Zeile marke={2} titel="Ollama ist im Netz freigegeben.">
                            Ab Werk ist es das nicht.{' '}
                            <Button variant="link" className="h-auto p-0 align-baseline" onClick={() => { void oeffneHandbuch('andererRechner'); }}>Anleitung öffnen</Button>
                        </Zeile>
                        <Zeile marke={3} titel="Du bist im selben Netz.">Von zu Hause brauchst du das VPN der Schule.</Zeile>
                    </ol>
                </div>
            )}
        </Rahmen>
    );
};
