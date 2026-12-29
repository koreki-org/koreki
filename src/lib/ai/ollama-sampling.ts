import type { AppSettings } from '../../types';
import type { AIAction } from './prompt-dispatch';
import { FREETEXT_TEMPERATURE_MINIMUM, TEMPERATURE_MINIMUM, TOP_P_DEFAULT, liestOhneUntergrenze, visionTemperaturUntergrenze } from './temperature-guidance';
import { denktBeiAktion, STRUKTUR_AKTIONEN } from './denkschritt';

/**
 * Wie heiss das lokale Modell rechnen darf.
 * 🌡️
 *
 * Die Trennung nach Aufgabenart ist Gesetz, nicht Konvention (siehe Skill
 * `prompt-engineering` §4): Beim Abschreiben einer Seite ist jede Kreativitaet
 * eine Halluzination — dort gilt 0.0. Beim inhaltlichen Bewerten muss das
 * Modell erkennen, dass "hoehere Geschwindigkeit" und "mehr Durchsatz"
 * dasselbe meinen — dort waeren 0.0 zu stur.
 *
 * Dagegen steht die Eigenart lokaler Modelle: unter einer bestimmten Temperatur
 * drehen sie sich im Kreis und wiederholen denselben Satz, bis der Puffer voll
 * ist. Qwen und Gemma/MoE haben deshalb dokumentierte Mindestwerte. Das ist
 * KEINE Aufweichung der Regel oben, sondern ein Stabilitaetsboden darunter.
 *
 * Herausgezogen aus `ollama-logic.ts`. Die Rechnung ist rein — gleiche Eingabe,
 * gleiche Ausgabe, kein Netz — und war dort 135 Zeilen lang ungeprueft.
 */

/**
 * Aktionen, bei denen das Modell Struktur erzeugt statt zu formulieren.
 *
 * Steht seit dem 07.09.2026 in `denkschritt.ts`, weil sie dort UND hier gilt: Die
 * Liste beantwortet die Frage nach dem Denkschritt fuer alle Anbieter-Familien, hier
 * zusaetzlich die nach Temperatur und Antwortlaenge. Zwei Kopien haetten auseinander
 * laufen koennen — genau das war der Fehler, der den Umbau ausgeloest hat.
 */
const SYSTEM_AKTIONEN = STRUKTUR_AKTIONEN;

/**
 * Aktionen, die eine Rechnung abbilden. Hier ist jede Abweichung ein Fehler,
 * kein Stil — deshalb so kalt wie moeglich.
 */
const DETERMINISTISCHE_AKTIONEN: AIAction[] = [
    'calc-trace-extraction',
    'generate-calc-trace',
    'variable-extraction'
];
/**
 * Top P fuer die Aktionen, die ein festes JSON-Schema fuellen.
 *
 * Derselbe Wert, den `calc-trace-extraction` bei Mistral und OpenAI seit jeher fest
 * gesetzt bekommt (`calc-trace-extraction.ts`) und den der Prompt-Aufbau fuer diese
 * Aktion selbst vorgibt. Eng, weil diese Aktionen abschreiben statt zu formulieren.
 */
export const DETERMINISTISCHER_TOP_P = 0.1;

export interface ModellArt {
    isVision: boolean;
    isSystemAction: boolean;
    isReasoningModel: boolean;
    isGemmaOrMoE: boolean;
    isQwen: boolean;
    /**
     * Haelt das Modell die JSON-Vorgabe (`format`) ein, waehrend es denkt?
     *
     * Gemessen am 19.10.2026 an `qwen3.8` (Q4_K_M) auf Ollama 0.40.6: Mit Denken
     * UND Vorgabe schrieb es im Antworttext ein gerades `"` nach einem deutschen „,
     * die Vorgabe schloss das JSON dort zwangsweise ab, und die Bewertung endete
     * mitten in Aufgabe a) — Aufgabe b) fehlte. Dieselbe Anfrage ohne Vorgabe:
     * vollstaendig, gueltig, richtige Punkte.
     *
     * KORRIGIERT AM 21.10.2026. Hier stand, Qwen sage das „fuer seine Modelle
     * selbst". Das war zu stark: Die Warnung steht in der Doku zu Qwens eigenem
     * Cloud-Dienst (Qwen Cloud, „Structured output": im Denkmodus greife die
     * Vorgabe moeglicherweise nicht). Fuer Qwen 3.8 auf Ollama gibt es keine
     * Herstelleraussage. Und die Vorgabe versagt hier nicht — Ollama haelt sie
     * ein. Die Ursache ist die Schreibgewohnheit des Modells, „…" mit geradem
     * Zeichen zu schliessen; ohne Vorgabe repariert Koreki das beim Einlesen
     * (`escapeInnerQuotes`), mit Vorgabe ist die Antwort schon abgeschnitten.
     *
     * Bewusst nur fuer `qwen3.8` abgeschaltet: `qwen3.6:35b` laeuft mit Vorgabe
     * einwandfrei. Ist das JSON trotz Reparatur ungueltig, wird die Aufgabe
     * sichtbar nicht bewertet.
     */
    vertraegtJsonVorgabeBeimDenken: boolean;
}

