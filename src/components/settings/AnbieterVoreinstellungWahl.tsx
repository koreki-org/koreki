import React from 'react';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { openExternal } from '@/lib/os-utils';
import { ANBIETER_VOREINSTELLUNGEN, SCHUL_HINWEIS, modellFuer, type AnbieterVoreinstellung, type VoreinstellungId } from '@/lib/ai/anbieter-voreinstellungen';

export type Auswahl = VoreinstellungId | 'eigene';

interface Props {
    auswahl: Auswahl;
    onWahl: (auswahl: Auswahl) => void;
    /** Das gespeicherte Modell — es wird gesendet, nicht die Vorgabe des Eintrags. */
    modell?: string;
    /** Wahl eines Modells bei einem Eintrag mit mehreren Modellen. */
    onModell: (kennung: string) => void;
}

/**
 * Die Modelle eines Eintrags als Karten, wie bei Ollama (25.11.2026). Jede Karte
 * sagt, wo das Modell läuft — bei DeutschlandGPT der eigentliche Unterschied.
 * Kein eigenes „Experimentell“: Das steht schon am Anbieter, und es gilt für
 * beide Modelle (`gepruefte-konfiguration.ts`).
 */
const ModellKarten: React.FC<{ eintrag: AnbieterVoreinstellung; modell?: string; onModell: (kennung: string) => void }> = ({ eintrag, modell, onModell }) => {
    const aktiv = modellFuer(eintrag, modell);
    return (
        <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Modell">
            {eintrag.modelle?.map(m => (
                <Button
                    key={m.kennung}
                    variant="outline"
                    role="radio"
                    aria-checked={aktiv === m.kennung}
                    onClick={() => onModell(m.kennung)}
                    className={`h-auto py-2.5 px-3 justify-between gap-3 whitespace-normal ${aktiv === m.kennung ? 'border-primary bg-primary/5' : ''}`}
                >
                    <span className="text-left">
                        <span className="block text-xs font-semibold text-foreground">{m.name}</span>
                        <span className="block text-xxs text-muted-foreground font-normal">{m.rechenzentrum}</span>
                        {m.lesemodell && (
                            <span className="block text-xxs text-muted-foreground font-normal">
                                Die Handschrift liest {eintrag.modelle?.find(l => l.kennung === m.lesemodell)?.name ?? m.lesemodell}.
                            </span>
                        )}
                    </span>
                    {aktiv === m.kennung && <CheckCircle2 size={16} className="text-primary shrink-0" />}
                </Button>
            ))}
        </div>
    );
};

/**
 * Welcher OpenAI-kompatible Anbieter: DeutschlandGPT, Mittwald oder eine eigene Adresse (23.11.2026).
 *
 * Die Einträge kommen aus `anbieter-voreinstellungen.ts`. Bei einem fertigen Eintrag
 * stehen Adresse und Modell fest; die Lehrkraft braucht nur noch den Schlüssel. Der
 * Link führt zur Seite, auf der sie beim Anbieter einen Zugang anlegt — immer im
 * Browser des Systems, nie im Koreki-Fenster (`openExternal`).
 *
 * Angezeigt wird das GESPEICHERTE Modell, solange eines gespeichert ist (24.11.2026).
 * Als die Vorgabe für Mittwald von Qwen 3.6 auf 3.8 wechselte, hätte eine bestehende
 * Einrichtung sonst „3.8“ gezeigt und weiter 3.6 gesendet.
 */
export const AnbieterVoreinstellungWahl: React.FC<Props> = ({ auswahl, onWahl, modell, onModell }) => {
    const gewaehlt = ANBIETER_VOREINSTELLUNGEN.find(a => a.id === auswahl);
    const optionen: { id: Auswahl; name: string }[] = [
        ...ANBIETER_VOREINSTELLUNGEN.map(a => ({ id: a.id, name: a.name })),
        { id: 'eigene', name: 'Eigene Adresse' },
    ];

    return (
        <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground ml-1">Anbieter</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Anbieter">
                {optionen.map(o => (
                    <Button
                        key={o.id}
                        variant="outline"
                        size="sm"
                        role="radio"
                        aria-checked={auswahl === o.id}
                        onClick={() => onWahl(o.id)}
                        className={`h-auto py-2 text-xs ${auswahl === o.id ? 'border-primary text-primary bg-primary/5' : 'text-muted-foreground'}`}
                    >
                        {o.name}
                    </Button>
                ))}
            </div>
            {gewaehlt ? (
                <div className="text-xs text-muted-foreground space-y-2 px-1">
                    <p className="m-0">{gewaehlt.hinweis} {SCHUL_HINWEIS}</p>
                    {gewaehlt.modelle && <ModellKarten eintrag={gewaehlt} modell={modell} onModell={onModell} />}
                    <p className="m-0">
                        {!gewaehlt.modelle && (
                            <>Modell <span className="font-medium text-foreground">{modell || gewaehlt.modell}</span>{' · '}</>
                        )}
                        <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs gap-1 align-baseline"
                            onClick={() => { void openExternal(gewaehlt.zugang); }}
                        >
                            Zugang bei {gewaehlt.name} anlegen <ExternalLink size={12} />
                        </Button>
                        {gewaehlt.aufladen && (
                            <>
                                {' · '}
                                <Button
                                    variant="link"
                                    size="sm"
                                    className="h-auto p-0 text-xs gap-1 align-baseline"
                                    onClick={() => { void openExternal(gewaehlt.aufladen as string); }}
                                >
                                    Guthaben aufladen <ExternalLink size={12} />
                                </Button>
                            </>
                        )}
                    </p>
                </div>
            ) : (
                <p className="text-xs text-muted-foreground px-1 m-0">
                    Für einen anderen OpenAI-kompatiblen Dienst, etwa einen Server deiner Schule.
                </p>
            )}
        </div>
    );
};
