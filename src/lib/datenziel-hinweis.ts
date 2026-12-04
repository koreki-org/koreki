import { DEFAULT_OPENAI_COMPATIBLE_BASE_URL } from './ai/constants';
import { rechenzentrumFuer, voreinstellungZurAdresse } from './ai/anbieter-voreinstellungen';
import type { AppSettings } from '../types';

/**
 * Der Satz, den die Lehrkraft vor dem Senden bestätigt: wohin die Arbeiten gehen.
 *
 * Er muss den Empfänger so genau nennen, wie die Einstellung ihn kennt. Bis zum
 * 11.11.2026 hieß es für jeden OpenAI-kompatiblen Anbieter nur „innerhalb der
 * Europäischen Union“ — auch für Mittwald, den voreingestellten Anbieter dieser
 * Familie, den Schulen über ihren eigenen Vertrag nutzen.
 *
 * Eine leere Adresse heißt: der Server nimmt seinen Vorgabewert, und der ist
 * Mittwald (`resolveOpenAiConnection`). Nur eine Server-Variable
 * `OPENAI_API_BASE` könnte das ändern; die kennt der Client nicht. Deshalb
 * fällt eine fremde Adresse auf den allgemeinen Satz zurück, statt einen
 * Empfänger zu nennen, der nicht stimmt.
 *
 * Seit dem 23.11.2026 kommen die Empfänger aus `anbieter-voreinstellungen.ts`
 * (Mittwald, DeutschlandGPT) — dieselbe Liste, aus der die Auswahl in den
 * Einstellungen und die Netzwerksperre gespeist werden. Seit dem 25.11.2026 hängt
 * der Satz zum Rechenzentrum am Modell: Bei DeutschlandGPT läuft Qwen 3.8 bei
 * T-Systems, GPT-6.2 Sol bei OpenAI.
 */

const VORSPANN = 'Ich bestätige, dass ich die oben hochgeladenen Dokumente anonymisiert habe.';

/** Wohin eine Adresse zeigt; eine leere Adresse ist der Server-Vorgabewert Mittwald. */
function empfaengerSatz(openaiUrl: string | undefined, openaiModel: string | undefined): string | undefined {
    const anbieter = voreinstellungZurAdresse(openaiUrl?.trim() || DEFAULT_OPENAI_COMPATIBLE_BASE_URL);
    if (!anbieter) return undefined;
    const satz = `Mir ist bekannt, dass die Daten zur Verarbeitung an die KI-Schnittstelle übertragen werden, die ${anbieter.empfaenger} betreibt.`;
    const rechenzentrum = rechenzentrumFuer(anbieter, openaiModel);
    return rechenzentrum ? `${satz} ${rechenzentrum}` : satz;
}

export function datenzielBestaetigung(settings?: Pick<AppSettings, 'provider' | 'openaiUrl' | 'openaiModel'>): string {
    if (settings?.provider === 'ollama') {
        return `${VORSPANN} Da Sie eine lokale KI-Instanz (Ollama) nutzen, verbleiben Ihre Daten vollständig innerhalb Ihrer Infrastruktur.`;
    }
    if (settings?.provider === 'mistral') {
        return `${VORSPANN} Mir ist bekannt, dass die Daten zur Verarbeitung an die europäische KI-Schnittstelle von Mistral AI (Paris, Frankreich) übertragen werden.`;
    }
    const empfaenger = settings?.provider === 'openai-compatible' ? empfaengerSatz(settings.openaiUrl, settings.openaiModel) : undefined;
    if (empfaenger) return `${VORSPANN} ${empfaenger}`;
    return `${VORSPANN} Mir ist bekannt, dass die Daten an eine KI-Schnittstelle innerhalb der Europäischen Union übertragen werden.`;
}
