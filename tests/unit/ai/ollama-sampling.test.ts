import { berechneSamplingParameter, bestimmeModellArt, MINDEST_AUSGABE_BEIM_DENKEN } from '../../../src/lib/ai/ollama-sampling';
import type { AppSettings } from '../../../src/types';
import type { AIAction } from '../../../src/lib/ai/prompt-dispatch';
import { FREETEXT_TEMPERATURE_MINIMUM, TEMPERATURE_MINIMUM } from '@/lib/ai/temperature-guidance';
import { DETERMINISTISCHER_TOP_P } from '@/lib/ai/ollama-sampling';

/**
 * Sampling-Disziplin fuer lokale Modelle (Layer 1)
 * 🌡️
 *
 * Der Skill `prompt-engineering` §4 nennt die Trennung nach Aufgabenart
 * ausdruecklich "Gesetz, nicht Konvention". Sie war bis 17.08.2026 mitten in
 * einer 678-Zeilen-Datei ausgeschrieben und hatte keinen einzigen Test.
 *
 * Was dabei auf dem Spiel steht:
 * - Zu HEISS beim Abschreiben einer Seite: Das Modell erfindet Schuelertext,
 *   und weil danach alles auf dem erfundenen Text aufbaut, faellt es nie auf.
 * - Zu KALT beim Bewerten: Das Modell erkennt nicht mehr, dass zwei
 *   Formulierungen dasselbe meinen, und zieht fuer Wortwahl Punkte ab.
 * - Zu KALT bei Qwen/Gemma im Freitext: Das Modell wiederholt denselben Satz,
 *   bis der Puffer voll ist. Die Korrektur bricht ab.
 */

const basis: AppSettings = {} as AppSettings;

const rechne = (
    action: AIAction,
    model: string,
    settings: Partial<AppSettings> = {},
    rest: { promptCharCount?: number; imageCount?: number; hasResponseSchema?: boolean } = {}
) => berechneSamplingParameter({
    action,
    model,
    settings: { ...basis, ...settings } as AppSettings,
    promptCharCount: rest.promptCharCount ?? 1000,
    imageCount: rest.imageCount ?? 0,
    hasResponseSchema: rest.hasResponseSchema ?? false
});

