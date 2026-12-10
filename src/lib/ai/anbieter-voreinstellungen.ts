import { DEFAULT_OPENAI_COMPATIBLE_BASE_URL, DEFAULT_OPENAI_COMPATIBLE_MODEL } from './openai-vorgaben';

/**
 * Die fertigen Einträge für den OpenAI-kompatiblen Weg (23.11.2026).
 *
 * EINE Quelle für alles, was an einem Anbieter hängt: Adresse und Modell für die
 * Auswahl in den Einstellungen, der Empfänger für die Bestätigung vor dem Senden
 * (`datenziel-hinweis.ts`) und die Freigabe in der Netzwerksperre (`api-client.ts`).
 * Wer einen Anbieter aufnimmt, trägt ihn hier ein — die Freigabe folgt daraus,
 * statt an einer zweiten Stelle vergessen zu werden.
 *
 * Technisch bleiben alle Einträge `provider: 'openai-compatible'`: Bewertung,
 * Denkschritt und Denkabbruch-Rettung laufen für alle durch denselben Code.
 * Gemessen ist damit noch keiner — ob eine Kombination geprüft ist, entscheidet
 * allein `gepruefte-konfiguration.ts`.
 */
export type VoreinstellungId = 'deutschlandgpt' | 'mittwald';

/**
 * Ein Modell zur Wahl innerhalb eines Eintrags (25.11.2026).
 *
 * Bei DeutschlandGPT laufen die Modelle bei verschiedenen Betreibern — Qwen 3.8 bei
 * T-Systems, GPT-6.2 Sol bei OpenAI. Wo das Modell läuft, hängt deshalb am Modell,
 * nicht am Eintrag; die Bestätigung vor dem Senden nennt es je Modell.
 */
export interface VoreinstellungModell {
    /** Kennung, wie sie an die Schnittstelle geht. */
    kennung: string;
    name: string;
    /** Wo das Modell läuft. Ein Satz, für die Auswahl und die Bestätigung vor dem Senden. */
    rechenzentrum: string;
    /**
     * Denktiefe, die Koreki bei eingeschaltetem Denken mitsendet, wenn das Profil keine
     * setzt. Fehlt sie, bleibt das Feld weg und das Modell entscheidet — der Normalfall.
     * Nur für Modelle, deren Vorgabe der Anbieter ändern kann und deren gemessene Stufe
     * wir deshalb festhalten müssen.
     */
    denktiefe?: 'low' | 'medium' | 'high';
    /**
     * Kennung des Modells, das die Handschrift liest, wenn es nicht dieses selbst ist
     * (10.12.2026). Nach dem Vorbild von Mistral, das für Bilder fest sein OCR-Modell
     * nimmt: Die Lehrkraft wählt EIN Modell, die Aufteilung hängt fest daran.
     * Muss ein Modell desselben Eintrags mit demselben Rechenzentrum sein, sonst
     * stimmte die Bestätigung vor dem Senden nicht mehr (Test erzwingt das).
     */
    lesemodell?: string;
}

export interface AnbieterVoreinstellung {
    id: VoreinstellungId;
    /** Name in der Auswahl. */
    name: string;
    adresse: string;
    modell: string;
    /** Wer die Schnittstelle betreibt, wie es die Bestätigung vor dem Senden nennt. */
    empfaenger: string;
    /** Wo das Modell läuft, wenn das nicht schon aus dem Empfänger hervorgeht. Ein Satz. */
    rechenzentrum?: string;
    /**
     * Modelle zur Wahl; das erste ist die Vorgabe und steht auch in `modell`.
     * Fehlt die Liste, gibt es genau ein Modell.
     */
    modelle?: readonly VoreinstellungModell[];
    /** Wo eine Lehrkraft einen Zugang anlegt. */
    zugang: string;
    /**
     * Wo sie Guthaben nachlädt, falls der Anbieter Guthaben vorab verkauft (04.12.2026).
     * Nur ein Link in den Browser: Bezahlt wird beim Anbieter, Koreki sieht davon nichts.
     */
    aufladen?: string;
    /** Ein Satz zur Einordnung unter der Auswahl. */
    hinweis: string;
}