/**
 * Ordnet Modellnamen und Aktion den Eigenarten zu, an denen die Parameter
 * unten haengen.
 *
 * Die Ausschluesse bei Gemma/MoE sind Absicht: die dichten 31b/32b-Varianten
 * tragen zwar dieselben Namensbestandteile, neigen aber nicht zur
 * Wiederholungsschleife und brauchen den Temperaturboden nicht.
 */
export function bestimmeModellArt(action: AIAction, model: string): ModellArt {
    const m = model.toLowerCase();
    return {
        isVision: action === 'vision',
        isSystemAction: SYSTEM_AKTIONEN.includes(action),
        isReasoningModel: m.includes('r1') || m.includes('qwq') || m.includes('reasoning'),
        isGemmaOrMoE:
            (m.includes('gemma') || m.includes('26b') || m.includes('a4b') || m.includes('moe')) &&
            !m.includes('31b') &&
            !m.includes('32b') &&
            !m.includes('dense'),
        isQwen: m.includes('qwen'),
        vertraegtJsonVorgabeBeimDenken: !m.includes('qwen3.8')
    };
}

/**
 * Darf die JSON-Vorgabe mitgehen? Nur wenn das Modell sie beim Denken einhaelt —
 * oder gar nicht gedacht wird. Gilt fuer beide Ollama-Wege (Server und Desktop).
 */
export function mitJsonVorgabe(art: ModellArt, denkt: boolean): boolean {
    return art.vertraegtJsonVorgabeBeimDenken || !denkt;
}

export interface SamplingEingabe {
    action: AIAction;
    model: string;
    settings: AppSettings;
    /** Voreinstellungen aus dem Prompt selbst, falls die Instruktion welche mitbringt. */
    promptOptions?: { temperature?: number; topP?: number };
    /** Laenge von System- und Nutzertext zusammen, in Zeichen. */
    promptCharCount: number;
    imageCount: number;
    /** Ein erzwungenes Antwortschema zaehlt als strukturierte Ausgabe. */
    hasResponseSchema: boolean;
}

export interface SamplingParameter {
    temperature: number;
    topP: number;
    /** `undefined` heisst: die Entscheidung dem Server ueberlassen. */
    numCtx: number | undefined;
    maxTokens: number;
    /** Was im Feld `think` an Ollama geht. */
    think: boolean;
    /**
     * Beim Abschreiben ist Wiederholung normal; die Bremse draengt das Modell dort
     * zu anderen Woertern. Das Lesen laeuft deshalb bei JEDEM Modell ohne sie
     * (29.12.2026); Schleifen faengt der zweite Leseversuch auf (`fuerZweitenVersuch`).
     */
    repeatPenalty: number;
    art: ModellArt;
}

/** Ein Seitenbild kostet ungefaehr so viel Kontext wie 8000 Textzeichen-Token. */
export const TOKEN_PRO_BILD = 8000;

/**
 * Deutscher Text und Formeln brauchen mehr Token pro Zeichen als englische
 * Prosa. Der Teiler ist bewusst niedrig — wird der Bedarf unterschaetzt,
 * schneidet Ollama den Prompt still ab, und die Bewertung laeuft auf einer
 * halben Schuelerarbeit.
 */
export const ZEICHEN_PRO_TOKEN = 2.8;

