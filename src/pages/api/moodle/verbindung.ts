import type { NextApiResponse } from 'next';
import { withSecurity, requireUserId, type AuthenticatedRequest } from '@/lib/security';
import { isLocalInstance } from '@/lib/env-context';
import { moodleVerbindungRequestSchema } from '@/lib/validation';
import { pruefeMoodleAdresse } from '@/lib/moodle/moodle-adresse';
import { MoodleFehler, verbindungsTestAus, werteMoodleAntwortAus } from '@/lib/moodle/moodle-antwort';
import { siteInfoSchema } from '@/lib/moodle/moodle-schemas';
import {
    eigeneAdresseErlaubt,
    leseServerZugang,
    loescheServerZugang,
    moodleFehlerAntwort,
    sendeAnMoodle,
    speichereServerZugang,
    wirksameAdresse,
    zentraleMoodleAdresse,
} from '@/lib/moodle/moodle-server';

/**
 * Moodle-Verbindung der angemeldeten Lehrkraft (nur Community).
 *
 * GET    Stand: Adresse, ob zentral festgelegt, ob ein Schlüssel gespeichert ist — nie der Schlüssel.
 * POST   Verbinden: fragt Moodle mit Adresse und Schlüssel; erst wenn Moodle annimmt, wird gespeichert.
 *        Ein fehlender Schlüssel heißt: den gespeicherten nehmen.
 * DELETE Trennen: löscht den gespeicherten Zugang.
 */
export default withSecurity(async (req: AuthenticatedRequest, res: NextApiResponse) => {
    if (!isLocalInstance()) return res.status(403).json({ message: 'Forbidden' });
    const sub = requireUserId(req);
    // Der Stand ändert sich mit jedem Verbinden und Trennen — nie aus einem Zwischenspeicher.
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'GET') {
        const zugang = leseServerZugang(sub);
        const zentral = zentraleMoodleAdresse();
        return res.status(200).json({
            adresse: zentral ?? zugang?.adresse ?? '',
            adresseZentral: !!zentral,
            eigeneAdresseErlaubt: eigeneAdresseErlaubt(),
            schluesselGespeichert: !!zugang,
        });
    }

    if (req.method === 'DELETE') {
        await loescheServerZugang(sub);
        return res.status(200).json({ ok: true });
    }

    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });

    const eingabe = moodleVerbindungRequestSchema.safeParse(req.body);
    if (!eingabe.success) return res.status(400).json({ art: 'adresse', message: 'Ungültige Eingabe.' });

    try {
        const gespeichert = leseServerZugang(sub);
        let eigene = gespeichert?.adresse ?? null;
        if (eingabe.data.adresse) {
            const geprueft = pruefeMoodleAdresse(eingabe.data.adresse);
            if (!geprueft.ok) throw new MoodleFehler(geprueft.grund, 'adresse');
            eigene = geprueft.basis;
        }
        const basis = wirksameAdresse(eigene);
        const schluessel = eingabe.data.schluessel || gespeichert?.schluessel;
        if (!schluessel) throw new MoodleFehler('Bitte gib deinen Moodle-Schlüssel ein.', 'schluessel');

        const info = werteMoodleAntwortAus(await sendeAnMoodle(basis, schluessel, 'core_webservice_get_site_info'), siteInfoSchema);
        await speichereServerZugang(sub, { adresse: zentraleMoodleAdresse() ? null : basis, schluessel });
        return res.status(200).json({ adresse: basis, test: verbindungsTestAus(info) });
    } catch (err) {
        const { status, rumpf } = moodleFehlerAntwort(err, 'moodle/verbindung');
        return res.status(status).json(rumpf);
    }
});
