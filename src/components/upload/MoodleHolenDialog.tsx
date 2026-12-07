import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, Check, ImageOff, Minus, PenLine, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { useDialogA11y, useEscapeKey } from '@/hooks/useDialogA11y';
import type { MoodleSchritt } from '@/hooks/useMoodleImport';
import type { MoodleTest, MoodleVersuche } from '@/lib/moodle/moodle-schemas';
import { vorschauAus, type MoodleFrage } from '@/lib/moodle/moodle-import';

/**
 * Fenster „Aus Moodle holen“ (06.12.2026): erst den Test wählen, dann die Vorschau.
 * Beides im selben Fenster — ein Schritt zurück ist ein Knopf, kein zweiter Dialog.
 */

interface MoodleHolenDialogProps {
    schritt: Exclude<MoodleSchritt, { art: 'zu' }>;
    fehler: string | null;
    hatMusterloesung: boolean;
    musterGesperrt: boolean;
    onWaehle: (test: MoodleTest) => void;
    onZurueck: () => void;
    onHole: (mitMusterloesung: boolean) => void;
    onSchliesse: () => void;
}

const TITEL_ID = 'moodle-holen-titel';

/** Die Nummer aus Moodle, wie in der Musterlösung. Bis zum 07.12.2026 stand hier die Zählung unter den Freitextfragen. */
const nenne = (fragen: MoodleFrage[]) =>
    fragen.map(f => `Aufgabe ${f.nummer} („${f.name}“)`).join(', ');

