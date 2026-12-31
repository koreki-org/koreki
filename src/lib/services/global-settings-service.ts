import { logger } from '@/lib/logger';
import fs from 'fs';
import path from 'path';
import { readJsonObject, withFileMutex, writeJsonAtomic } from './json-vault';
import { resolveOpenAiConnection } from '@/lib/ai/provider-connection';

/** Systemweite KI-Routing-Parameter. Enthält bewusst KEINE Secrets (API-Keys). */
export interface GlobalAiSettings {
    provider?: string;
    ollamaUrl?: string;
    ollamaModel?: string;
    ollamaLesemodell?: string;
    customOllamaModel?: string;
    ollamaNumCtx?: number;
    openaiUrl?: string;
    openaiModel?: string;
    openaiLesemodell?: string;
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    presencePenalty?: number;
    enableThinking?: boolean;
}

/**
 * Global Settings Service (Community Edition)
 * 🏮🛡️🏛️
 * Handles persistence of global AI routing settings in the local filesystem
 * when no database is available (Community Edition).
 */

const getGlobalSettingsPath = () => {
    let baseDir: string;
    
    // 1. Node-Server unter Windows (lokale Entwicklung, `tauri dev`).
    //    Die ausgelieferte Desktop-App erreicht diesen Service nicht — sie wird
    //    als statischer Export ohne API-Routen gebaut.
    if (process.env.APPDATA) {
        baseDir = path.join(process.env.APPDATA, 'koreki');
    } else {
        // 2. Community Mode (Docker/Linux) — der produktive Pfad dieses Services.
        baseDir = path.join(process.cwd(), 'data', 'prompts');
    }

    try {
        if (!fs.existsSync(baseDir)) fs.mkdirSync(baseDir, { recursive: true });
    } catch (e) {
        logger.error('[GlobalSettingsService] Critical: Could not create directory:', e);
    }

    const filename = 'global_ai_settings.json';
    const targetPath = path.join(baseDir, filename);

    // Defense in Depth
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(targetPath);

    if (!resolvedTarget.startsWith(resolvedBase)) {
        throw new Error('SECURITY ALERT: Path Traversal attempt detected and blocked.');
    }

    return targetPath;
};

/** Ollama aus der Umgebung — dieselben Variablen wie `serverOllamaEnv` in provider-connection.ts. */
const ollamaAusUmgebung = () => ({
    url: process.env.OLLAMA_BASE_URL || process.env.OLLAMA_URL || undefined,
    model: process.env.OLLAMA_MODEL || undefined
});

/**
 * Leere Felder zeigen, was beim Senden fuer sie eingesetzt wird.
 *
 * ANLASS (03.12.2026). Im Einstellungsfenster und bei „Intelligenz“ stand
 * „kein Modell“, obwohl korrigiert wurde: In der gespeicherten Datei standen
 * Modell und Adresse als leere Zeichenkette. Der Browser uebernimmt das Leere,
 * und erst beim Senden setzt der Server `.env` oder den eingebauten
 * Vorgabewert ein (`resolveOpenAiConnection`). Angezeigt und gesendet wurde
 * also Verschiedenes — und niemand sah, welches Modell wirklich korrigiert.
 *
 * Gefuellt wird NUR ein Feld, das leer in der Datei STEHT (`""`). Fehlt es
 * ganz, nimmt der Browser seinen eigenen gespeicherten Wert — den darf ein
 * Vorgabewert des Servers nicht ueberschreiben. Am Senden aendert sich nichts:
 * Dort wird dasselbe eingesetzt, nur eben unsichtbar.
 *
 * Wer danach im Einstellungsfenster speichert, schreibt den angezeigten Wert
 * fest. Das ist gewollt: Was man sieht, ist dann auch, was gilt.
 */
function mitWirksamenWerten(gespeichert: GlobalAiSettings): GlobalAiSettings {
    const leer = (wert: string | undefined) => wert !== undefined && wert.trim() === '';
    const openai = resolveOpenAiConnection(gespeichert);
    const ollama = ollamaAusUmgebung();
    const ergebnis = { ...gespeichert };
    if (leer(gespeichert.openaiUrl)) ergebnis.openaiUrl = openai.baseUrl;
    if (leer(gespeichert.openaiModel)) ergebnis.openaiModel = openai.model;
    if (leer(gespeichert.ollamaUrl) && ollama.url) ergebnis.ollamaUrl = ollama.url;
    if (leer(gespeichert.ollamaModel) && ollama.model) ergebnis.ollamaModel = ollama.model;
    return ergebnis;
}

export const GlobalSettingsService = {
    /**
     * Was der Administrator im Einstellungs-Modal gespeichert hat — und solange
     * dort nichts steht, die Vorgaben aus der Umgebung.
     *
     * SYNCHRON, weil der Rumpf es immer war (`readFileSync`). Gebraucht wird das
     * von `sanitizeClientAiSettings`, das in zehn API-Routen synchron aufgerufen
     * wird; eine nur-async Fassung haette dort zehn Signaturaenderungen erzwungen,
     * ohne dass irgendwo tatsaechlich gewartet wird.
     */
    getSettingsSync(): GlobalAiSettings {
        try {
            const stored = readJsonObject<GlobalAiSettings>(getGlobalSettingsPath());
            if (stored) return mitWirksamenWerten(stored);
        } catch (err) {
            logger.error('[GlobalSettingsService] Error reading settings:', err);
        }

        // Environment Fallbacks if no admin settings file exists yet
        const envDefaults: GlobalAiSettings = {
            provider: process.env.DEFAULT_AI_PROVIDER || process.env.DEFAULT_PROVIDER || 'mistral',
            ollamaUrl: ollamaAusUmgebung().url,
            ollamaModel: ollamaAusUmgebung().model,
            openaiUrl: process.env.OPENAI_API_BASE || process.env.OPENAI_API_URL || undefined,
            openaiModel: process.env.OPENAI_API_MODEL || process.env.OPENAI_MODEL || undefined,
        };

        (Object.keys(envDefaults) as (keyof GlobalAiSettings)[]).forEach(key => {
            if (envDefaults[key] === undefined) delete envDefaults[key];
        });

        return envDefaults;
    },

    async getSettings(): Promise<GlobalAiSettings> {
        return GlobalSettingsService.getSettingsSync();
    },

    async updateSettings(data: GlobalAiSettings) {
        const storagePath = getGlobalSettingsPath();

        // Lesen, Zusammenführen und Schreiben müssen zusammen im kritischen
        // Abschnitt liegen — sonst überholt ein zweiter Admin den ersten.
        return withFileMutex(storagePath, () => {
            const existing = readJsonObject<GlobalAiSettings>(storagePath, 'update') ?? {};
            const settings: GlobalAiSettings = { ...existing, ...data };

            try {
                writeJsonAtomic(storagePath, settings);
                return settings;
            } catch (err) {
                logger.error('[GlobalSettingsService] Error writing settings:', err);
                throw err;
            }
        });
    }
};