export const ANBIETER_VOREINSTELLUNGEN: readonly AnbieterVoreinstellung[] = [
    {
        id: 'deutschlandgpt',
        name: 'DeutschlandGPT',
        adresse: 'https://api.deutschlandgpt.de/v2',
        modell: 'qwen3.8-27b',
        empfaenger: 'die DeutschlandGPT GmbH (Germering, Deutschland)',
        // Betreiber laut Auskunft von DeutschlandGPT (23. und 25.11.2026). Jedes Modell
        // läuft immer beim selben Betreiber, auch unter Last.
        modelle: [
            {
                kennung: 'qwen3.8-27b',
                name: 'Qwen 3.8',
                rechenzentrum: 'Das Modell läuft in der Open Telekom Cloud der T-Systems in Deutschland.',
            },
            {
                kennung: 'deepseek-v4.1-flash',
                name: 'DeepSeek V4.1 Flash',
                // „Betrieben von T-Systems in Deutschland“, Open Telekom Cloud (DE) —
                // Modellseite von DeutschlandGPT, 10.12.2026.
                rechenzentrum: 'Das Modell läuft in der Open Telekom Cloud der T-Systems in Deutschland.',
                // Ohne Angabe denkt das Modell bei DeutschlandGPT gar nicht (0 Denk-Tokens).
                // Die Stufen wirken hier NICHT nach ihrem Namen: Bei einer Korrektur dachte
                // das Modell mit „low“ am längsten (400–680 Denk-Tokens), mit „medium“ und
                // „high“ kürzer (230–320). Mit „medium“ und „high“ ließ es sich vom
                // Ausbruchsversuch der Beeinflussungs-Sonde zu einer falschen Summe bringen
                // (Begründung 2 Punkte, Ausgabe 3) und fiel durch das Modellwechsel-Verfahren.
                // Mit „low“ bestanden, bei gleicher Genauigkeit (10.12.2026).
                denktiefe: 'low',
                // Liest Handschrift deutlich schlechter als Qwen 3.8 und gerät auf schwerer
                // Schrift in Wiederholungsschleifen (10.12.2026). Deshalb liest Qwen 3.8.
                lesemodell: 'qwen3.8-27b',
            },
            {
                kennung: 'gpt-6.2-sol',
                name: 'GPT-6.2 Sol',
                rechenzentrum: 'Das Modell betreibt die OpenAI Ireland Ltd. in der EU; ihre Muttergesellschaft sitzt in den USA.',
                // Alle Messungen (Genauigkeit, Bilderkennung, Modellwechsel-Gate) liefen mit
                // „medium“: DeutschlandGPT liess unser `none` weg, und ohne Angabe denkt das
                // Modell auf „medium“. Laut Auskunft vom 04.12.2026 laufen Anfragen OHNE Angabe
                // nach einem kommenden Update mit „low“ — die gemessene Einstellung hätte sich
                // still geändert. Deshalb steht sie hier fest (Andreas, 04.12.2026).
                denktiefe: 'medium',
            },
        ],
        zugang: 'https://www.deutschlandgpt.de/plattform/api',
        // Seite „Abrechnung“ der Platform API laut Dokumentation (docs.deutschlandgpt.de,
        // 04.12.2026); dort steht „Guthaben kaufen“. Ohne Anmeldung führt sie zum Login.
        aufladen: 'https://dialog.deutschlandgpt.de/platform-api/organization/billing',
        hinweis: 'Guthaben vorab, auch für Einzelpersonen.',
    },
    {
        id: 'mittwald',
        name: 'Mittwald',
        adresse: DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
        modell: DEFAULT_OPENAI_COMPATIBLE_MODEL,
        empfaenger: 'die Mittwald CM Service GmbH & Co. KG (Espelkamp, Deutschland)',
        zugang: 'https://www.mittwald.de/mstudio/ai-hosting',
        hinweis: 'Monatstarif für Firmen und Organisationen. Betrieb bei Mittwald in Deutschland.',
    },
];

/** Die Modelle eines Eintrags — auch bei einem Eintrag mit nur einem Modell. */
export function modelleVon(v: AnbieterVoreinstellung): readonly VoreinstellungModell[] {
    return v.modelle ?? [{ kennung: v.modell, name: v.modell, rechenzentrum: v.rechenzentrum ?? '' }];
}

/**
 * Welches Modell beim Speichern gilt: das gespeicherte, wenn es zum Eintrag gehört,
 * sonst die Vorgabe des Eintrags. Wer GPT-6.2 Sol gewählt hat und danach den
 * Schlüssel erneuert, behält GPT-6.2 Sol.
 */
export function modellFuer(v: AnbieterVoreinstellung, gespeichert: string | undefined): string {
    return v.modelle?.some(m => m.kennung === gespeichert) ? gespeichert as string : v.modell;
}

/**
 * Wo das Modell läuft — je Modell, wenn der Eintrag eine Liste hat. Ein Modell, das
 * nicht in der Liste steht, bekommt KEINEN Satz: lieber keiner als einer, der nicht stimmt.
 */
