import type { NextApiResponse } from 'next';
import { withSecurity, type AuthenticatedRequest } from '@/lib/security';
import { isLocalInstance } from '@/lib/env-context';
import { logger } from '@/lib/logger';
import { toErrorMessage } from '@/lib/error-message';
import { ollamaVerwaltungSchema } from '@/lib/validation';
import { beschreibeVerbindungsfehler } from '@/lib/ai/verbindungsfehler';
import { LADEN_ABGEBROCHEN, ladeFehlerText, leseLadeZeile, zeilenAus } from '@/lib/ai/ollama-laden';

/** Ein Rechner ohne Ollama antwortet oft gar nicht; so lange wartet niemand auf einen Knopf. */
const FRIST_MS = 6000;

const basis = (url: string): string => url.replace(/\/+$/, '');

/** Antwortet Ollama dort, und welche Modelle sind da? */
async function pruefe(url: string, res: NextApiResponse): Promise<void> {
    const hole = (pfad: string) => fetch(`${basis(url)}${pfad}`, { signal: AbortSignal.timeout(FRIST_MS) });
    try {
        const [liste, version] = await Promise.all([hole('/api/tags'), hole('/api/version').catch(() => null)]);
        if (!liste.ok) return res.status(200).json({ erreichbar: false, grund: 'Unter dieser Adresse antwortet etwas anderes als Ollama.' });
        const daten: { models?: { name?: unknown }[] } = await liste.json();
        const fassung: { version?: unknown } = version?.ok ? await version.json() : {};
        return res.status(200).json({
            erreichbar: true,
            modelle: (daten.models ?? []).map(m => m.name).filter(n => typeof n === 'string'),
            version: typeof fassung.version === 'string' ? fassung.version : ''
        });
    } catch (err) {
        const zuLangsam = err instanceof Error && err.name === 'TimeoutError';
        return res.status(200).json({
            erreichbar: false,
            grund: beschreibeVerbindungsfehler(zuLangsam ? { code: 'ETIMEDOUT' } : err, url)
        });
    }
}

/** Reicht den Fortschritt von Ollama Zeile fuer Zeile weiter. */
async function lade(url: string, model: string, res: NextApiResponse): Promise<void> {
    // Schliesst die Lehrkraft das Fenster oder haelt an, hoert auch Ollama auf. Es macht spaeter dort weiter.
    const abbruch = new AbortController();
    res.on('close', () => abbruch.abort());

    try {
        const antwort = await fetch(`${basis(url)}/api/pull`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, stream: true }),
            signal: abbruch.signal
        });
        if (!antwort.ok || !antwort.body) {
            return res.status(502).json({ message: ladeFehlerText(await antwort.text()) });
        }
        // `no-transform` und `X-Accel-Buffering`: sonst sammeln Komprimierung und nginx die
        // Zeilen, und der Balken steht bis zum Schluss bei null.
        res.writeHead(200, {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no'
        });
        for await (const roh of zeilenAus(antwort.body)) {
            const zeile = leseLadeZeile(roh);
            if (zeile) res.write(`${JSON.stringify(zeile)}\n`);
        }
        res.end();
    } catch (err) {
        if (abbruch.signal.aborted) return void res.end();
        logger.warn('Ollama: Modell laden fehlgeschlagen', { message: toErrorMessage(err) });
        if (!res.headersSent) return res.status(502).json({ message: beschreibeVerbindungsfehler(err, url) });
        res.end(`${JSON.stringify({ error: LADEN_ABGEBROCHEN })}\n`);
    }
}

/**
 * Ollama pruefen und Modelle laden (nur Community, nur Verwaltung).
 *
 * Die Adresse nennt der Browser, denn sie wird hier gerade erst eingetragen. Das darf nur,
 * wer sie auch speichern darf: dieselbe Rolle wie in `global-ai-settings.ts`. Zurueck geht
 * nie die rohe Antwort der Gegenstelle, sondern nur Modellnamen, Version und Fortschritt.
 */
export default withSecurity(async (req: AuthenticatedRequest, res: NextApiResponse) => {
    if (!isLocalInstance()) return res.status(403).json({ message: 'Forbidden' });
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });

    const eingabe = ollamaVerwaltungSchema.safeParse(req.body);
    if (!eingabe.success) return res.status(400).json({ message: 'Prüfe Adresse und Modellname.' });

    return eingabe.data.aktion === 'laden'
        ? lade(eingabe.data.url, eingabe.data.modell, res)
        : pruefe(eingabe.data.url, res);
}, { requireAdmin: 'SYS' });