describe('Temperatur nach Aufgabenart', () => {
    /**
     * Die beiden Aufbereitungs-Aktionen ignorieren die Profileinstellung
     * VOLLSTAENDIG. Sie schreiben ab, was auf dem Blatt steht — ein im Profil
     * gesetzter Kulanzwert wuerde hier zum Erfinden verleiten.
     */
    it.each(['clean-and-analyze', 'clean-and-map'] as AIAction[])(
        '%s ignoriert eine im Profil gesetzte Temperatur',
        (action) => {
            const heiss = rechne(action, 'llama3', { temperature: 0.9 });
            const ohne = rechne(action, 'llama3');
            expect(heiss.temperature).toBe(ohne.temperature);
            expect(heiss.temperature).toBe(0.2);
        }
    );

    /**
     * Rechenketten und Variablen bilden eine Rechnung ab. Dort ist jede Abweichung
     * ein Fehler, kein Stil.
     *
     * GEAENDERT AM 03.09.2026 von 0.1 auf den Wert der Aufbereitungs-Aktionen.
     * Vorher stand hier "so kalt wie das Modell erlaubt" — eine eigene Regel neben
     * der von `clean-and-map`, obwohl beide dasselbe tun: abschreiben. Zwei Regeln
     * fuer dieselbe Sache laufen auseinander, und die kaeltere war ohnehin wirkungslos,
     * weil im Betrieb immer ein Profil geladen ist und sich durchsetzte.
     */
    it.each([
        'calc-trace-extraction',
        'generate-calc-trace',
        'variable-extraction'
    ] as AIAction[])('%s rechnet ohne Spielraum', (action) => {
        expect(rechne(action, 'llama3').temperature).toBe(TEMPERATURE_MINIMUM);
    });

    /**
     * Die Gegenprobe zum Test darueber — und die Luecke, durch die der Fehler kam.
     * Bis zum 03.09.2026 pruefte hier nur der Aufruf OHNE Profil. Genau dann griff
     * der kalte Wert; mit geladenem Profil gewann dagegen `settings`, und bei `topP`
     * wurde die Aktionsart nie abgefragt. Da in Koreki immer ein Profil laeuft, war
     * der gepruefte Zweig im Betrieb nie aktiv.
     *
     * Geprueft wird die REGEL, nicht die Zahl: Abschreibende Aktionen bekommen alle
     * dieselbe Behandlung wie `clean-and-map`. Stuende hier ein fester Wert, waere
     * beim naechsten Anheben des Stabilitaetsbodens genau eine Aktion vergessen.
     */
    it.each([
        'calc-trace-extraction',
        'generate-calc-trace',
        'variable-extraction'
    ] as AIAction[])('%s tastet kalt ab, nicht wie die Aufbereitung', (action) => {
        const r = rechne(action, 'qwen3.6:35b', { temperature: 0.7, topP: 0.95 });

        expect(r.temperature).toBe(TEMPERATURE_MINIMUM);
        expect(r.topP).toBe(DETERMINISTISCHER_TOP_P);
    });

    /**
     * GEMESSEN AM 04.09.2026. Zwischenzeitlich bekamen die Schema-Aktionen dieselben
     * Werte wie `clean-and-map` (0.3 / 0.9 bei Qwen) — gleiche Regel, gleiche Zahlen.
     * Daraufhin fiel die Rechenketten-Pruefung im Demo-Szenario aus: "Schritt 1 der
     * Extraktion hat keine Formel". Die erste Zeile dort ist eine Formelzeile OHNE
     * Zahlen; bei 0.3 liess das Modell das Feld weg.
     *
     * Die Aufbereitung braucht ihren Aufschlag gegen Wiederholungsschleifen im
     * Fliesstext. Eine Schema-Aktion hat dieses Problem nicht — ihr Schema beendet die
     * Ausgabe. Sie hat das umgekehrte: Zu warm heisst fehlende Felder.
     */
    it('taste Schema-Aktionen kaelter ab als die Aufbereitung', () => {
        const schema = rechne('calc-trace-extraction', 'qwen3.6:35b');
        const aufbereitung = rechne('clean-and-map', 'qwen3.6:35b');

        expect(schema.temperature).toBeLessThan(aufbereitung.temperature);
        expect(schema.topP).toBeLessThan(aufbereitung.topP);
    });

    it.each([
        'calc-trace-extraction',
        'generate-calc-trace',
        'variable-extraction'
    ] as AIAction[])('%s laesst ein Profil nicht durchschlagen', (action) => {
        const heiss = rechne(action, 'qwen3.6:35b', { temperature: 0.7, topP: 0.95 });
        const ohne = rechne(action, 'qwen3.6:35b');

        expect(heiss.temperature).toBe(ohne.temperature);
        expect(heiss.topP).toBe(ohne.topP);
    });

    /**
     * Abschreiben ohne lautes Denken. Ein Denkschritt vor dem Abschreiben verleitet
     * das Modell dazu, das Ergebnis selbst auszurechnen, statt es abzulesen — und
     * genau das war am 03.09.2026 an einer Mathematik-Aufgabe zu sehen: Der Schueler
     * notierte `x = 9`, die Extraktion trug den richtigen Wert `6` ein.
     */
    it.each([
        'generate-calc-trace',
        'variable-extraction',
        'clean-and-map'
    ] as AIAction[])('%s denkt nicht laut, auch wenn eingeschaltet', (action) => {
        expect(rechne(action, 'qwen3.6:35b', { enableThinking: true }).think).toBe(false);
    });

    /**
     * Die Ausnahme — gemessen, nicht gemeint.
     *
     * Die Rechenweg-Extraktion muss aus einer Umformungs-Annotation erst erschliessen,
     * WELCHE Rechnung gemeint ist ("3x = 18 | :3"). Ohne Denkschritt geschieht das
     * mitten in der Ausgabe: Das Modell schreibt die Formel hin und traegt deren Wert
     * als Ergebnis ein statt den des Schuelers — notiert war "x = 9", eingetragen die 6.
     *
     * Fuenf andere Gegenmassnahmen blieben am 04.09.2026 wirkungslos. Der Denkschritt
     * wirkte über alle sechs Rechenaufgaben, 24 von 24 Extraktionen erfolgreich.
     *
     * Unabhaengig vom Profil: Die Extraktion braucht ihn nicht, weil die Lehrkraft ihn
     * eingeschaltet hat.
     */
    it('laesst die Rechenweg-Extraktion laut denken, unabhaengig vom Profil', () => {
        expect(rechne('calc-trace-extraction', 'qwen3.6:35b', { enableThinking: false }).think).toBe(true);
        expect(rechne('calc-trace-extraction', 'qwen3.6:35b', { enableThinking: true }).think).toBe(true);
    });

    /**
     * Und der Antwortpuffer muss mitwachsen. Er haengt am TATSAECHLICHEN Denkschritt,
     * nicht am Profil — sonst verliert eine lange Extraktion das Ende ihrer Antwort,
     * und das faellt als "Extraktion gescheitert" auf statt als Puffergrenze.
     */
    it('gibt der laut denkenden Extraktion auch den groesseren Puffer', () => {
        // Bei kurzen Prompts verdeckt das Mindestfenster von 16k den Unterschied —
        // deshalb an einer langen Schuelerarbeit gemessen, wo der Puffer wirklich rechnet.
        // 20.000 Zeichen: gross genug, dass der Denkschritt-Zuschlag ueber das
        // Mindestfenster von 16k hebt, klein genug, dass die Obergrenze noch nicht
        // beide deckelt. Darunter und darueber ist der Unterschied unsichtbar.
        const lang = { promptCharCount: 20000 };
        const mitDenken = rechne('calc-trace-extraction', 'qwen3.6:35b', { enableThinking: false }, lang);
        const ohneDenken = rechne('generate-calc-trace', 'qwen3.6:35b', { enableThinking: false }, lang);

        expect(mitDenken.numCtx).toBeGreaterThan(ohneDenken.numCtx ?? 0);
    });

    it('laesst beim Bewerten Spielraum fuer gleichbedeutende Formulierungen', () => {
        expect(rechne('correction', 'llama3').temperature).toBeGreaterThan(0);
    });

    /** Bilderkennung ist Abschreiben. Kreativitaet waere hier Halluzination. */
    it('setzt bei der Bilderkennung keine eigene Kreativitaet an', () => {
        const r = rechne('vision', 'llama3');
        expect(r.art.isVision).toBe(true);
        // 0.0 aus der Regel, angehoben auf den Bild-Stabilitaetsboden.
        expect(r.temperature).toBe(0.4);
    });
});

