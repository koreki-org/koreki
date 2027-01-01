import { create } from 'zustand';
import {
    DIESER_RECHNER, EinrichtungFehler, holeOllama, installiereOllama, pruefeRechner, starteOllama, testeLesen, type RechnerBefund, type Testergebnis
} from '@/lib/ai/ki-einrichtung';
import { pruefeOllama } from '@/lib/ai/ollama-verwaltung';
import { LADEN_ABGEBROCHEN } from '@/lib/ai/ollama-laden';
import { EMPFOHLENES_OLLAMA_MODELL, groesseInBytes, vorhandeneFassung } from '@/components/settings/ollama-vorschlaege';
import { useDashboardStore } from './useDashboardStore';
import { useModellLadenStore } from './useModellLadenStore';

/**
 * Die Einrichtung der KI beim ersten Start.
 *
 * Der Lauf liegt hier und nicht auf der Seite: Waehrend er laeuft, darf die Lehrkraft
 * Koreki benutzen und die Demo ansehen.
 */
export type Ansicht = 'wahl' | 'bestaetigen' | 'netz' | 'anbieter' | 'lauf' | 'fertig';
export type Schritt = 'holen' | 'installieren' | 'modell' | 'test';

interface EinrichtungStore {
    ansicht: Ansicht;
    adresse: string;
    /** Gehoert die Installation von Ollama zu diesem Lauf? Nur dann zeigt ihn die Liste. */
    mitOllama: boolean;
    /** Der laufende Schritt; `null`, wenn gerade nichts laeuft. */
    schritt: Schritt | null;
    /** Wo es stehen blieb — nach einem Fehler oder dem Anhalten. */
    stehtBei: Schritt | null;
    geholt: { geladen: number; gesamt: number };
    fehler: { titel: string; text: string } | null;
    ergebnis: Testergebnis | null;
    /** „Erst die Demo ansehen“: in dieser Sitzung nicht von selbst wieder oeffnen. */
    verschoben: boolean;
    demoGewuenscht: boolean;
    zeige: (ansicht: Ansicht) => void;
    spaeter: (mitDemo: boolean) => void;
    demoGeladen: () => void;
    starte: (adresse: string, befund?: RechnerBefund) => Promise<void>;
    weiter: () => Promise<void>;
    halteAn: () => void;
}

let abbruch: AbortController | null = null;

/** Laedt das Modell ueber denselben Speicher wie die Einstellungen — ein Download, ein Balken. */
async function ladeModell(adresse: string, signal: AbortSignal): Promise<string> {
    const befund = await pruefeOllama(adresse);
    if (!befund.erreichbar) throw new EinrichtungFehler('Ollama antwortet nicht', 'Prüfe, ob Ollama läuft, und versuche es noch einmal.');
    const vorhanden = vorhandeneFassung(EMPFOHLENES_OLLAMA_MODELL, befund.modelle);
    if (vorhanden) return vorhanden;

    const halteAn = () => useModellLadenStore.getState().halteAn();
    signal.addEventListener('abort', halteAn, { once: true });
    const { fertige } = useModellLadenStore.getState();
    await useModellLadenStore.getState().lade(adresse, EMPFOHLENES_OLLAMA_MODELL, groesseInBytes(EMPFOHLENES_OLLAMA_MODELL));
    signal.removeEventListener('abort', halteAn);
    signal.throwIfAborted();
    const danach = useModellLadenStore.getState();
    if (danach.fertige === fertige) throw new EinrichtungFehler('Das Modell wurde nicht geladen', danach.fehler ?? LADEN_ABGEBROCHEN);
    return EMPFOHLENES_OLLAMA_MODELL;
}

export const useEinrichtungStore = create<EinrichtungStore>((set, get) => ({
    ansicht: 'wahl',
    adresse: DIESER_RECHNER,
    mitOllama: false,
    schritt: null,
    stehtBei: null,
    geholt: { geladen: 0, gesamt: 0 },
    fehler: null,
    ergebnis: null,
    verschoben: false,
    demoGewuenscht: false,

    zeige: ansicht => set({ ansicht, fehler: null }),
    spaeter: mitDemo => set({ verschoben: true, demoGewuenscht: mitDemo }),
    demoGeladen: () => set({ demoGewuenscht: false }),

    starte: async (adresse, befund) => {
        if (get().schritt) return;
        set({ adresse, mitOllama: !!befund && !befund.ollamaInstalliert, stehtBei: null, ergebnis: null });
        await get().weiter();
    },

    weiter: async () => {
        if (get().schritt) return;
        const { signal } = (abbruch = new AbortController());
        const { adresse, mitOllama } = get();
        const gehe = (schritt: Schritt) => { signal.throwIfAborted(); set({ schritt, stehtBei: schritt }); };
        set({ ansicht: 'lauf', fehler: null });
        try {
            // Von vorn, aber ohne Doppeltes: Was schon da ist, erkennt jeder Schritt selbst.
            if (adresse === DIESER_RECHNER && !(await pruefeOllama(adresse)).erreichbar) {
                const { plattform, ollamaInstalliert } = await pruefeRechner();
                if (plattform === 'windows' && !ollamaInstalliert) {
                    gehe('holen');
                    await holeOllama((geladen, gesamt) => set({ geholt: { geladen, gesamt } }), signal);
                    gehe('installieren');
                    await installiereOllama();
                }
                await starteOllama(signal);
            }
            gehe('modell');
            const modell = await ladeModell(adresse, signal);
            gehe('test');
            const ergebnis = await testeLesen(adresse, modell, signal);
            useDashboardStore.getState().setAiSettings(alt => ({ ...alt, provider: 'ollama', ollamaUrl: adresse, ollamaModel: modell }));
            set({ schritt: null, stehtBei: null, ergebnis, ansicht: 'fertig' });
        } catch (err) {
            // Angehalten ist kein Fehler: „Weiter“ macht an derselben Stelle weiter.
            const fehler = signal.aborted ? null
                : err instanceof EinrichtungFehler ? { titel: err.titel, text: err.message }
                : { titel: 'Das hat nicht geklappt', text: 'Versuche es noch einmal.' };
            set({ schritt: null, fehler });
        }
    },

    halteAn: () => abbruch?.abort()
}));
