import { create } from 'zustand';
import { ladeOllamaModell } from '@/lib/ai/ollama-verwaltung';
import type { LadeStand } from '@/lib/ai/ollama-laden';
import { toErrorMessage } from '@/lib/error-message';

/**
 * Der laufende Modell-Download.
 *
 * Er liegt hier und nicht in den Einstellungen, damit er weiterlaeuft, wenn die Lehrkraft
 * das Fenster schliesst. Immer nur einer: Zwei grosse Downloads nebeneinander sind nicht
 * schneller, und der Balken sagte nicht mehr, worauf man wartet.
 */
interface ModellLadenStore {
    /** Das Modell, zu dem `stand` oder `fehler` gehoert. */
    modell: string | null;
    stand: LadeStand | null;
    fehler: string | null;
    /** Wie viele Downloads fertig wurden. Aendert sich die Zahl, ist die Modellliste veraltet. */
    fertige: number;
    lade: (adresse: string, modell: string, erwartet?: number) => Promise<void>;
    halteAn: () => void;
}

let abbruch: AbortController | null = null;

export const useModellLadenStore = create<ModellLadenStore>((set, get) => ({
    modell: null,
    stand: null,
    fehler: null,
    fertige: 0,
    lade: async (adresse, modell, erwartet) => {
        if (get().stand) return;
        const eigener = new AbortController();
        abbruch = eigener;
        set({ modell, fehler: null, stand: { phase: 'vorbereiten', geladen: 0, gesamt: erwartet ?? 0 } });
        try {
            await ladeOllamaModell({ adresse, modell, erwartet, signal: eigener.signal, aufStand: stand => set({ stand }) });
            set({ modell: null, stand: null, fertige: get().fertige + 1 });
        } catch (err) {
            // Angehalten ist kein Fehler: Der Knopf „Laden“ steht wieder da und macht dort weiter.
            set({ stand: null, fehler: eigener.signal.aborted ? null : toErrorMessage(err) });
        }
    },
    halteAn: () => abbruch?.abort()
}));
