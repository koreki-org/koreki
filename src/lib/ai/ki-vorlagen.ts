import type { AppSettings, AiProfile } from '@/types';
import { TEMPERATURE_MINIMUM, TOP_P_DEFAULT } from './temperature-guidance';
import {
    GEPRUEFTE_MODELLE,
    GEPRUEFTER_ANBIETER,
    EXPERIMENTELL_BEGRUENDUNG,
    aktivesModell
} from './gepruefte-konfiguration';
import { voreinstellungDerVerbindung } from './anbieter-voreinstellungen';

/**
 * Die Vorlage „Standard" — je Modell, aus EINER Tabelle.
 * 🧭
 *
 * ANLASS (03.12.2026). Das Fenster „Intelligenz" war urspruenglich fuer
 * Korrekturweisen gedacht („Logik & Mathe"), wurde aber zunehmend fuer
 * Modelle benutzt: Lehrkraefte legten Profile wie „Qwen_3_8" an, weil die
 * passenden Werte vom Modell abhaengen. Gleichzeitig sagte nichts, wann man
 * die gemessene Konfiguration verlaesst — gewarnt wurde nur bei der
 * Modellwahl, nicht bei abweichenden Werten.
 *
 * WAS GEMESSEN IST (Betriebsanleitung §4.2): Qwen 3.6, Qwen 3.8 und Qwen 4 ueber
 * lokales Ollama, jeweils mit dem KI-Profil „Standard" und den Standard-Skills.
 * Alle Modelle mit DENSELBEN Werten. Deshalb:
 *
 *  - `GRUNDWERTE` steht einmal da.
 *  - `JE_MODELL` hat fuer jedes gepruefte Modell einen Eintrag, der nur die
 *    ABWEICHUNG nennt. Leer heisst: Grundwerte. Wer Qwen 3.8 anders einstellen
 *    will, traegt es dort ein — Qwen 3.6 bleibt unberuehrt.
 *  - Der Schluessel ist der Typ der gemessenen Modelle: Ein neu aufgenommenes
 *    Modell ohne Eintrag bricht schon den Compiler.
 *
 * Eine Abweichung aendert, was „geprueft" bedeutet. Der Waechter
 * `ki-vorlagen-governance.test.ts` vergleicht die Werte der geprueften Modelle
 * mit der Betriebsanleitung — wer hier aendert, ohne neu zu messen und die
 * Anleitung nachzuziehen, faellt durch.
 */

/** Die Werte, die ein KI-Profil traegt. */
export type KiWerte = Pick<AiProfile,
    'temperature' | 'topP' | 'maxTokens' | 'presencePenalty' | 'enableThinking'
    | 'visionTemperature' | 'visionTopP' | 'visionMaxTokens' | 'visionPresencePenalty'
> & { ollamaNumCtx: number };

export const GRUNDWERTE: Readonly<KiWerte> = {
    temperature: TEMPERATURE_MINIMUM,
    topP: TOP_P_DEFAULT,
    maxTokens: 32768,
    presencePenalty: 0.0,
    enableThinking: true,
    visionTemperature: 0.0,
    visionTopP: 0.8,
    visionMaxTokens: 32768,
    visionPresencePenalty: 0.0,
    ollamaNumCtx: 0
};

type GeprueftesModell = (typeof GEPRUEFTE_MODELLE)[number];

/** Je gemessenem Modell: Anzeigename und Abweichung von den Grundwerten. */
export const JE_MODELL: Readonly<Record<GeprueftesModell, { name: string; abweichung: Partial<KiWerte> }>> = {
    'qwen3.6': { name: 'Qwen 3.6', abweichung: {} },
    'qwen3.8:27b-mtp-q4_k_m': { name: 'Qwen 3.8', abweichung: {} },
    'qwen4:35b-a3b-q4_k_m': { name: 'Qwen 4', abweichung: {} }
};

export const STANDARD_VORLAGE_ID = 'system-standard';
export const STANDARD_VORLAGE_NAME = 'Standard';

type Verbindung = Pick<AppSettings, 'provider' | 'ollamaModel' | 'openaiModel' | 'model' | 'openaiUrl'>;

/** Das gemessene Modell dieser Verbindung — `null` bei jeder anderen. Dieselbe Regel wie `istGepruefteKonfiguration`. */
export function geprueftesModell(verbindung: Verbindung): GeprueftesModell | null {
    if (verbindung.provider !== GEPRUEFTER_ANBIETER) return null;
    const m = aktivesModell(verbindung).toLowerCase();
    return GEPRUEFTE_MODELLE.find(gemessen => m.includes(gemessen)) ?? null;
}

/**
 * Wie das verbundene Modell in der Oberflaeche heisst: gemessene Modelle und die
 * Modelle der Anbieter-Liste (z. B. „GPT-6.2 Sol“) mit Namen, sonst die Kennung.
 */
export function modellAnzeige(verbindung: Verbindung): string {
    const gemessen = geprueftesModell(verbindung);
    if (gemessen) return JE_MODELL[gemessen].name;
    const kennung = aktivesModell(verbindung);
    const ausListe = verbindung.provider === 'openai-compatible'
        ? voreinstellungDerVerbindung(verbindung.openaiUrl)?.modelle?.find(m => m.kennung === kennung.trim())?.name
        : undefined;
    return ausListe ?? (kennung || 'kein Modell');
}

/**
 * Ueber wen das Modell laeuft, als Anschluss an den Modellnamen (04.12.2026) —
 * z. B. „ueber DeutschlandGPT“. `undefined`, wenn die Einstellung es nicht sicher
 * weiss (eigene Adresse, kein Anbieter): lieber kein Name als einer, der nicht stimmt.
 * Der Anbieter folgt derselben Regel wie die Bestaetigung vor dem Senden.
 */
