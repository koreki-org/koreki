import React, { useEffect, useRef } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { LaufBalken } from '@/components/ui/LaufBalken';
import { useModellLadenStore } from '@/hooks/store/useModellLadenStore';
import type { LadeStand } from '@/lib/ai/ollama-laden';
import { anzeigeName, groesseInBytes, vorhandeneFassung } from './ollama-vorschlaege';

interface OllamaModellStandProps {
    modell: string;
    /** Was Ollama gerade meldet. */
    installiert: string[];
    adresse: string;
    /** Fuer das Modell der Bilderkennung: nur melden, wenn es fehlt — der Rest steht schon oben. */
    nurWennFehlt?: boolean;
    /** Ins Bild ruecken: Unter der letzten sichtbaren Karte laege der Knopf sonst unter dem Fensterrand. */
    insBild?: boolean;
    /** Ein Download wurde fertig: die Liste neu holen. */
    onGeladen: () => void;
}

const GB = 1e9;
const inGb = (bytes: number): string => (bytes / GB).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Fuer den Balken: Vorleseprogramme sagen sonst „14500000000 Bytes“. */
const zehntelGb = (bytes: number): number => Math.round(bytes / (GB / 10)) / 10;
const IST_DIESER_RECHNER = /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;

const standText = ({ phase, geladen, gesamt }: LadeStand): string => {
    if (phase === 'pruefen') return 'Wird geprüft. Gleich fertig.';
    if (phase === 'vorbereiten' || !gesamt) return 'Download beginnt';
    return `${inGb(geladen)} von ${inGb(gesamt)} GB`;
};

/**
 * Ist das Modell da? Wenn nicht: laden, mit Fortschritt (01.01.2027).
 *
 * Steht direkt unter dem gewaehlten Modell. Bis dahin hiess es dort „Bitte manuell
 * nachladen“ — ohne zu sagen, wie.
 */
export const OllamaModellStand: React.FC<OllamaModellStandProps> = ({ modell, installiert, adresse, nurWennFehlt = false, insBild = false, onGeladen }) => {
    const { modell: imGang, stand, fehler, fertige, lade, halteAn } = useModellLadenStore();
    const gesehen = useRef(fertige);
    const feld = useRef<HTMLDivElement>(null);
    const name = anzeigeName(modell);

    useEffect(() => {
        if (insBild) feld.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }, [insBild, modell]);

    // Nicht am Ende von `lade`: Wer die Einstellungen inzwischen geschlossen und wieder
    // geoeffnet hat, saehe sonst weiter „noch nicht geladen“.
    useEffect(() => {
        if (gesehen.current === fertige) return;
        gesehen.current = fertige;
        onGeladen();
    }, [fertige, onGeladen]);

    const fassung = vorhandeneFassung(modell, installiert);
    if (nurWennFehlt && (fassung || stand)) return null;

    // Auch wenn inzwischen ein anderes Modell gewaehlt ist — sonst liefe der Download unsichtbar.
    if (stand && imGang) {
        return (
            <div ref={feld} className="px-1 py-2 space-y-2" data-testid="modell-stand">
                <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-foreground m-0"><span className="font-medium">{anzeigeName(imGang)} wird geladen</span> · {standText(stand)}</p>
                    <Button variant="ghost" size="sm" onClick={halteAn} className="h-8 text-xs">Anhalten</Button>
                </div>
                <LaufBalken fortschritt={stand.phase === 'laden' && stand.gesamt ? { fertig: zehntelGb(stand.geladen), gesamt: zehntelGb(stand.gesamt), einheit: 'GB' } : undefined} />
                <p className="text-xs text-muted-foreground m-0">{imGang !== modell && `Danach kannst du ${name} laden. `}Du kannst die Einstellungen schließen. Lass Koreki dabei geöffnet.</p>
            </div>
        );
    }

    if (fassung) {
        return (
            <p className="flex items-center gap-1.5 px-1 py-1 text-xs text-muted-foreground m-0" data-testid="modell-stand">
                <CheckCircle2 size={14} className="text-success shrink-0" />
                <span>Geladen{fassung !== modell && <>, in der Fassung <span className="font-mono">{fassung}</span></>}</span>
            </p>
        );
    }

    const groesse = groesseInBytes(modell);
    return (
        <div ref={feld} className="px-1 py-2 space-y-1.5" data-testid="modell-stand">
            <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-foreground m-0">
                    <span className="font-medium">{name} ist noch nicht geladen.</span>
                    {!IST_DIESER_RECHNER.test(adresse) && <span className="text-muted-foreground"> Es wird auf dem Rechner mit Ollama gespeichert.</span>}
                </p>
                <Button
                    size="sm"
                    onClick={() => void lade(adresse, modell, groesse)}
                    className="h-8 text-xs shrink-0"
                >
                    Laden{groesse ? ` (${inGb(groesse)} GB)` : ''}
                </Button>
            </div>
            {fehler && imGang === modell && <p className="text-xs text-destructive m-0" role="alert">{fehler}</p>}
        </div>
    );
};
