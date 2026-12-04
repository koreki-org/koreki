import {
    ANBIETER_VOREINSTELLUNGEN,
    STANDARD_VOREINSTELLUNG,
    VOREINSTELLUNG_HOSTS,
    gewaehlteVoreinstellung,
    modellFuer,
    modelleVon,
    rechenzentrumFuer,
    voreinstellungZurAdresse,
} from '@/lib/ai/anbieter-voreinstellungen';

const dgpt = ANBIETER_VOREINSTELLUNGEN.find(a => a.id === 'deutschlandgpt')!;
const mittwald = ANBIETER_VOREINSTELLUNGEN.find(a => a.id === 'mittwald')!;

/**
 * Die fertigen Einträge des OpenAI-kompatiblen Wegs (23.11.2026).
 *
 * Wichtigste Zusicherung: Eine neue Vorgabe stellt keine laufende Einrichtung um.
 * Wer heute Mittwald nutzt — auch mit leerer Adresse, dann nimmt der Server
 * Mittwald —, sieht weiter Mittwald.
 */
describe('Anbieter-Voreinstellungen', () => {
    it('jeder Eintrag ist vollständig und hat eine gültige HTTPS-Adresse', () => {
        for (const a of ANBIETER_VOREINSTELLUNGEN) {
            expect(a.name && a.modell && a.empfaenger && a.zugang && a.hinweis).toBeTruthy();
            expect(new URL(a.adresse).protocol).toBe('https:');
            expect(new URL(a.zugang).protocol).toBe('https:');
            if (a.aufladen) expect(new URL(a.aufladen).protocol).toBe('https:');
        }
    });

    it('die Netzwerksperre kennt jeden Eintrag', () => {
        for (const a of ANBIETER_VOREINSTELLUNGEN) {
            expect(VOREINSTELLUNG_HOSTS).toContain(new URL(a.adresse).hostname);
        }
    });

    it('im OpenAI-kompatiblen Weg ist DeutschlandGPT vor Mittwald vorausgewählt (04.12.2026)', () => {
        expect(STANDARD_VOREINSTELLUNG).toBe('deutschlandgpt');
        expect(gewaehlteVoreinstellung(undefined, undefined)).toBe('deutschlandgpt');
        expect(gewaehlteVoreinstellung('', '')).toBe('deutschlandgpt');
    });

    it('eine bestehende Einrichtung mit leerer Adresse bleibt Mittwald', () => {
        expect(gewaehlteVoreinstellung('', 'sk-vorhanden')).toBe('mittwald');
    });

    it('erkennt die Einträge an der Adresse und alles andere als eigene Adresse', () => {
        expect(gewaehlteVoreinstellung('https://api.deutschlandgpt.de/v2', 'x')).toBe('deutschlandgpt');
        expect(gewaehlteVoreinstellung('https://llm.aihosting.mittwald.de/v1', 'x')).toBe('mittwald');
        expect(gewaehlteVoreinstellung('http://192.168.1.20:8000/v1', 'x')).toBe('eigene');
        expect(voreinstellungZurAdresse('https://api.deutschlandgpt.de.example.org/v2')).toBeUndefined();
        expect(voreinstellungZurAdresse('keine adresse')).toBeUndefined();
    });

    describe('Modelle je Eintrag (25.11.2026)', () => {
        it('das erste Modell einer Liste ist die Vorgabe des Eintrags', () => {
            for (const a of ANBIETER_VOREINSTELLUNGEN) {
                expect(modelleVon(a)[0].kennung).toBe(a.modell);
            }
        });

        it('jedes Modell einer Liste sagt, wo es läuft', () => {
            for (const a of ANBIETER_VOREINSTELLUNGEN) {
                for (const m of a.modelle ?? []) expect(m.rechenzentrum).toMatch(/\S+\.$/);
            }
        });

        it('DeutschlandGPT bietet Qwen 3.8 als Vorgabe und GPT-6.2 Sol', () => {
            expect(dgpt.modelle?.map(m => m.kennung)).toEqual(['qwen3.8-27b', 'gpt-6.2-sol']);
        });

        it('ein gewähltes Modell bleibt beim erneuten Speichern erhalten', () => {
            expect(modellFuer(dgpt, 'gpt-6.2-sol')).toBe('gpt-6.2-sol');
            expect(modellFuer(dgpt, undefined)).toBe('qwen3.8-27b');
            expect(modellFuer(dgpt, 'Qwen3.8-27B-NVFP4')).toBe('qwen3.8-27b');
        });

        it('nennt das Rechenzentrum je Modell und keines für ein fremdes Modell', () => {
            expect(rechenzentrumFuer(dgpt, 'qwen3.8-27b')).toMatch(/T-Systems in Deutschland/);
            expect(rechenzentrumFuer(dgpt, 'gpt-6.2-sol')).toMatch(/OpenAI Ireland Ltd\..*USA/);
            expect(rechenzentrumFuer(dgpt, 'anderes-modell')).toBeUndefined();
            expect(rechenzentrumFuer(mittwald, 'egal')).toBe(mittwald.rechenzentrum);
        });
    });
});