describe('Stabilitaetsboden lokaler Modelle', () => {
    /**
     * Modelle wiederholen in Ollama bei sehr niedriger Temperatur im FREITEXT ganze
     * Absaetze. Nur dort liegt der hoehere Boden — in strukturierter Ausgabe zwingt
     * das Schema die Antwort zum Ende, eine Schleife kann nicht entstehen.
     *
     * Betrifft heute genau eine Aktion: die Zweitmeinung. Alles andere liefert JSON.
     */
    it('haelt den Freitext hoeher als die strukturierte Ausgabe', () => {
        const freitext = rechne('second-opinion', 'qwen3:8b', { temperature: 0.0 });
        expect(freitext.temperature).toBe(FREETEXT_TEMPERATURE_MINIMUM);

        const strukturiert = rechne('second-opinion', 'qwen3:8b', { temperature: 0.0 }, { hasResponseSchema: true });
        expect(strukturiert.temperature).toBe(TEMPERATURE_MINIMUM);
    });

    /**
     * Bis zum 24.08.2026 lag der Boden fuer Gemma/MoE bei 0.5 und fuer Qwen bei 0.2 —
     * Stabilitaetsaufschlaege gegen dieselbe Wiederholungsschleife. Sie trafen aber
     * auch die strukturierte Korrektur, wo die Schleife gar nicht auftreten kann, und
     * kosteten dort Reproduzierbarkeit. Jetzt gilt eine Grenze fuer alle Modelle.
     */
    it('behandelt alle Modelle gleich, solange die Ausgabe strukturiert ist', () => {
        expect(rechne('correction', 'gemma3:12b', { temperature: 0.0 }).temperature).toBe(TEMPERATURE_MINIMUM);
        expect(rechne('correction', 'qwen3-a4b', { temperature: 0.0 }).temperature).toBe(TEMPERATURE_MINIMUM);
        expect(rechne('correction', 'qwen3:8b', { temperature: 0.0 }).temperature).toBe(TEMPERATURE_MINIMUM);
    });

    it('laesst hoehere Werte unangetastet', () => {
        expect(rechne('correction', 'gemma3:12b', { temperature: 0.7 }).temperature).toBe(0.7);
    });

    /**
     * Die dichten 31b/32b-Varianten tragen dieselben Namensbestandteile,
     * neigen aber nicht zur Wiederholungsschleife. Ihnen den Boden aufzuzwingen
     * hiesse, unnoetig Praezision zu verschenken.
     */
    it('nimmt die dichten 31b/32b-Varianten aus', () => {
        expect(bestimmeModellArt('correction', 'gemma3-32b-dense').isGemmaOrMoE).toBe(false);
        expect(rechne('correction', 'gemma3-32b-dense', { temperature: 0.1 }).temperature).toBe(0.1);
    });

    it('hebt eine glatte Null bei uebrigen Modellen auf 0.1', () => {
        expect(rechne('correction', 'llama3', { temperature: 0 }).temperature).toBe(0.1);
    });
});

