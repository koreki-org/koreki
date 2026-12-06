import React from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { hasTauriRuntime } from '@/lib/env-context';
import { useMoodleVerbindung, type MoodleStatus } from '@/hooks/useMoodleVerbindung';

/**
 * Einstellung „Moodle verbinden“ — nur Desktop und Community (im SaaS nicht eingebunden).
 *
 * Jede Lehrkraft verbindet ihr eigenes Moodle-Konto; deshalb steht der Abschnitt auch für
 * Nicht-Admins in einer Mehrbenutzer-Instanz.
 */
export const MoodleSection: React.FC = () => {
    const { stand, adresse, setAdresse, schluessel, setSchluessel, status, verbinde, trenne } = useMoodleVerbindung();
    const prueft = status.art === 'prueft';
    const adresseFehlt = !stand.adresseZentral && !stand.eigeneAdresseErlaubt;

    return (
        <section className="mb-6 pb-4 border-b border-border" aria-labelledby="moodle-titel">
            <h3 id="moodle-titel" className="text-xs font-medium text-muted-foreground mb-2">Moodle verbinden</h3>
            <p className="text-sm/relaxed text-muted-foreground mb-4">
                Hol abgegebene Tests direkt aus deinem Moodle. Dafür braucht dein Moodle das Plugin „Koreki“ und
                du die Rolle „Koreki“. Den Schlüssel erzeugst du in Moodle unter Profil › Einstellungen ›
                Sicherheitsschlüssel (Dienst „Koreki“).
            </p>

            <div className="space-y-3">
                <div>
                    <label htmlFor="moodle-adresse" className="block text-xs font-medium text-muted-foreground ml-1 mb-1.5">Adresse</label>
                    <Input
                        id="moodle-adresse"
                        placeholder="https://moodle.deine-schule.de"
                        value={adresse}
                        onChange={(e) => setAdresse(e.target.value)}
                        disabled={stand.adresseZentral || adresseFehlt}
                        autoComplete="url"
                    />
                    {stand.adresseZentral && (
                        <p className="mt-1.5 ml-1 text-xs text-muted-foreground">Von der Schul-IT festgelegt.</p>
                    )}
                    {adresseFehlt && (
                        <p className="mt-1.5 ml-1 text-xs text-warning">
                            Die Moodle-Adresse legt die Schul-IT auf dem Koreki-Server fest. Sie ist noch nicht eingetragen.
                        </p>
                    )}
                </div>
                <div>
                    <label htmlFor="moodle-schluessel" className="block text-xs font-medium text-muted-foreground ml-1 mb-1.5">Schlüssel</label>
                    <Input
                        id="moodle-schluessel"
                        type="password"
                        placeholder={stand.schluesselGespeichert ? 'gespeichert — leer lassen, um ihn zu behalten' : ''}
                        value={schluessel}
                        onChange={(e) => setSchluessel(e.target.value)}
                        autoComplete="off"
                    />
                    <p className="mt-1.5 ml-1 text-xs text-muted-foreground">
                        {hasTauriRuntime()
                            ? 'Der Schlüssel liegt im Tresor deines Rechners.'
                            : 'Der Schlüssel liegt verschlüsselt auf dem Koreki-Server, nur für deine Anmeldung.'}
                    </p>
                </div>
            </div>

            <StatusZeile status={status} />

            <div className="mt-3 flex gap-2">
                <Button variant="outline" size="sm" onClick={() => void verbinde()} disabled={prueft || adresseFehlt}>
                    {prueft && <Loader2 size={16} className="animate-spin" />}
                    Verbinden
                </Button>
                {stand.schluesselGespeichert && (
                    <Button variant="ghost" size="sm" onClick={() => void trenne()} disabled={prueft}>
                        Trennen
                    </Button>
                )}
            </div>
        </section>
    );
};

const StatusZeile: React.FC<{ status: MoodleStatus }> = ({ status }) => {
    if (status.art === 'fehler') {
        return <p role="alert" className="mt-3 text-sm/relaxed text-destructive">{status.meldung}</p>;
    }
    if (status.art !== 'verbunden') return null;
    const { seite, nutzer, fehlendeFunktionen } = status.test;
    return (
        <div role="status" className="mt-3 text-sm/relaxed">
            <p className="text-success">Verbunden mit {seite} als {nutzer}.</p>
            {fehlendeFunktionen.length > 0 && (
                <p className="text-warning">
                    Das Plugin „Koreki“ fehlt in diesem Moodle oder ist zu alt (ab Version 0.2). Es fehlt:{' '}
                    {fehlendeFunktionen.join(', ')}.
                </p>
            )}
        </div>
    );
};
