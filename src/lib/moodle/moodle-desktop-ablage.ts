import { vaultService } from '@/lib/ai/vault-service';

/**
 * Moodle-Zugang auf dem Desktop: Adresse im Speicher der App, Schlüssel im Tresor des
 * Betriebssystems. (In Community liegt beides auf dem Server: `moodle-server.ts`.)
 *
 * Der Schlüssel nie im Browser-Speicher — Wächter: `tests/unit/moodle-zugang-governance.test.ts`.
 */

export interface MoodleZugang {
    /** Basisadresse, wie `pruefeMoodleAdresse` sie liefert. */
    adresse: string;
    schluessel: string;
}

export const MOODLE_ADRESSE_SPEICHER = 'koreki_moodle_url';
const MOODLE_SCHLUESSEL_TRESOR = 'koreki-moodle-token';

export function leseDesktopAdresse(): string {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem(MOODLE_ADRESSE_SPEICHER) ?? '';
}

export async function leseDesktopZugang(): Promise<MoodleZugang | null> {
    const adresse = leseDesktopAdresse();
    if (!adresse) return null;
    const schluessel = await vaultService.getSecret(MOODLE_SCHLUESSEL_TRESOR);
    return schluessel ? { adresse, schluessel } : null;
}

export async function speichereDesktopZugang(zugang: MoodleZugang): Promise<void> {
    await vaultService.saveSecret(MOODLE_SCHLUESSEL_TRESOR, zugang.schluessel);
    localStorage.setItem(MOODLE_ADRESSE_SPEICHER, zugang.adresse);
}

export async function loescheDesktopZugang(): Promise<void> {
    localStorage.removeItem(MOODLE_ADRESSE_SPEICHER);
    await vaultService.deleteSecret(MOODLE_SCHLUESSEL_TRESOR);
}