function TestListe({ tests, onWaehle }: { tests: MoodleTest[] | null; onWaehle: (test: MoodleTest) => void }) {
    if (!tests) return <p className="text-sm text-muted-foreground">Tests werden geladen …</p>;
    // Moodle listet nur Kurse mit Einschreibung — auch für Administratoren, die sonst alles sehen (07.12.2026,
    // im lokalen Kursbauer-Moodle gefunden). Ohne diesen Satz sucht man den Fehler bei Koreki.
    if (tests.length === 0) return (
        <p className="text-sm text-muted-foreground">
            Keine Tests gefunden. Koreki zeigt Tests aus Kursen, in denen du als Lehrkraft eingeschrieben bist — auch als Moodle-Verwaltung.
        </p>
    );
    return (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-border">
            {tests.map(t => (
                <Button key={t.cmid} variant="ghost" onClick={() => onWaehle(t)} data-testid="moodle-test"
                    className="h-auto w-full flex-col items-start gap-0.5 rounded-none border-b border-border px-3 py-2.5 text-left last:border-b-0 hover:bg-foreground/5">
                    <span className="font-semibold text-foreground">{t.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                        {t.coursename} · {t.finished} Abgabe(n) · {t.ungraded > 0 ? `${t.ungraded} warten auf Bewertung` : 'alle bewertet'}
                    </span>
                </Button>
            ))}
        </div>
    );
}

interface VorschauProps { daten: MoodleVersuche; hatMusterloesung: boolean; musterGesperrt: boolean; onHole: (mit: boolean) => void; onSchliesse: () => void }

function Vorschau({ daten, hatMusterloesung, musterGesperrt, onHole, onSchliesse }: VorschauProps) {
    const v = vorschauAus(daten);
    // Ohne geladene Musterlösung gibt es nur die aus Moodle; eine geladene bleibt, solange nicht anders gewählt.
    const [mitMuster, setMitMuster] = useState(!hatMusterloesung && !musterGesperrt);
    // Was Moodle selbst bewertet, übernimmt Koreki als feste Aufgabe; von Hand zu bewertende Fragen stehen unten eigens.
    const automatisch = v.vonMoodle.filter(f => !v.vonHand.some(h => h.slot === f.slot)).length;
    const hinweis = musterGesperrt ? 'Gesperrt, weil schon korrigiert wird. Die geladene Musterlösung bleibt.'
        : !hatMusterloesung ? 'Eigene Musterlösung? Lade sie zuerst, dann hole die Arbeiten.'
        : mitMuster ? 'Ersetzt die geladene Musterlösung samt Aufgabenstruktur.'
        : 'Die geladene Musterlösung bleibt; Koreki ordnet die Antworten ihren Aufgaben zu.';
    const sperre = v.arbeiten === 0 ? 'Noch keine abgegebenen Versuche.' : v.freitext.length === 0 ? 'Dieser Test hat keine Freitext- oder Zeichenfragen.' : null;

    return (
        <>
            <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-muted p-3"><div className="text-xs text-muted-foreground">Arbeiten</div><div className="text-xl font-semibold">{v.arbeiten}</div></div>
                <div className="rounded-lg bg-muted p-3"><div className="text-xs text-muted-foreground">Korrigiert Koreki</div><div className="text-xl font-semibold">{v.freitext.length} von {v.fragen}</div></div>
            </div>
            <ul className="mt-4 space-y-1.5 text-sm">
                {v.freitext.length > 0 && <li className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-success" />{v.freitext.length} Frage(n) korrigiert Koreki</li>}
                {v.zeichnungen.length > 0 && <li className="flex gap-2"><PenLine size={16} className="mt-0.5 shrink-0 text-success" />Als Zeichnung abgegeben, Koreki liest die Handschrift: {nenne(v.zeichnungen)}</li>}
                {automatisch > 0 && <li className="flex gap-2 text-muted-foreground"><Minus size={16} className="mt-0.5 shrink-0" />{automatisch} Frage(n) bewertet Moodle, Koreki übernimmt die Punkte</li>}
                {v.ohneErwartung.length > 0 && <li className="flex gap-2 text-warning"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Ohne Erwartungshorizont: {nenne(v.ohneErwartung)}</li>}
                {v.mitBild.length > 0 && <li className="flex gap-2 text-warning"><ImageOff size={16} className="mt-0.5 shrink-0" />Mit Bild, das Koreki nicht sieht: {nenne(v.mitBild)}</li>}
                {v.vonHand.length > 0 && <li className="flex gap-2 text-warning"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Kann Koreki nicht lesen, bitte in Moodle bewerten und danach neu holen: {v.vonHand.map(f => `„${f.name}“`).join(', ')}</li>}
            </ul>
            {/* Als <img>: So läuft in der SVG aus Moodle kein Skript, anders als bei eingefügtem HTML. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- Daten-URL aus Moodle, nichts zu optimieren; statischer Export (Desktop) kennt keine Bildoptimierung */}
            {v.beispielZeichnung && <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(v.beispielZeichnung)}`} alt="Beispiel einer abgegebenen Zeichnung"
                className="mt-3 h-32 w-44 object-contain rounded-lg border border-border bg-card" data-testid="moodle-beispielzeichnung" />}
            <label className="mt-4 flex items-start gap-3 border-t border-border pt-4 text-sm">
                <Checkbox checked={mitMuster} disabled={musterGesperrt || !hatMusterloesung} onChange={e => setMitMuster(e.target.checked)} className="mt-0.5" />
                <span>
                    <span className="font-medium text-foreground">Musterlösung aus Moodle übernehmen</span>
                    <span className="block text-muted-foreground">aus Fragetext, Punkten und Erwartungshorizont. {hinweis}</span>
                </span>
            </label>
            {sperre && <p className="mt-3 text-sm text-muted-foreground">{sperre}</p>}
            <div className="mt-5 flex justify-end gap-3">
                <Button variant="outline" onClick={onSchliesse}>Abbrechen</Button>
                <Button data-testid="moodle-holen" disabled={!!sperre} onClick={() => onHole(mitMuster && !musterGesperrt)}>
                    {v.arbeiten === 1 ? '1 Arbeit holen' : `${v.arbeiten} Arbeiten holen`}
                </Button>
            </div>
        </>
    );
}

export const MoodleHolenDialog: React.FC<MoodleHolenDialogProps> = ({ schritt, fehler, hatMusterloesung, musterGesperrt, onWaehle, onZurueck, onHole, onSchliesse }) => {
    const { mounted, dialogRef } = useDialogA11y<HTMLDivElement>(true);
    useEscapeKey(true, onSchliesse);
    if (!mounted) return null;

    return createPortal(
        <div className="fixed inset-0 z-[8000] flex items-center justify-center p-4 bg-background/60 backdrop-blur-glass animate-overlay-in" onClick={onSchliesse}>
            <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={TITEL_ID} tabIndex={-1} data-testid="moodle-holen-fenster"
                className="relative flex w-full max-w-[560px] max-h-[90dvh] flex-col bg-card rounded-hero p-6 shadow-glass border border-border animate-dialog-in focus:outline-none"
                onClick={e => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-2">
                        {schritt.art === 'vorschau' && (
                            <Button variant="ghost" size="icon" onClick={onZurueck} aria-label="Zurück zur Testauswahl" className="shrink-0 hover:bg-foreground/5"><ArrowLeft size={20} /></Button>
                        )}
                        <div className="min-w-0">
                            <h2 id={TITEL_ID} className="truncate text-xl font-semibold text-foreground">{schritt.art === 'vorschau' ? schritt.test.name : 'Aus Moodle holen'}</h2>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground">{schritt.art === 'vorschau' ? schritt.test.coursename : 'Wähle einen Test.'}</p>
                        </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onSchliesse} aria-label="Schließen" className="shrink-0 hover:bg-foreground/5"><X size={20} /></Button>
                </div>
                {fehler && <p className="mt-4 rounded-lg bg-muted p-3 text-sm text-destructive">{fehler}</p>}
                {schritt.art === 'liste' && <div className="mt-4 flex min-h-0 flex-1 flex-col"><TestListe tests={schritt.tests} onWaehle={onWaehle} /></div>}
                {schritt.art === 'vorschau' && (schritt.daten
                    ? <Vorschau daten={schritt.daten} hatMusterloesung={hatMusterloesung} musterGesperrt={musterGesperrt} onHole={onHole} onSchliesse={onSchliesse} />
                    : !fehler && <p className="mt-4 text-sm text-muted-foreground">Abgaben werden geladen …</p>)}
            </div>
        </div>,
        document.body
    );
};
