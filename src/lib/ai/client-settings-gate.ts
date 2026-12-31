import { isKeycloakAuth, isLocalInstance } from '../env-context';
import { logger } from '../logger';
import { GlobalSettingsService } from '../services/global-settings-service';

/**
 * Anbieter-ADRESSEN, die ausschliesslich lokale Instanzen (Desktop / Community)
 * selbst bestimmen duerfen.
 *
 * Der Angriff haengt allein an der Adresse: setzt ein angemeldeter Nutzer eine
 * fremde `openaiUrl` und laesst den Schluessel weg, greift serverseitig der
 * Fallback auf OPENAI_API_KEY / MITTWALD_API_KEY — der produktive Server-
 * Schluessel geht dann als Bearer-Header an die fremde Adresse. Dieselbe Stelle
 * erlaubt Requests gegen interne Adressen (SSRF).
 *
 * Bewusst NICHT gefiltert werden:
 * - `provider`: die Wahl zwischen Mistral-OCR und Vision-Pfad ist die
 *   Schalterstellung "Hohe Genauigkeit" und eine legitime Nutzerentscheidung.
 * - `openaiKey` / `mistralKey`: eigene Schluessel sind das BYOK-Merkmal des
 *   PURE-Modus. Gegen die feste Server-Adresse gerichtet sind sie harmlos —
 *   sie kosten den Nutzer sein eigenes Kontingent, nicht unseres.
 */
const LOCAL_ONLY_CONNECTION_FIELDS = [
    'openaiUrl',
    'ollamaUrl'
] as const;

/**
 * Darf die Instanz ihre Anbieter-Adresse selbst bestimmen?
 *
 * Nur dort, wo Instanz und Nutzer dieselbe Partei sind — Desktop und Community
 * Single-User. Wer dort einen fremden Endpunkt setzt, verfuegt ueber seinen
 * eigenen Schluessel auf seiner eigenen Maschine.
 *
 * Community Multi-User (Keycloak) ist ausdruecklich NICHT eingeschlossen: dort
 * teilen sich mehrere Lehrkraefte einen Server mit einem hinterlegten Schluessel
 * der Schule. Ohne diese Trennung koennte jedes Kollegiumsmitglied den Schluessel
 * der Schule an eine eigene Adresse ausleiten — derselbe Angriff wie im SaaS,
 * nur mit kleinerem Radius.
 */
function instanceOwnsItsProviderEndpoint(): boolean {
    return isLocalInstance() && !isKeycloakAuth();
}

/**
 * Entfernt client-gelieferte Anbieter-Adressen ueberall dort, wo der Server
 * einen fremden Schluessel schuetzen muss. Muss in JEDER API-Route aufgerufen
 * werden, die `settings` aus dem Request an einen Provider weiterreicht —
 * direkt nach der Zod-Validierung, damit alle nachgelagerten Aufrufe die
 * bereinigte Fassung sehen. Der Audit-Test in
 * tests/unit/security-audit.test.ts erzwingt das.
 */
export function sanitizeClientAiSettings<T>(settings: T, endpoint?: string): T {
    if (!settings || typeof settings !== 'object' || instanceOwnsItsProviderEndpoint()) return settings;

    const source = settings as Record<string, unknown>;
    const stripped = LOCAL_ONLY_CONNECTION_FIELDS.filter(field => source[field] !== undefined);

    const sanitized: Record<string, unknown> = { ...source };
    stripped.forEach(field => delete sanitized[field]);

    if (stripped.length > 0) {
        logger.security('Client-gelieferte Anbieter-Verbindungsdaten verworfen', {
            endpoint: endpoint || 'unbekannt',
            fields: stripped.join(', ')
        });
    }

    return applyAdminProviderEndpoint(sanitized) as T;
}

/**
 * Setzt die Adresse wieder ein, die der Administrator im Einstellungs-Modal
 * hinterlegt hat.
 *
 * WARUM DAS HIER STEHT (09.09.2026): Entfernen allein reicht nicht. Der Server
 * hat die Admin-Einstellungen nie selbst gelesen — sie gingen ueber `/api/user`
 * an den Browser und kamen mit jeder Anfrage zurueck. Der Filter oben kappte
 * genau diesen Rueckweg, und danach stand der Server ohne Adresse da: Jede
 * Korrektur einer Schulinstanz mit Ollama endete im 500, obwohl Ollama
 * erreichbar war und im Modal korrekt eingetragen stand.
 *
 * Die Regel bleibt unveraendert — der CLIENT darf die Adresse nicht bestimmen.
 * Aber der ADMINISTRATOR darf es, und zwar dort, wo er es ohnehin tut. Sein Wert
 * kommt jetzt aus der Datei statt aus dem Umweg ueber den Browser.
 *
 * Nur in lokalen Instanzen: Im SaaS ist das Modal gar nicht erreichbar
 * (`global-ai-settings.ts` antwortet dort mit 403), dort bleibt die Server-Env
 * die einzige Quelle — aufgeloest weiter hinten in `provider-connection.ts`.
 *
 * ANBIETER UND MODELL (04.12.2026): In einer Schule waehlt sie der
 * Administrator, nicht die einzelne Lehrkraft — die Schule hat den Vertrag zur
 * Auftragsverarbeitung mit dem Anbieter, nicht die Lehrkraft. Das
 * Einstellungsfenster zeigt Nicht-Admins den Bereich gar nicht (SettingsModal);
 * das ist Darstellung, keine Absicherung. Hier steht die Regel: Was der Browser
 * an Modell schickt, faellt weg, und es gilt das des Administrators. Ohne
 * Eintrag dort greift wie ueberall die Server-Env.
 */
const MODELL_FELDER = ['ollamaModel', 'ollamaLesemodell', 'customOllamaModel', 'openaiModel', 'openaiLesemodell'] as const;
const VOM_ADMIN_GEWAEHLT = ['provider', ...MODELL_FELDER] as const;

function applyAdminProviderEndpoint(settings: Record<string, unknown>): Record<string, unknown> {
    if (!isLocalInstance()) return settings;

    const admin = GlobalSettingsService.getSettingsSync();
    const withAdminEndpoint = { ...settings };

    if (admin.openaiUrl) withAdminEndpoint.openaiUrl = admin.openaiUrl;
    if (admin.ollamaUrl) withAdminEndpoint.ollamaUrl = admin.ollamaUrl;

    // Das Modell des Browsers zaehlt nicht — auch dann nicht, wenn der
    // Administrator keines hinterlegt hat. Den Anbieter behaelt er nur, wenn
    // der Administrator keinen nennt (ohne Anbieter liefe die Anfrage ins Leere).
    for (const feld of MODELL_FELDER) delete withAdminEndpoint[feld];
    for (const feld of VOM_ADMIN_GEWAEHLT) {
        if (admin[feld]) withAdminEndpoint[feld] = admin[feld];
    }

    return withAdminEndpoint;
}
