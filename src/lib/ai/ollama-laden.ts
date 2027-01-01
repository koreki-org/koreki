/**
 * Ein Modell ueber Ollama laden: den Fortschritt lesen und Fehler uebersetzen.
 * ⬇️
 *
 * Ollama meldet den Download zeilenweise als JSON: je Teil des Modells (`digest`) wie
 * viel da ist, am Ende `"status": "success"`. Derselbe Strom kommt auf zwei Wegen an —
 * ueber den Koreki-Server (Community) und ueber Rust (Desktop). Gelesen wird er hier,
 * fuer beide gleich. Ein angehaltener Download geht beim naechsten Mal an derselben
 * Stelle weiter; das macht Ollama selbst.
 */

/** Was Koreki aus einer Zeile von Ollama braucht — mehr reicht der Server nicht weiter. */
export interface LadeZeile {
    status?: string;
    digest?: string;
    total?: number;
    completed?: number;
    error?: string;
}

/** Der Stand fuer die Anzeige, in Bytes. */
export interface LadeStand {
    phase: 'vorbereiten' | 'laden' | 'pruefen';
    geladen: number;
    gesamt: number;
}

const text = (wert: unknown): string | undefined => (typeof wert === 'string' ? wert : undefined);
const zahl = (wert: unknown): number | undefined => (typeof wert === 'number' && wert >= 0 ? wert : undefined);

/** Eine Zeile lesen; was kein JSON-Objekt ist, zaehlt nicht. */
export function leseLadeZeile(roh: string): LadeZeile | null {
    try {
        const wert: unknown = JSON.parse(roh);
        if (!wert || typeof wert !== 'object') return null;
        const z = wert as Record<string, unknown>;
        return { status: text(z.status), digest: text(z.digest), total: zahl(z.total), completed: zahl(z.completed), error: text(z.error) };
    } catch {
        return null;
    }
}

const FEHLER: [RegExp, string][] = [
    // PROMPT-AUSNAHME: Fehlermeldung fuer die Lehrkraft, kein Text an das Modell.
    [/file does not exist|not found|invalid model name/i, 'Dieses Modell gibt es bei Ollama nicht. Prüfe die Schreibweise.'],
    [/no space left|not enough space|disk full/i, 'Auf dem Rechner mit Ollama ist nicht genug Speicherplatz frei.'],
    [/newer version of ollama/i, 'Ollama ist für dieses Modell zu alt. Aktualisiere Ollama und versuche es noch einmal.'],
    // PROMPT-AUSNAHME: Fehlermeldung fuer die Lehrkraft, kein Text an das Modell.
    [/no such host|dial tcp|lookup|i\/o timeout|tls/i, 'Der Rechner mit Ollama kommt nicht ins Internet. Prüfe dort die Verbindung.']
];

export const LADEN_ABGEBROCHEN = 'Der Download ist abgebrochen. Was schon geladen ist, bleibt erhalten.';

/** Ollamas englische Meldung als Satz, der weiterhilft. */
export function ladeFehlerText(roh: string): string {
    return FEHLER.find(([muster]) => muster.test(roh))?.[1] ?? LADEN_ABGEBROCHEN;
}

/**
 * Zaehlt die Teile eines Downloads zusammen.
 *
 * Ollama nennt die Groesse eines Teils erst, wenn es ihn laedt. Ohne `erwartet` spraenge
 * der Balken bei jedem neuen Teil zurueck.
 */
export function zaehleDownload(erwartet = 0): { nimm: (zeile: LadeZeile) => LadeStand; istFertig: () => boolean } {
    const teile = new Map<string, { geladen: number; gesamt: number }>();
    let phase: LadeStand['phase'] = 'vorbereiten';
    let fertig = false;

    return {
        nimm: (zeile) => {
            if (zeile.error) throw new Error(ladeFehlerText(zeile.error));
            if (zeile.digest && zeile.total) {
                teile.set(zeile.digest, { geladen: zeile.completed ?? 0, gesamt: zeile.total });
                phase = 'laden';
            } else if (/verifying|writing|removing/i.test(zeile.status ?? '')) {
                phase = 'pruefen';
            }
            if (zeile.status === 'success') fertig = true;

            const werte = Array.from(teile.values());
            const geladen = werte.reduce((summe, t) => summe + t.geladen, 0);
            return { phase, geladen, gesamt: Math.max(erwartet, werte.reduce((summe, t) => summe + t.gesamt, 0)) };
        },
        istFertig: () => fertig
    };
}

/** Zerlegt einen Strom in ganze Zeilen — ein Datenpaket endet selten an einer Zeilengrenze. */
export async function* zeilenAus(koerper: ReadableStream<Uint8Array>): AsyncGenerator<string> {
    const leser = koerper.getReader();
    const decoder = new TextDecoder();
    let rest = '';
    try {
        for (let paket = await leser.read(); !paket.done; paket = await leser.read()) {
            rest += decoder.decode(paket.value, { stream: true });
            for (let ende = rest.indexOf('\n'); ende >= 0; ende = rest.indexOf('\n')) {
                yield rest.slice(0, ende);
                rest = rest.slice(ende + 1);
            }
        }
        if (rest.trim()) yield rest;
    } finally {
        // Auch beim Anhalten: Ohne das liefe der Download bei Ollama weiter.
        await leser.cancel().catch(() => undefined);
    }
}
