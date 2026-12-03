import { apiClient } from '@/lib/api-client';
import { isLocalInstance } from '@/lib/env-context';
import { logger } from '@/lib/logger';
import { STANDARD_VORLAGE_ID } from '@/lib/ai/ki-vorlagen';

/**
 * Merkt sich, welches KI-Profil aktiv ist — dauerhaft, in jeder Betriebsart.
 * 📌
 *
 * Die Wahl lebt an zwei Orten: im Browser (`koreki_active_ai_profile_id`, alle
 * Betriebsarten) und im SaaS zusaetzlich beim Nutzer in der Datenbank. Wer nur
 * die Sitzung umstellt, bekommt beim naechsten Start das alte Profil zurueck —
 * `useAiGovernance` liest beide Orte.
 *
 * Bis zum 03.12.2026 stand diese Ablage nur im `onSave` des Intelligenz-
 * Fensters. Seitdem stellen sie auch der Modellwechsel und die Umstellung von
 * „Logik & Mathe" zurueck; drei Kopien derselben Zeilen waeren die naechste
 * Gelegenheit, eine davon zu vergessen.
 *
 * `null` oder die Kennung der Standard-Vorlage heisst: Standard. Gespeichert
 * wird dann NICHTS — Standard ist der Zustand ohne Eintrag.
 */
export function merkeKiProfilWahl(profilId: string | null | undefined): string | null {
    const ziel = profilId && profilId !== STANDARD_VORLAGE_ID ? profilId : null;

    if (ziel) {
        localStorage.setItem('koreki_active_ai_profile_id', ziel);
    } else {
        localStorage.removeItem('koreki_active_ai_profile_id');
    }

    if (!isLocalInstance()) {
        apiClient.fetch('/api/user/update-ai-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ profileId: ziel })
        }).catch(err => logger.error('KI-Profil-Wahl nicht gespeichert', err));
    }

    return ziel;
}
