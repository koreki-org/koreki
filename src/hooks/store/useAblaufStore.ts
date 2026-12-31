import { create } from 'zustand';

/**
 * „Ablauf bei Scans“ (31.12.2026).
 *
 * - `automatisch`: „Korrigieren“ liest und korrigiert in einem Durchgang; geprüft wird am
 *   Ende, Vorschlag gegen Handschrift.
 * - `schritte`: Erst die Bilderkennung, dann prüft die Lehrkraft den Text, dann korrigieren.
 *
 * Eine Vorliebe der einzelnen Lehrkraft, keine Vorgabe der Schule — deshalb im Browser
 * gemerkt wie die Seitenleiste und nicht in `AppSettings`, die ein Administrator fuer
 * alle setzt. Voreinstellung ist `automatisch` (Entscheidung von Andreas, 31.12.2026).
 */
export type Ablauf = 'schritte' | 'automatisch';

const SCHLUESSEL = 'koreki_ablauf_scans';

const gemerkt = (): Ablauf => {
    try {
        return localStorage.getItem(SCHLUESSEL) === 'schritte' ? 'schritte' : 'automatisch';
    } catch {
        return 'automatisch'; // Server oder gesperrter Speicher
    }
};

interface AblaufStore {
    ablauf: Ablauf;
    setAblauf: (ablauf: Ablauf) => void;
}

export const useAblaufStore = create<AblaufStore>((set) => ({
    ablauf: gemerkt(),
    setAblauf: (ablauf) => {
        set({ ablauf });
        try {
            localStorage.setItem(SCHLUESSEL, ablauf);
        } catch {
            // Nicht merkbar — die Wahl gilt trotzdem bis zum Neuladen.
        }
    }
}));

export const useIstAutomatisch = (): boolean => useAblaufStore(s => s.ablauf === 'automatisch');
