import { profilEintraege } from '@/components/layout/profil-eintraege';
import { DEFAULT_SKILL_PROFILE_NAME } from '@/lib/ai/standard-skills-profiles';

/**
 * Im Grundzustand ist keine der vier Familien hervorgehoben.
 *
 * Anlass (08.12.2026): Die Seitenleiste verglich Skills mit "MINT Standard",
 * das Profil heisst aber "MINT Standard (Allgemein)" — der Standard leuchtete
 * deshalb farbig wie eine eigene Auswahl, als einziger der vier Eintraege.
 */
describe('profilEintraege', () => {
    it('hebt keinen Standard hervor, auch wenn die Familie ihren Namen meldet', () => {
        const eintraege = profilEintraege({
            expertise: 'Standard',
            skills: DEFAULT_SKILL_PROFILE_NAME,
            erfahrungsschatz: 'Standard-Korrektur',
            intelligenz: 'Standard',
        });
        expect(eintraege.filter(e => e.aktiv).map(e => e.schluessel)).toEqual([]);
    });

    it('hebt eine eigene Auswahl hervor', () => {
        const skills = profilEintraege({ skills: 'Mein Physik-Profil' }).find(e => e.schluessel === 'skills');
        expect(skills?.aktiv).toBe(true);
    });
});
