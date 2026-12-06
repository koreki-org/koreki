import { pruefeMoodleAdresse } from '@/lib/moodle/moodle-adresse';

/**
 * Moodle-Adresse (Layer 1). Der Schlüssel geht mit jeder Anfrage mit — deshalb nur https,
 * ausser auf dem eigenen Rechner. Dieselbe Regel prüft der Rust-Befehl `moodle_request`
 * (Tests in `src-tauri/src/moodle.rs`).
 */
describe('pruefeMoodleAdresse', () => {
    it('macht aus der Basisadresse den REST-Endpunkt', () => {
        expect(pruefeMoodleAdresse('https://moodle.schule.example/')).toEqual({
            ok: true,
            basis: 'https://moodle.schule.example',
            origin: 'https://moodle.schule.example',
            endpunkt: 'https://moodle.schule.example/webservice/rest/server.php',
        });
    });

    it('behält einen Unterpfad', () => {
        const a = pruefeMoodleAdresse('https://schule.example/moodle');
        expect(a.ok && a.endpunkt).toBe('https://schule.example/moodle/webservice/rest/server.php');
    });

    it.each([
        'https://schule.example/moodle/login/index.php',
        'https://schule.example/moodle/my/',
        'https://schule.example/moodle/course/view.php',
        'https://schule.example/moodle/index.php',
    ])('schneidet mitkopierte Seitenpfade ab: %s', (eingabe) => {
        const a = pruefeMoodleAdresse(eingabe);
        expect(a.ok && a.basis).toBe('https://schule.example/moodle');
    });

    it('ergänzt https:// bei einer Adresse ohne Schema', () => {
        const a = pruefeMoodleAdresse('moodle.schule.example');
        expect(a.ok && a.basis).toBe('https://moodle.schule.example');
    });

    it.each(['http://127.0.0.1:8642', 'http://localhost', 'http://[::1]:8080'])('erlaubt http auf dem eigenen Rechner: %s', (eingabe) => {
        expect(pruefeMoodleAdresse(eingabe).ok).toBe(true);
    });

    it('lehnt http im Netz ab', () => {
        const a = pruefeMoodleAdresse('http://moodle.schule.example');
        expect(a.ok).toBe(false);
        expect(!a.ok && a.grund).toMatch(/https/);
    });

    it.each(['', '   ', 'https://nutzer:kennwort@schule.example', 'ftp://schule.example', 'https://'])('lehnt ab: "%s"', (eingabe) => {
        expect(pruefeMoodleAdresse(eingabe).ok).toBe(false);
    });
});
