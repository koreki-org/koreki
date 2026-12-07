import React from 'react';
import { GraduationCap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useMoodleEintragen } from '@/hooks/useMoodleEintragen';
import { eintragStand } from '@/lib/moodle/moodle-eintrag';
import type { BatchFile } from '@/types';

/**
 * Knopf „In Moodle eintragen“ im Kopf von „Alle Arbeiten“ — nur, wenn Arbeiten aus Moodle geladen sind.
 * Die Zahl nennt, was eingetragen würde: korrigiert und noch nicht so in Moodle.
 */
export const MoodleEintragen: React.FC<{ disabled?: boolean }> = ({ disabled }) => {
    const { sichtbar, offen, laeuft, trageEin } = useMoodleEintragen();
    if (!sichtbar) return null;
    return (
        <Button variant="outline" onClick={() => void trageEin()} disabled={disabled || laeuft} data-testid="moodle-eintragen"
            title="Punkte und Feedback der korrigierten Arbeiten nach Moodle übertragen" className="w-full sm:w-auto gap-2">
            {laeuft ? <Loader2 size={16} className="animate-spin" data-laufanzeige /> : <GraduationCap size={16} />}
            In Moodle eintragen{offen > 0 ? ` (${offen})` : ''}
        </Button>
    );
};

/** Je Arbeit: steht sie so in Moodle, oder wurde sie danach geändert? */
export const MoodleStandMarke: React.FC<{ arbeit: BatchFile }> = ({ arbeit }) => {
    const stand = eintragStand(arbeit);
    if (!stand) return null;
    return stand === 'eingetragen'
        ? <span className="hidden sm:flex items-center gap-1 text-xs text-success" title="Steht so in Moodle"><GraduationCap size={14} /> In Moodle</span>
        : <span className="hidden sm:flex items-center gap-1 text-xs text-warning" title="Nach dem Eintragen geändert — noch einmal eintragen"><GraduationCap size={14} /> Geändert, nicht in Moodle</span>;
};
