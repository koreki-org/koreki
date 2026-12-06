/**
 * Wächter: Der Moodle-Schlüssel bleibt, wo er hingehört (eingeführt 06.12.2026).
 *
 * Der Schlüssel, den eine Lehrkraft in Moodle erzeugt, handelt als diese Person: Er liest die
 * Testversuche ihrer Kurse und trägt Punkte ein. Er gehört
 * - auf dem Desktop in den Tresor des Betriebssystems (`moodle-desktop-ablage.ts`),
 * - in Community verschlüsselt auf den Koreki-Server, je Anmeldung (`moodle-server.ts`),
 * und nie in den Browser-Speicher oder ein Cookie. Moodle wird nur über das Modul
 * `src/lib/moodle/` angesprochen, damit die Regeln dafür (https, Zertifikate, keine Weiterleitung,
 * nur die Funktionen des Dienstes „Koreki“) an einer Stelle gelten. Der Desktop hat dafür einen
 * eigenen Rust-Befehl, weil der allgemeine Anbieter-Proxy ungültige Zertifikate annimmt.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, sep } from 'path';

const ROOT = join(__dirname, '..', '..');
const SRC = join(ROOT, 'src');
const MOODLE_MODUL = join('src', 'lib', 'moodle') + sep;
const MOODLE_ROUTEN = join('src', 'pages', 'api', 'moodle') + sep;

function dateien(ordner: string): string[] {
    return readdirSync(ordner).flatMap((name) => {
        const pfad = join(ordner, name);
        if (statSync(pfad).isDirectory()) return dateien(pfad);
        return /\.(ts|tsx)$/.test(name) ? [pfad] : [];
    });
}

const quellen = dateien(SRC).map((pfad) => ({ datei: relative(ROOT, pfad), inhalt: readFileSync(pfad, 'utf-8') }));
const lies = (datei: string) => readFileSync(join(ROOT, datei), 'utf-8');
const ohneKommentare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('Moodle-Zugang', () => {
    it('nur das Moodle-Modul spricht den Moodle-Endpunkt, den Rust-Befehl oder die Moodle-Routen an', () => {
        const ausserhalb = quellen
            .filter(({ datei }) => !datei.startsWith(MOODLE_MODUL))
            .filter(({ inhalt }) => /webservice\/rest\/server\.php|['"]moodle_request['"]|\/api\/moodle\//.test(ohneKommentare(inhalt)))
            .map(({ datei }) => datei);
        expect(ausserhalb).toEqual([]);
    });

    it('der Tresor-Name des Desktop-Schlüssels steht nur in der Desktop-Ablage', () => {
        const fundstellen = quellen.filter(({ inhalt }) => inhalt.includes('koreki-moodle-token')).map(({ datei }) => datei);
        expect(fundstellen).toEqual([join('src', 'lib', 'moodle', 'moodle-desktop-ablage.ts')]);
    });

    it('das Moodle-Modul legt nichts in Cookies und in den Browser-Speicher nur die Adresse', () => {
        for (const { datei, inhalt } of quellen.filter(({ datei }) => datei.startsWith(MOODLE_MODUL))) {
            const code = ohneKommentare(inhalt);
            expect({ datei, cookie: /document\.cookie/.test(code) }).toEqual({ datei, cookie: false });
            for (const zeile of code.split('\n').filter((z) => /(local|session)Storage\.setItem\(/.test(z))) {
                expect({ datei, zeile }).toEqual({ datei, zeile: expect.stringContaining('MOODLE_ADRESSE_SPEICHER') });
            }
        }
    });

    it('die Moodle-Routen geben nie einen Schlüssel zurück', () => {
        for (const { datei, inhalt } of quellen.filter(({ datei }) => datei.startsWith(MOODLE_ROUTEN))) {
            const antworten = ohneKommentare(inhalt).match(/\.json\(([\s\S]*?)\);/g) ?? [];
            for (const antwort of antworten) expect({ datei, antwort }).not.toEqual({ datei, antwort: expect.stringMatching(/schluessel\b(?!Gespeichert)/) });
        }
    });

    it('die Moodle-Routen gibt es nur in lokalen Instanzen', () => {
        for (const { datei, inhalt } of quellen.filter(({ datei }) => datei.startsWith(MOODLE_ROUTEN))) {
            expect({ datei, sperre: /if \(!isLocalInstance\(\)\) return res\.status\(403\)/.test(inhalt) }).toEqual({ datei, sperre: true });
        }
    });

    it('der Server legt den Schlüssel verschlüsselt ab und folgt keiner Weiterleitung', () => {
        const server = ohneKommentare(lies('src/lib/moodle/moodle-server.ts'));
        expect(server).toContain("createCipheriv('aes-256-gcm'");
        expect(server).toContain("redirect: 'manual'");
    });

    it('der Rust-Befehl prüft Zertifikate und folgt keiner Weiterleitung', () => {
        const rust = lies('src-tauri/src/moodle.rs').replace(/^\s*\/\/.*$/gm, '');
        expect(rust).not.toContain('danger_accept_invalid_certs');
        expect(rust).toContain('redirect::Policy::none()');
        expect(lies('src-tauri/src/lib.rs')).toMatch(/moodle::moodle_request/);
    });

    it('die Einstellung erscheint nur in lokalen Instanzen', () => {
        const modal = lies('src/components/SettingsModal.tsx');
        const zeile = modal.split('\n').find((z) => z.includes('<MoodleSection'));
        expect(zeile).toMatch(/isDesktop &&/);
        expect(modal).toMatch(/const isDesktop = isLocalInstance\(\);/);
    });
});