export function anbieterAnzeige(verbindung: Pick<AppSettings, 'provider' | 'openaiUrl'>): string | undefined {
    if (verbindung.provider === 'ollama') return 'lokal über Ollama';
    if (verbindung.provider === 'mistral') return 'über Mistral AI';
    if (verbindung.provider !== 'openai-compatible') return undefined;
    const eintrag = voreinstellungDerVerbindung(verbindung.openaiUrl);
    return eintrag ? `über ${eintrag.name}` : undefined;
}

/** Modell und Anbieter, wie das Fenster „Intelligenz“ sie nennt, z. B. „Qwen 3.8 über DeutschlandGPT“. */
export function verbindungAnzeige(verbindung: Verbindung): string {
    const anbieter = anbieterAnzeige(verbindung);
    return anbieter ? `${modellAnzeige(verbindung)} ${anbieter}` : modellAnzeige(verbindung);
}

/** Die Standard-Werte fuer das verbundene Modell. */
export function standardWerte(verbindung: Verbindung): KiWerte {
    const gemessen = geprueftesModell(verbindung);
    return { ...GRUNDWERTE, ...(gemessen ? JE_MODELL[gemessen].abweichung : {}) };
}

/** Die Vorlage „Standard" fuer das verbundene Modell. Kennung und Name bleiben gleich — die Betriebsanleitung nennt sie so. */
export function standardVorlage(verbindung: Verbindung): AiProfile & { isSystem: true } {
    return { id: STANDARD_VORLAGE_ID, name: STANDARD_VORLAGE_NAME, ...standardWerte(verbindung), isSystem: true };
}

/** Kennzeichen einer Verbindung — aendert es sich, wurde das Modell gewechselt. */
export function modellSchluessel(verbindung: Verbindung): string {
    return `${verbindung.provider ?? ''}:${aktivesModell(verbindung)}`;
}

/**
 * Was ein Modellwechsel mit „Intelligenz" macht: Die Standard-Vorlage des
 * NEUEN Modells wird aktiv.
 *
 * Ein eigenes Profil wurde meist fuer ein bestimmtes Modell eingestellt — nach
 * dem Wechsel ist es eher falsch als richtig. Es bleibt in der Liste und laesst
 * sich wieder waehlen. `null` heisst: Das Modell ist dasselbe, nichts zu tun.
 * `warStandard` sagt, ob vorher schon Standard aktiv war — dann folgen die
 * Werte still, eine Meldung waere nur Laerm.
 */
export function nachModellwechsel(alt: AppSettings, neu: AppSettings): { settings: AppSettings; warStandard: boolean } | null {
    if (modellSchluessel(alt) === modellSchluessel(neu)) return null;
    const warStandard = !alt.activeAiProfileId || alt.activeAiProfileId === STANDARD_VORLAGE_ID;
    return { settings: { ...neu, ...standardWerte(neu), activeAiProfileId: undefined }, warStandard };
}

export type KiStatus = 'geprueft' | 'eigene-werte' | 'experimentell';

/**
 * Felder, an denen „geprueft" haengt.
 *
 * Gemessen wurde die Korrektur an GETIPPTEM Text (Betriebsanleitung §4.2) —
 * die Werte der Bilderkennung waren nicht Teil der Messung und entscheiden
 * deshalb nicht ueber das Etikett.
 */
const GEMESSENE_FELDER = ['temperature', 'topP', 'maxTokens', 'presencePenalty', 'enableThinking', 'ollamaNumCtx'] as const;

/** Liegt diese Verbindung mit diesen Werten in der gemessenen Konfiguration? */
export function kiStatus(werte: Partial<KiWerte>, verbindung: Verbindung): KiStatus {
    if (!geprueftesModell(verbindung)) return 'experimentell';
    const soll = standardWerte(verbindung);
    return GEMESSENE_FELDER.every(feld => (werte[feld] ?? soll[feld]) === soll[feld]) ? 'geprueft' : 'eigene-werte';
}

/**
 * Was die Seitenleiste neben „Intelligenz“ zeigt. `warnung` faerbt alles ausser „geprueft“.
 * `verbindung` (Modell und Anbieter) fehlt, solange kein Modell gewaehlt ist — wie im Fenster selbst.
 */
export interface KiStatusAnzeige { text: string; warnung: boolean; erklaerung: string; verbindung?: string }

export function kiStatusAnzeige(settings: AppSettings): KiStatusAnzeige {
    const status = kiStatus(settings, settings);
    return {
        text: KI_STATUS_TEXT[status].kurz,
        warnung: status !== 'geprueft',
        erklaerung: KI_STATUS_TEXT[status].lang,
        verbindung: aktivesModell(settings) ? verbindungAnzeige(settings) : undefined
    };
}

export const KI_STATUS_TEXT: Readonly<Record<KiStatus, { kurz: string; lang: string }>> = {
    geprueft: {
        kurz: 'geprüft',
        lang: 'Gemessene Konfiguration: dieses Modell mit den Standard-Werten. Dazu gehören auch die Standard-Skills.'
    },
    'eigene-werte': {
        kurz: 'nicht geprüft',
        // PROMPT-AUSNAHME: Anzeige für Lehrkräfte (Etikett und Tooltip), kein Text an das Modell.
        lang: 'Das Modell ist geprüft, aber nicht mit diesen Werten. Prüfe die Vorschläge besonders sorgfältig.'
    },
    experimentell: { kurz: 'Experimentell', lang: EXPERIMENTELL_BEGRUENDUNG }
};