describe('Denken', () => {
    /**
     * Struktur-Aktionen und Bilderkennung denken nicht laut: der Denktext
     * landete sonst in dem JSON, das sie erzeugen sollen.
     */
    it.each(['vision', 'clean-and-map', 'generate-graph'] as AIAction[])(
        '%s denkt nicht laut, auch wenn eingeschaltet',
        (action) => {
            expect(rechne(action, 'llama3', { enableThinking: true }).think).toBe(false);
        }
    );

    it('laesst die Korrektur laut denken, wenn eingeschaltet', () => {
        expect(rechne('correction', 'llama3', { enableThinking: true }).think).toBe(true);
        expect(rechne('correction', 'llama3', { enableThinking: false }).think).toBe(false);
    });

    it('erkennt Denk-Modelle am Namen', () => {
        expect(bestimmeModellArt('correction', 'deepseek-r1:8b').isReasoningModel).toBe(true);
        expect(bestimmeModellArt('correction', 'qwq:32b').isReasoningModel).toBe(true);
        expect(bestimmeModellArt('correction', 'llama3').isReasoningModel).toBe(false);
    });
});

describe('Kontextfenster', () => {
    /**
     * Wird der Bedarf unterschaetzt, schneidet Ollama den Prompt still ab — die
     * Bewertung laeuft dann auf einer halben Schuelerarbeit, ohne Fehlermeldung.
     */
    it('waechst mit der Prompt-Laenge', () => {
        const klein = rechne('correction', 'llama3', {}, { promptCharCount: 500 });
        const gross = rechne('correction', 'llama3', {}, { promptCharCount: 60000 });
        expect(gross.numCtx!).toBeGreaterThan(klein.numCtx!);
    });

    it('rechnet Seitenbilder mit ein', () => {
        const ohne = rechne('vision', 'llama3', {}, { imageCount: 0 });
        const mit = rechne('vision', 'llama3', {}, { imageCount: 3 });
        expect(mit.numCtx!).toBeGreaterThan(ohne.numCtx!);
    });

    /**
     * Denkt das Modell laut, braucht es Platz fuer den Denktext ZUSAETZLICH zur
     * Antwort. Ohne den groesseren Puffer faellt die eigentliche Antwort hinten
     * heraus.
     */
    it('legt fuer lautes Denken einen groesseren Puffer an', () => {
        const still = rechne('correction', 'llama3', { enableThinking: false }, { promptCharCount: 8000 });
        const laut = rechne('correction', 'llama3', { enableThinking: true }, { promptCharCount: 8000 });
        expect(laut.numCtx!).toBeGreaterThan(still.numCtx!);
    });

    it('sichert Rechenketten ein Mindestfenster von 16k zu', () => {
        expect(rechne('generate-calc-trace', 'llama3', {}, { promptCharCount: 10 }).numCtx)
            .toBeGreaterThanOrEqual(16384);
    });

    it('nimmt eine ausdrueckliche Einstellung unveraendert an', () => {
        expect(rechne('correction', 'llama3', { ollamaNumCtx: 4096 }).numCtx).toBe(4096);
    });

    /**
     * Cloud-Varianten kennen `num_ctx` nicht und brechen bei abweichenden
     * Werten ab. Dort entscheidet der Server.
     */
    it('ueberlaesst Cloud-Varianten die Entscheidung', () => {
        expect(rechne('correction', 'qwen3:480b-cloud', { ollamaNumCtx: 8192 }).numCtx).toBeUndefined();
    });

    /** Antwortlaenge und Prompt teilen sich EIN Fenster. */
    it('laesst der Antwort immer Platz im Fenster', () => {
        const r = rechne('correction', 'llama3', { ollamaNumCtx: 8192 }, { promptCharCount: 100000 });
        expect(r.maxTokens).toBeGreaterThanOrEqual(1000);
        expect(r.numCtx).toBe(8192);
    });

    /**
     * 64k-STUFE (13.11.2026). Eine Pruefung mit 13 Teilaufgaben: rund 49.000 Zeichen
     * Prompt liessen im 32k-Fenster nur 15.254 Tokens fuer Denken und Antwort, die
     * Antwort wurde abgeschnitten. Ein denkendes Modell bekommt dann 64k.
     */
    describe('64k-Stufe fuer denkende Modelle', () => {
        const pruefung = { promptCharCount: 49000 };

        it('vergroessert das Fenster, wenn der Platz zum Denken nicht reicht', () => {
            const r = rechne('correction', 'qwen3.8:27b-mtp-q4_K_M', { enableThinking: true }, pruefung);
            expect(r.numCtx).toBe(65536);
            expect(r.maxTokens).toBeGreaterThanOrEqual(MINDEST_AUSGABE_BEIM_DENKEN);
        });

        // 22.12.2026: 16 Teilaufgaben, rund 35.000 Zeichen Prompt. Im 32k-Fenster blieben
        // gut 20.000 Tokens — knapp ueber der damaligen Grenze, und 6 von 13 Antworten brachen ab.
        it('vergroessert auch, wenn gut 20.000 Tokens frei blieben', () => {
            for (const promptCharCount of [34590, 35470]) {
                expect(rechne('correction', 'qwen3.8:27b-mtp-q4_K_M', { enableThinking: true }, { promptCharCount }).numCtx)
                    .toBe(65536);
            }
        });

        // 24.000 Zeichen: so lang ist der Korrektur-Prompt schon bei einer kleinen Aufgabe
        // (tests/fixtures/prompt-abbild).
        it('laesst kurze Arbeiten bei 32k', () => {
            expect(rechne('correction', 'qwen3.8:27b-mtp-q4_K_M', { enableThinking: true }, { promptCharCount: 24000 }).numCtx)
                .toBe(32768);
        });

        it('vergroessert nicht, wenn das Modell nicht denkt', () => {
            expect(rechne('correction', 'llama3', { enableThinking: false }, pruefung).numCtx).toBe(32768);
        });

        it('nimmt eine ausdrueckliche Kontextgroesse weiter unveraendert an', () => {
            expect(rechne('correction', 'qwen3.8:27b-mtp-q4_K_M', { enableThinking: true, ollamaNumCtx: 32768 }, pruefung).numCtx)
                .toBe(32768);
        });
    });

    it('deckelt Struktur-Aktionen bei 8192 Antwort-Token', () => {
        expect(rechne('clean-and-map', 'llama3', { maxTokens: 32768 }).maxTokens)
            .toBeLessThanOrEqual(8192);
    });
});
