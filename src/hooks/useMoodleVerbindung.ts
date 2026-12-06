import { useEffect, useState } from 'react';
import { toErrorMessage } from '@/lib/error-message';
import type { MoodleVerbindungsTest } from '@/lib/moodle/moodle-antwort';
import { ladeMoodleStand, trenneMoodle, verbindeMoodle, type MoodleStand } from '@/lib/moodle/moodle-verbindung';

export type MoodleStatus =
    | { art: 'offen' }
    | { art: 'prueft' }
    | { art: 'verbunden'; test: MoodleVerbindungsTest }
    | { art: 'fehler'; meldung: string };

const LEER: MoodleStand = { adresse: '', adresseZentral: false, eigeneAdresseErlaubt: true, schluesselGespeichert: false };

/**
 * Zustand der Einstellung „Moodle verbinden“. Wo der Zugang liegt (Gerät oder Koreki-Server),
 * entscheidet `moodle-verbindung.ts`; der Hook kennt nur den Ablauf.
 */
export function useMoodleVerbindung() {
    const [stand, setStand] = useState<MoodleStand>(LEER);
    const [adresse, setAdresse] = useState('');
    const [schluessel, setSchluessel] = useState('');
    const [status, setStatus] = useState<MoodleStatus>({ art: 'offen' });

    useEffect(() => {
        let aktiv = true;
        ladeMoodleStand()
            .then((geladen) => {
                if (!aktiv) return;
                setStand(geladen);
                setAdresse(geladen.adresse);
            })
            .catch((err) => {
                if (aktiv) setStatus({ art: 'fehler', meldung: toErrorMessage(err, 'Der Stand der Moodle-Verbindung ließ sich nicht laden.') });
            });
        return () => { aktiv = false; };
    }, []);

    const verbinde = async () => {
        setStatus({ art: 'prueft' });
        try {
            const ergebnis = await verbindeMoodle(stand.adresseZentral ? '' : adresse, schluessel);
            setAdresse(ergebnis.adresse);
            setSchluessel('');
            setStand((alt) => ({ ...alt, adresse: ergebnis.adresse, schluesselGespeichert: true }));
            setStatus({ art: 'verbunden', test: ergebnis.test });
        } catch (err) {
            setStatus({ art: 'fehler', meldung: toErrorMessage(err, 'Die Verbindung hat nicht geklappt.') });
        }
    };

    const trenne = async () => {
        try {
            await trenneMoodle();
            setStand((alt) => ({ ...alt, adresse: alt.adresseZentral ? alt.adresse : '', schluesselGespeichert: false }));
            setAdresse((alt) => (stand.adresseZentral ? alt : ''));
            setSchluessel('');
            setStatus({ art: 'offen' });
        } catch (err) {
            setStatus({ art: 'fehler', meldung: toErrorMessage(err, 'Trennen hat nicht geklappt.') });
        }
    };

    return { stand, adresse, setAdresse, schluessel, setSchluessel, status, verbinde, trenne };
}
