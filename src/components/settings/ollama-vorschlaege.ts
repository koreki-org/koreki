import type { AppSettings } from '@/types';

/**
 * Die vorgeschlagenen Ollama-Modelle — EINE Liste.
 *
 * Sie stand hier viermal: dreimal als reine Kennungsliste (Erkennung des eigenen
 * Modus, Aufloesung lokal abweichender Tags, Rueckfall der eigenen Konfiguration)
 * und einmal als Kartensatz fuer die Anzeige. Wer ein Modell aufnimmt oder
 * austauscht, musste an vier Stellen daran denken — sonst zeigt die Anzeige ein
 * Modell, das die Erkennung nicht als Vorschlag kennt, und die Karte "Eigene
 * Konfiguration" faengt es faelschlich ein.
 *
 * Die Kennungen werden abgeleitet statt daneben gepflegt: Eine zweite,
 * handgepflegte Liste laeuft mit der Zeit auseinander.
 */
// `gb`: Downloadgroesse laut Ollamas Verzeichnis (01.01.2027).
export const OLLAMA_VORSCHLAEGE = [
    // Feste Kennung statt `qwen3.8:latest` — so wurde es am 20.10.2026 gemessen, und
    // ein beweglicher Bezeichner koennte das Modell unbemerkt austauschen.
    // Seit 21.10.2026 die Empfehlung (vorne); 3.6 bleibt geprueft, ohne Empfehlung.
    { id: 'qwen3.8:27b-mtp-q4_K_M', name: 'Qwen 3.8', desc: 'Empfohlen (gründlich, kompakt)', gb: 17.7 },
    // Seit 11.12.2026 geprueft. Feste Kennung: Ollamas `qwen4:latest` zeigte am
    // Messtag schon auf eine andere Fassung als die gemessene (2590105c1e3f).
    // Auf echten Klassenarbeiten deutlich schneller, aber grosszuegiger als 3.8.
    { id: 'qwen4:35b-a3b-q4_K_M', name: 'Qwen 4', desc: 'Schneller, bewertet etwas großzügiger', gb: 37.0 },
    { id: 'qwen3.6:35b', name: 'Qwen 3.6', desc: 'Gründlich', gb: 22.6 },
    { id: 'mistral-small3.2:latest', name: 'Mistral Small 3.2', desc: 'Schnell & Effizient', gb: 15.2 },
    { id: 'gemma4:31b', name: 'Gemma 31B', desc: 'Spezialist für Inhaltsanalyse', gb: 20.4 }
];

export const VORSCHLAG_IDS: string[] = OLLAMA_VORSCHLAEGE.map(v => v.id);

/** Der erste Vorschlag ist die Empfehlung — und zugleich die Voreinstellung,
 *  wenn noch kein Modell gewaehlt wurde. Eine Stelle, damit beide nicht
 *  auseinanderlaufen. */
export const EMPFOHLENES_OLLAMA_MODELL: string = OLLAMA_VORSCHLAEGE[0].id;

/** „Qwen 3.8“ statt der Kennung; ein eigenes Modell behaelt seinen Namen. */
export const anzeigeName = (modell: string): string => OLLAMA_VORSCHLAEGE.find(v => v.id === modell)?.name ?? modell;

/** Downloadgroesse, soweit bekannt. */
export const groesseInBytes = (modell: string): number | undefined => {
    const gb = OLLAMA_VORSCHLAEGE.find(v => v.id === modell)?.gb;
    return gb && gb * 1e9;
};

/**
 * Liegt dieses Modell auf dem Server — und unter welchem Tag?
 *
 * Bewusst strenger als `resolveOllamaModel`: Das nimmt notfalls ein anderes Modell
 * derselben Marke. In den Einstellungen wurde so aus „Qwen 3.8“ stillschweigend
 * „Qwen 4“, wenn nur dieses geladen war, und „fehlt“ erschien nie (01.01.2027).
 */
export function vorhandeneFassung(modell: string, installiert: string[]): string | undefined {
    if (installiert.includes(modell)) return modell;
    // Ohne Tag meint Ollama `:latest`; ein eigenes Modell mit Tag ist genau dieses.
    if (!modell.includes(':')) return installiert.find(m => m === `${modell}:latest`);
    if (!VORSCHLAG_IDS.includes(modell)) return undefined;
    // Genauer benannt (`gemma4:31b-it-…`) oder `:latest`. Eine andere Groesse ist ein
    // anderes Modell: Aus „Gemma 31B“ wurde sonst `gemma4:12b`.
    return installiert.find(m => m.startsWith(`${modell}-`))
        ?? installiert.find(m => m === `${modell.split(':')[0]}:latest`);
}

type Modellfelder = Pick<AppSettings, 'ollamaModel' | 'ollamaLesemodell'>;

/** Vorschlaege, die auf dem Server unter einem anderen Tag liegen: die Felder mit dem vorhandenen Tag. */
export function installierteFassung(gewaehlt: Modellfelder, installiert: string[]): Modellfelder {
    const ersetzt: Modellfelder = {};
    for (const feld of ['ollamaModel', 'ollamaLesemodell'] as const) {
        const modell = gewaehlt[feld];
        if (!modell || !VORSCHLAG_IDS.includes(modell)) continue;
        const vorhanden = vorhandeneFassung(modell, installiert);
        if (vorhanden && vorhanden !== modell) ersetzt[feld] = vorhanden;
    }
    return ersetzt;
}
