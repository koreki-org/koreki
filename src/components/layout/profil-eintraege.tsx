import React from 'react';
import { GraduationCap, Wrench, BookOpen, Brain } from 'lucide-react';
import type { KiStatusAnzeige } from '@/lib/ai/ki-vorlagen';
import { DEFAULT_SKILL_PROFILE_NAME } from '@/lib/ai/standard-skills-profiles';

/**
 * Die vier Profil-Familien als EINE Liste.
 *
 * Seit dem 18.11.2026 erscheinen sie nur noch in der Seitenleiste — am
 * Rechner daneben, auf dem Handy als Schublade. Die Liste bleibt trotzdem
 * hier: Jeder Vorgabewert ("Standard", "Standard-Korrektur" …) steht
 * genau einmal.
 *
 * Der Vorgabewert muss der Name sein, den die Familie im Grundzustand
 * WIRKLICH meldet — sonst gilt der Standard als eigene Auswahl und wird
 * hervorgehoben. Bei Skills stand hier bis 08.12.2026 "MINT Standard",
 * waehrend das Profil "MINT Standard (Allgemein)" heisst; deshalb kommt
 * der Name jetzt aus derselben Konstante wie das Profil.
 */
export interface ProfilEintrag {
    schluessel: string;
    icon: React.ReactNode;
    label: string;
    wert: string;
    beschreibung: string;
    /** Weicht vom Vorgabewert ab. */
    aktiv: boolean;
    /** Kurzer Zusatz hinter dem Wert, z. B. „geprüft“ — eigenes Feld, damit `aktiv` weiter am Namen haengt. */
    zusatz?: { text: string; warnung: boolean };
    onOeffnen: () => void;
}

export interface ProfilQuellen {
    expertise?: string;
    skills?: string;
    erfahrungsschatz?: string;
    intelligenz?: string;
    intelligenzStatus?: KiStatusAnzeige;
    onExpertise?: () => void;
    onSkills?: () => void;
    onErfahrungsschatz?: () => void;
    onIntelligenz?: () => void;
}

const eintrag = (
    schluessel: string, icon: React.ReactNode, label: string, wert: string | undefined,
    vorgabe: string, beschreibung: string, onOeffnen: (() => void) | undefined, status?: KiStatusAnzeige
): ProfilEintrag => ({
    schluessel, icon, label,
    beschreibung: status ? `${beschreibung} — ${status.erklaerung}` : beschreibung,
    zusatz: status && { text: status.text, warnung: status.warnung },
    wert: wert || vorgabe,
    aktiv: !!wert && wert !== vorgabe,
    onOeffnen: onOeffnen ?? (() => undefined)
});

export function profilEintraege(q: ProfilQuellen): ProfilEintrag[] {
    return [
        eintrag('expertise', <GraduationCap size={16} />, 'Expertise', q.expertise, 'Standard',
            'Fachprofile verwalten: worauf es in deinem Fach ankommt', q.onExpertise),
        eintrag('skills', <Wrench size={16} />, 'Skills', q.skills, DEFAULT_SKILL_PROFILE_NAME,
            'Zuschaltbare Regeln für typische Aufgabenarten', q.onSkills),
        eintrag('erfahrungsschatz', <BookOpen size={16} />, 'Erfahrungsschatz', q.erfahrungsschatz, 'Standard-Korrektur',
            'Bewertete Beispiele als Maßstab', q.onErfahrungsschatz),
        eintrag('intelligenz', <Brain size={16} />, 'Intelligenz', q.intelligenz, 'Standard',
            `Feineinstellung für ${q.intelligenzStatus?.verbindung ?? 'dein Modell'}`, q.onIntelligenz, q.intelligenzStatus)
    ];
}
