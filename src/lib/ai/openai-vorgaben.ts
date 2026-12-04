/**
 * Die Vorgaben des OpenAI-kompatiblen Wegs — ohne jede Abhängigkeit (23.11.2026).
 *
 * Stand vorher in `constants.ts` (Adresse) und `provider-connection.ts` (Modell).
 * Beide Module hängen über `constants.ts` an der Netzwerksperre (`api-client.ts`),
 * und die Sperre liest die Anbieter-Liste (`anbieter-voreinstellungen.ts`), die
 * diese Vorgaben braucht — ein Kreis, der beim Laden zu „Cannot access … before
 * initialization“ führte. Hier stehen sie deshalb allein; die beiden alten Module
 * reichen sie unverändert weiter, kein Aufrufer muss etwas ändern.
 */

/** Adresse, wenn weder Einstellungen noch Env eine vorgeben: Mittwald. */
export const DEFAULT_OPENAI_COMPATIBLE_BASE_URL = 'https://llm.aihosting.mittwald.de/v1';

/**
 * Modell, wenn weder Einstellungen noch Env eines vorgeben.
 *
 * EINE Quelle (07.09.2026). Derselbe Wert stand zusaetzlich an vier Stellen als
 * Literal: im Platzhalter des Eingabefelds, in der SaaS-Auswahlkachel, im
 * OCR-Verteiler und im Anbieter selbst. Wer die Vorbelegung wechselt, muesste sonst
 * an fuenf Stellen daran denken — und die Oberflaeche zeigte ein anderes Modell an,
 * als der Anbieter tatsaechlich anspricht.
 *
 * Der Wert ist nicht beliebig: Die Kennzeichnung geprueft/experimentell haengt an
 * Anbieter UND Modell (`gepruefte-konfiguration.ts`). Eine Vorbelegung, die nicht
 * gemessen ist, darf nicht als geprueft erscheinen.
 *
 * Qwen 3.8 statt Qwen 3.6 seit dem 24.11.2026: dasselbe Modell wie lokal (Ollama,
 * „Empfohlen“), im SaaS (seit 19.10.2026) und bei DeutschlandGPT. Ueber Mittwald ist
 * es dort nicht besser gemessen als Qwen 3.6 — der Grund ist ein Modell ueberall.
 */
export const DEFAULT_OPENAI_COMPATIBLE_MODEL = 'Qwen3.8-27B-NVFP4';