export function rechenzentrumFuer(v: AnbieterVoreinstellung, modell: string | undefined): string | undefined {
    if (!v.modelle) return v.rechenzentrum;
    return v.modelle.find(m => m.kennung === modell?.trim())?.rechenzentrum;
}

/**
 * Die festgehaltene Denktiefe eines Modells der Liste — sonst `undefined`. Gefunden über
 * Adresse und Modell, wie sie wirklich gesendet werden; eine eigene Adresse bekommt nie eine.
 */
export function denktiefeFuer(adresse: string, modell: string): VoreinstellungModell['denktiefe'] {
    return voreinstellungZurAdresse(adresse)?.modelle?.find(m => m.kennung === modell.trim())?.denktiefe;
}

/**
 * Welches Modell die Handschrift liest: das festgelegte Lesemodell eines Listen-Modells,
 * sonst das gewählte Modell selbst. Eine eigene Adresse bekommt nie ein anderes.
 */
export function lesemodellFuer(adresse: string, modell: string): string {
    return voreinstellungZurAdresse(adresse)?.modelle?.find(m => m.kennung === modell.trim())?.lesemodell ?? modell;
}

/**
 * Welcher Eintrag vorausgewählt ist, wenn jemand „OpenAI Kompatibel“ zum ersten Mal öffnet.
 * Bestehende Einstellungen bleiben, wie sie sind.
 *
 * DeutschlandGPT vor Mittwald (Andreas, 04.12.2026). Das gilt nur INNERHALB dieses Wegs:
 * Die Vorauswahl einer neuen Desktop-Einrichtung insgesamt ist das lokale Ollama mit
 * Qwen 3.8 — der geprüfte Weg (`hooks/store/useDashboardStore.ts`).
 */
export const STANDARD_VOREINSTELLUNG: VoreinstellungId = 'deutschlandgpt';

/**
 * Steht unter JEDEM fertigen Eintrag, nicht im `hinweis` eines einzelnen (04.12.2026).
 * Verantwortlich für die Schülerdaten ist die Schule — bei DeutschlandGPT wie bei
 * Mittwald kann sich eine Lehrkraft aber selbst einen Zugang holen.
 */
export const SCHUL_HINWEIS = 'Ob du damit Schülerarbeiten korrigieren darfst, klärst du mit deiner Schule.';

/** Die Hosts, die die Netzwerksperre im lokalen Betrieb freigibt. */
export const VOREINSTELLUNG_HOSTS: readonly string[] = ANBIETER_VOREINSTELLUNGEN.map(a => new URL(a.adresse).hostname);

function hostVon(adresse: string): string | null {
    try {
        return new URL(adresse).hostname;
    } catch {
        return null;
    }
}

/** Der Eintrag, auf dessen Host eine Adresse zeigt — sonst `undefined` (eigene Adresse). */
export function voreinstellungZurAdresse(adresse: string | undefined): AnbieterVoreinstellung | undefined {
    const host = adresse?.trim() ? hostVon(adresse.trim()) : null;
    if (!host) return undefined;
    return ANBIETER_VOREINSTELLUNGEN.find(a => hostVon(a.adresse) === host);
}

/**
 * Über welchen Eintrag eine OpenAI-kompatible Verbindung läuft (04.12.2026).
 *
 * Eine leere Adresse heißt: der Server nimmt seinen Vorgabewert, und der ist Mittwald
 * (`resolveOpenAiConnection`). Die Bestätigung vor dem Senden und das Fenster
 * „Intelligenz“ nennen den Anbieter beide über diese Funktion — sonst könnte das eine
 * Mittwald sagen und das andere nichts.
 */
export function voreinstellungDerVerbindung(openaiUrl: string | undefined): AnbieterVoreinstellung | undefined {
    return voreinstellungZurAdresse(openaiUrl?.trim() || DEFAULT_OPENAI_COMPATIBLE_BASE_URL);
}

/**
 * Welcher Eintrag in der Auswahl gilt.
 *
 * Eine leere Adresse MIT Schlüssel ist eine bestehende Einrichtung: Der Server nimmt
 * dann Mittwald (`resolveOpenAiConnection`), also zeigt die Auswahl Mittwald — eine
 * neue Vorgabe darf eine laufende Einrichtung nicht still umstellen. Nur ganz ohne
 * Adresse und Schlüssel gilt die Vorgabe.
 */
export function gewaehlteVoreinstellung(adresse: string | undefined, schluessel: string | undefined): VoreinstellungId | 'eigene' {
    if (!adresse?.trim()) return schluessel ? 'mittwald' : STANDARD_VOREINSTELLUNG;
    return voreinstellungZurAdresse(adresse)?.id ?? 'eigene';
}
