import React from 'react';
import { Lock } from 'lucide-react';
import type { BatchFile } from '@/types';
import { festeAufgabeIn } from '@/lib/moodle/moodle-feste-aufgaben';

const deutsch = (n: number | string | undefined): string =>
    Number(n ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 2 });

/**
 * Eine Frage, die Moodle bewertet hat — in der Prüfansicht nur zu lesen (07.12.2026).
 *
 * Frage, Antwort und Punkte, aber kein Punktefeld und kein Vorschlag: Die Punkte gehören Moodle, Koreki
 * übernimmt sie nur, damit Note und Prozent den ganzen Test zeigen. Wer sie ändern will, ändert sie in
 * Moodle und holt den Versuch neu. Eine Zeile über beide Spalten, weil es links nichts zu prüfen und rechts
 * nichts vorzuschlagen gibt.
 */
export const MoodleFesteAufgabe: React.FC<{ item: BatchFile; name: string | undefined }> = ({ item, name }) => {
    const aufgabe = festeAufgabeIn(item, name);
    if (!aufgabe?.vonMoodle) return null;
    const { frage, max, offen } = aufgabe.vonMoodle;

    return (
        <div data-testid="moodle-feste-aufgabe" className="w-full rounded-xl border bg-card shadow-sm p-4 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs font-bold text-foreground">{aufgabe.name}</span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock size={12} aria-hidden /> Von Moodle bewertet
                </span>
                <span className="ml-auto text-sm font-semibold text-foreground">
                    {offen
                        ? <span className="text-warning">In Moodle noch nicht bewertet – zählt nicht mit ({deutsch(max)} P)</span>
                        : `${deutsch(aufgabe.pointsObtained)} / ${deutsch(max)} P`}
                </span>
            </div>
            {frage && <p className="text-sm/relaxed text-muted-foreground whitespace-pre-line">{frage}</p>}
            <p className="text-sm/relaxed text-foreground whitespace-pre-line">
                <span className="text-muted-foreground">Antwort: </span>{aufgabe.content}
            </p>
        </div>
    );
};
