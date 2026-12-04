import React from 'react';
import { ChevronDown } from 'lucide-react';
import { Abschnitt, AbschnittsKopf } from './Bausteine';

/*
 * Antworten beschreiben, was das System tut — ohne Superlative und ohne
 * Rechtsstatus (marketing-communication §3). Lizenz: PolyForm Noncommercial,
 * also "Quellcode einsehbar", nicht "Open Source".
 */
const FRAGEN = [
    {
        frage: 'Braucht Koreki eine Internetverbindung?',
        antwort: 'Nicht, wenn du ein lokales Modell über Ollama nutzt – dann läuft die Korrektur vollständig auf deinem Rechner oder dem Schulserver. Mit DeutschlandGPT, Mittwald oder Mistral gehen die Arbeiten verschlüsselt an den Anbieter, die Dateinamen durch Pseudonyme ersetzt.',
    },
    {
        frage: 'Was passiert mit den Schülerdaten?',
        antwort: 'Bei lokaler Nutzung bleiben sie auf deinem Gerät bzw. im Schulnetz. Dateinamen werden vor jeder Übergabe an eine KI durch Platzhalter ersetzt, Namen auf dem Blatt kannst du schwärzen. Koreki selbst erhebt keine Daten für eigene Zwecke.',
    },
    {
        frage: 'Was kostet Koreki?',
        antwort: 'Desktop-Version und Community Edition sind für den nicht-kommerziellen Einsatz kostenlos (Lizenz: PolyForm Noncommercial). Nutzt du DeutschlandGPT, Mittwald oder Mistral, rechnet der Anbieter über deinen eigenen Schlüssel ab.',
    },
    {
        frage: 'Vergibt Koreki die Noten?',
        antwort: 'Nein. Koreki macht Vorschläge für Punkte und Rückmeldungen. Jede Bewertung prüfst, änderst und bestätigst du selbst.',
    },
    {
        frage: 'Kann ich Koreki an mein Fach anpassen?',
        antwort: 'Ja. Mit der Expertise beschreibst du, worauf es in deinem Fach ankommt; Skills ergänzen Regeln für bestimmte Aufgabenarten; der Erfahrungsschatz hält deine Bewertungsbeispiele fest.',
    },
];

export const HaeufigeFragen: React.FC = () => (
    <Abschnitt>
        <div className="max-w-3xl mx-auto">
            <AbschnittsKopf zentriert kicker="Häufige Fragen" titel="Was Lehrkräfte uns fragen." />
            <div className="mt-12 divide-y divide-border border-y border-border">
                {FRAGEN.map(({ frage, antwort }) => (
                    <details key={frage} className="group py-5">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left font-medium text-foreground">
                            {frage}
                            <ChevronDown size={18} className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                        </summary>
                        <p className="mt-3 text-muted-foreground">{antwort}</p>
                    </details>
                ))}
            </div>
        </div>
    </Abschnitt>
);
