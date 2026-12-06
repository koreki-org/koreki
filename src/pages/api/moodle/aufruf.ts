import type { NextApiResponse } from 'next';
import { withSecurity, requireUserId, type AuthenticatedRequest } from '@/lib/security';
import { isLocalInstance } from '@/lib/env-context';
import { moodleAufrufRequestSchema } from '@/lib/validation';
import { MoodleFehler } from '@/lib/moodle/moodle-antwort';
import { leseServerZugang, moodleFehlerAntwort, sendeAnMoodle, wirksameAdresse } from '@/lib/moodle/moodle-server';

/**
 * Ein Moodle-Aufruf mit dem gespeicherten Zugang der angemeldeten Lehrkraft (nur Community).
 *
 * Der Browser nennt nur Funktion und Parameter; Adresse und Schlüssel kennt allein der Server.
 * Zurück geht Moodles Antwort unverändert als Text — ausgewertet wird sie im Browser genauso
 * wie auf dem Desktop (`werteMoodleAntwortAus`).
 */
export default withSecurity(async (req: AuthenticatedRequest, res: NextApiResponse) => {
    if (!isLocalInstance()) return res.status(403).json({ message: 'Forbidden' });
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
    const sub = requireUserId(req);

    const eingabe = moodleAufrufRequestSchema.safeParse(req.body);
    if (!eingabe.success) return res.status(400).json({ art: 'moodle', message: 'Ungültiger Moodle-Aufruf.' });

    try {
        const zugang = leseServerZugang(sub);
        if (!zugang) throw new MoodleFehler('Moodle ist noch nicht verbunden. Verbinde dich in den Einstellungen.', 'nicht-verbunden');
        const text = await sendeAnMoodle(wirksameAdresse(zugang.adresse), zugang.schluessel, eingabe.data.funktion, eingabe.data.parameter);
        return res.status(200).json({ text });
    } catch (err) {
        const { status, rumpf } = moodleFehlerAntwort(err, 'moodle/aufruf');
        return res.status(status).json(rumpf);
    }
});
