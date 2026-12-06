/**
 * Moodle-Adresse prüfen und vereinheitlichen.
 *
 * Der Schlüssel, der mit jeder Anfrage mitgeht, darf Testversuche lesen und (ab Phase 2)
 * Punkte eintragen. Deshalb nur verschlüsselt: `https`. Einzige Ausnahme ist der eigene
 * Rechner (`localhost`, `127.0.0.1`, `[::1]`) — dort verlässt nichts das Gerät, und genau so
 * läuft das Moodle des KI-Kursbauers.
 *
 * Dieselbe Regel steht im Rust-Befehl `moodle_request` (`src-tauri/src/lib.rs`), denn auf dem
 * Desktop darf sich der Befehl nicht darauf verlassen, dass ihn nur dieser Code aufruft.
 */

export type MoodleAdresse =
    | { ok: true; basis: string; origin: string; endpunkt: string }
    | { ok: false; grund: string };

const LOKALE_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Pfade, die Lehrkräfte oft mitkopieren, obwohl sie nicht zur Basisadresse gehören. */
const MITKOPIERTE_PFADE = /\/(login|my|course|mod|admin|user|webservice)(\/.*)?$|\/index\.php$/;

export function pruefeMoodleAdresse(eingabe: string): MoodleAdresse {
    const roh = eingabe.trim();
    if (!roh) return { ok: false, grund: 'Bitte gib die Adresse deines Moodle ein.' };

    let url: URL;
    try {
        url = new URL(/^[a-z]+:\/\//i.test(roh) ? roh : `https://${roh}`);
    } catch {
        return { ok: false, grund: 'Das ist keine gültige Adresse.' };
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return { ok: false, grund: 'Die Adresse muss mit https:// beginnen.' };
    }
    if (url.username || url.password) {
        return { ok: false, grund: 'Die Adresse darf keinen Benutzernamen oder kein Kennwort enthalten.' };
    }
    if (url.protocol === 'http:' && !LOKALE_HOSTS.has(url.hostname)) {
        return { ok: false, grund: 'Moodle muss über https:// erreichbar sein — sonst ginge der Schlüssel unverschlüsselt durchs Netz.' };
    }

    const pfad = url.pathname.replace(MITKOPIERTE_PFADE, '').replace(/\/+$/, '');
    const basis = `${url.origin}${pfad}`;
    return { ok: true, basis, origin: url.origin, endpunkt: `${basis}/webservice/rest/server.php` };
}