/**
 * So viel Platz fuer Denktext plus Antwort braucht ein denkendes Modell
 * mindestens, bevor Koreki das Fenster auf 64k vergroessert. Gemessen am
 * 13.11.2026: 13 Teilaufgaben brauchten rund 17.000 Tokens. Die Grenze stand
 * deshalb auf 20.000 — bis am 22.12.2026 eine Arbeit mit 16 Teilaufgaben knapp
 * darueber lag (20.097 bis 20.414 frei) und 6 von 13 Korrekturen abgeschnitten
 * wurden. Hoeher als 24.000 darf sie kaum: Schon Korrekturen mit einer kleinen
 * Aufgabe haben bis 24.000 Zeichen Prompt und bekaemen sonst alle 64k.
 */
export const MINDEST_AUSGABE_BEIM_DENKEN = 24000;

export function berechneSamplingParameter(e: SamplingEingabe): SamplingParameter {
    const { action, settings, promptOptions, promptCharCount, imageCount, hasResponseSchema } = e;
    const art = bestimmeModellArt(action, e.model);
    const { isVision, isSystemAction, isReasoningModel, isGemmaOrMoE, isQwen } = art;
    const modelLower = e.model.toLowerCase();


    // Wer denkt bei welcher Aktion laut mit? Die Leiter steht seit dem 07.09.2026 in
    // `denkschritt.ts` und gilt fuer ALLE Anbieter-Familien — samt der Begruendungen,
    // die frueher hier standen (Rueckfall `true` seit 25.08.2026, die gemessene
    // Ausnahme der Rechenweg-Extraktion vom 04.09.2026).
    //
    // Ollama nimmt das Ergebnis in seinem eigenen Feld `think` entgegen; der
    // OpenAI-kompatible Weg braucht `chat_template_kwargs.enable_thinking`. Nur das
    // Feld unterscheidet sich, die Entscheidung nicht mehr.
    const think = denktBeiAktion(action, settings.enableThinking);

    // Die Aufbereitung schreibt ohne Denken nur JSON — 8192 Tokens reichen. Denkt die
    // Analyse (seit 24.10.2026, siehe denkschritt.ts), braucht sie Platz fuer den
    // Denktext dazu: gemessen bis ~42.000 Zeichen Denken plus ~9.000 Zeichen Antwort.
    const analyseDenkt = action === 'clean-and-analyze' && think;
    let targetMaxTokens = isVision
        ? (settings.visionMaxTokens ?? 32768)
        : (settings.maxTokens ?? 32768);
    if (isSystemAction && !analyseDenkt) {
        targetMaxTokens = Math.min(targetMaxTokens, 8192);
    }

    // Wer laut denkt, braucht Platz dafuer — sonst verliert eine lange Extraktion das
    // Ende ihrer Antwort, und das faellt als "Extraktion gescheitert" auf statt als
    // Puffergrenze.
    //
    // Bewusst nur um die Extraktion erweitert und NICHT auf `think` umgestellt:
    // `think` faellt fuer die Korrektur ohne geladenes Profil auf `true` zurueck,
    // `shouldIncludeThink` verlangt dagegen ein ausdrueckliches `true`. Die beiden
    // laufen dort seit dem 25.08.2026 auseinander — das ist eine eigene Frage mit
    // eigener Messung, und sie hier mitzuerledigen hiesse, zwei Dinge auf einmal zu
    // aendern und hinterher nicht zu wissen, welches gewirkt hat.
    const shouldIncludeThink = settings.enableThinking === true
        || isReasoningModel
        || action === 'calc-trace-extraction'
        || analyseDenkt;

    // ─── Temperatur und top_p ────────────────────────────────────────────────
    let targetTemp: number;
    let targetTopP: number;

    if (isVision) {
        targetTemp = settings.visionTemperature ?? promptOptions?.temperature ?? 0.0;
        targetTopP = settings.visionTopP ?? promptOptions?.topP ?? 1.0;
    } else if (isSystemAction) {
        const defaultTemp = isGemmaOrMoE ? 0.5 : (isQwen ? 0.3 : 0.2);
        const defaultTopP = 0.9;

        if (action === 'clean-and-map' || action === 'clean-and-analyze'
            || DETERMINISTISCHE_AKTIONEN.includes(action)) {
            // Diese Aktionen ignorieren die Profileinstellung bewusst vollstaendig:
            // sie schreiben ab, was dasteht. Waere hier ein im Profil gesetzter
            // Kulanzwert wirksam, erfaende das Modell beim Abschreiben — und der
            // Fehler faende sich nie wieder, weil danach alles auf dem erfundenen
            // Text aufbaut.
            //
            // ERWEITERT AM 03.09.2026 um die deterministischen Aktionen. Fuer sie
            // stand die Absicht laengst in `DETERMINISTISCHE_AKTIONEN` — nur war sie
            // wirkungslos: `settings.temperature ?? (isDeterministisch ? 0.0 : ...)`
            // liess das PROFIL gewinnen, und bei `topP` wurde die Aktionsart nie
            // abgefragt. Da in Koreki immer ein Profil laeuft, war der kalte Zweig im
            // Betrieb nie aktiv — die Extraktion lief mit den Werten der Korrektur.
            //
            // EINE Regel (Profil ignorieren), ZWEI Wertesaetze — und das ist kein
            // Versehen, sondern am 04.09.2026 gemessen.
            //
            // Zuerst bekamen die deterministischen Aktionen dieselben Werte wie die
            // Aufbereitung (0.3 / 0.9 bei Qwen). Die Rechenketten-Pruefung fiel danach
            // im Demo-Szenario aus: "Schritt 1 der Extraktion hat keine Formel". Der
            // Schueler schreibt dort als erste Zeile `Ich nutze die Formel E = A · η · H`
            // — eine Formelzeile OHNE Zahlen. Bei 0.3 liess das Modell das Feld
            // schlicht weg, und die Aufgabe fiel in die manuelle Nachkontrolle.
            //
            // Die beiden Aufgaben sind nicht dieselbe:
            // * Aufbereitung schreibt eine ganze Seite als FLIESSTEXT ab. Zu kalt ist
            //   dort gefaehrlich — lokale Modelle bleiben an Wiederholungen haengen,
            //   bis der Puffer voll ist. Daher der Stabilitaetsaufschlag.
            // * Die deterministischen Aktionen fuellen ein festes JSON-SCHEMA. Das
            //   Schema beendet die Ausgabe von selbst; Schleifen sind hier nicht die
            //   Gefahr. Zu warm ist es: dann fehlen Felder.
            //
            // Gemeinsam ist beiden nur, dass ein im Profil gesetzter Kulanzwert sie
            // nicht erreichen darf. Die Zahlen daneben folgen der Arbeit, nicht der
            // Symmetrie.
            const istSchemaAktion = DETERMINISTISCHE_AKTIONEN.includes(action);
            targetTemp = istSchemaAktion ? TEMPERATURE_MINIMUM : defaultTemp;
            targetTopP = istSchemaAktion ? DETERMINISTISCHER_TOP_P : defaultTopP;
        } else {
            targetTemp = settings.temperature ?? defaultTemp;
            targetTopP = settings.topP ?? defaultTopP;
        }
    } else {
        // Ein Standardwert fuer alle Modelle (24.08.2026). Vorher lag er je Modell
        // verschieden (Gemma/MoE 0.5, Qwen 0.3) — das waren Stabilitaetsaufschlaege,
        // keine paedagogischen Werte, und sie kosteten Reproduzierbarkeit.
        targetTemp = settings.temperature ?? promptOptions?.temperature ?? TEMPERATURE_MINIMUM;
        targetTopP = settings.topP ?? promptOptions?.topP ?? TOP_P_DEFAULT;
    }

    // ─── Stabilitaetsboden ───────────────────────────────────────────────────
    // Nicht die paedagogische Regel, sondern der Schutz vor Endlosschleifen.
    if (isVision) {
        targetTemp = Math.max(targetTemp, visionTemperaturUntergrenze('ollama', e.model));
    } else {
        // Freitext zuerst: Dort wiederholt Qwen bei <= 0.1 ganze Absaetze, bis der
        // Puffer voll ist. In strukturierter Ausgabe haelt das Schema dagegen — es
        // zwingt die Antwort zum Ende, eine Schleife kann gar nicht entstehen.
        // Betrifft heute genau die Zweitmeinung; sie behaelt deshalb ihre 0.2.
        const hasStructuredFormat = hasResponseSchema || isSystemAction || action !== 'second-opinion';
        const untergrenze = hasStructuredFormat ? TEMPERATURE_MINIMUM : FREETEXT_TEMPERATURE_MINIMUM;

        // Gilt jetzt fuer ALLE Modelle. Der frueher hoehere Boden fuer Gemma/MoE (0.5)
        // ist entfallen: Er war als Schutz vor derselben Wiederholungsschleife gedacht,
        // traf aber auch die strukturierte Korrektur, wo sie nicht auftreten kann.
        if (targetTemp < untergrenze) targetTemp = untergrenze;
    }

    // ─── Kontextfenster ──────────────────────────────────────────────────────
    const estimatedTextTokens = Math.ceil(promptCharCount / ZEICHEN_PRO_TOKEN);
    const imageTokens = imageCount * TOKEN_PRO_BILD;

    let numCtx: number | undefined = settings.ollamaNumCtx;
    if (!numCtx || numCtx === 0) {
        const customLimit = isVision ? (settings.visionMaxTokens ?? 0) : (settings.maxTokens ?? 0);
        // Denkt das Modell laut, braucht es Platz fuer den Denktext ZUSAETZLICH
        // zur Antwort. Ohne den groesseren Puffer laeuft der Kontext ueber und
        // die eigentliche Antwort faellt hinten heraus.
        const needsMoreBuffer = shouldIncludeThink || isReasoningModel;
        const responseBuffer = Math.max(needsMoreBuffer ? 12000 : 4000, customLimit);
        let totalEstimated = estimatedTextTokens + imageTokens + responseBuffer;

        if (action === 'calc-trace-extraction' || action === 'generate-calc-trace') {
            totalEstimated = Math.max(totalEstimated, 16384);
        }
        if (analyseDenkt) {
            totalEstimated = Math.max(totalEstimated, 32768);
        }

        if (totalEstimated <= 8192) numCtx = 8192;
        else if (totalEstimated <= 16384) numCtx = 16384;
        else numCtx = 32768;

        // 64k-STUFE (13.11.2026). Prompt und Ausgabe teilen sich EIN Fenster. Bei
        // einer Pruefung mit 13 Teilaufgaben blieben im 32k-Fenster 15.254 Tokens
        // fuer Denken UND Antwort; das Modell dachte alle Aufgaben durch und wurde
        // beim Aufschreiben abgeschnitten (mitgeschnitten, `done_reason: length`).
        // Gebraucht haette es rund 17.000. Die Stufe greift nur, wenn ein denkendes
        // Modell im 32k-Fenster weniger als MINDEST_AUSGABE_BEIM_DENKEN uebrig
        // haette — kurze Arbeiten bleiben, wo sie waren. Gemessen am KI-Server: 64k
        // statt 32k kostet qwen3.8 +600 MiB, qwen3.6:35b +900 MiB, beide ganz im
        // Grafikspeicher, Ladezeit unveraendert.
        const ausgabeIm32k = 32768 - estimatedTextTokens - imageTokens;
        const braucht = Math.min(targetMaxTokens, MINDEST_AUSGABE_BEIM_DENKEN);
        if (numCtx === 32768 && (think || needsMoreBuffer) && ausgabeIm32k < braucht) {
            numCtx = 65536;
        }
    }

    // Cloud-Varianten kennen `num_ctx` nicht und brechen bei abweichenden
    // Werten ab — dort entscheidet der Server.
    if (modelLower.includes('-cloud')) {
        numCtx = undefined;
    }

    const maxTokens = numCtx
        ? Math.min(targetMaxTokens, Math.max(1000, numCtx - estimatedTextTokens - imageTokens))
        : targetMaxTokens;

    // Lesen und Zuordnen schreiben beide ab. Mit Bremse liess `qwen4` in der Zuordnung
    // Antworten aus, die fast nur aus wiederkehrenden Ziffern bestanden (14.12.2026).
    // Die Zuordnung bleibt auf die gemessenen Fassungen beschraenkt.
    const ohneBremse = isVision || (action === 'clean-and-map' && liestOhneUntergrenze(e.model));
    const repeatPenalty = ohneBremse ? 1.0 : 1.15;
    return { temperature: targetTemp, topP: targetTopP, numCtx, maxTokens, think, repeatPenalty, art };
}
