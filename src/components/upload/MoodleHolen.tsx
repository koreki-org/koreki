import React from 'react';
import { GraduationCap } from 'lucide-react';
import { Button } from '../ui/Button';
import { useMoodleImport, type MoodleMotor } from '@/hooks/useMoodleImport';
import { MoodleHolenDialog } from './MoodleHolenDialog';

/**
 * Knopf „Aus Moodle holen“ samt Fenster. Erscheint nur in lokalen Instanzen und nur, wenn Moodle
 * in den Einstellungen verbunden ist — sonst gäbe es nichts zu holen.
 */
export const MoodleHolen: React.FC<{ motor?: MoodleMotor }> = ({ motor }) => {
    const m = useMoodleImport(motor);
    if (!m.sichtbar) return null;
    return (
        <>
            <Button variant="outline" onClick={m.oeffne} data-testid="moodle-holen-oeffnen" className="mt-3 w-full gap-2">
                <GraduationCap size={16} /> Aus Moodle holen
            </Button>
            {m.schritt.art !== 'zu' && (
                <MoodleHolenDialog
                    schritt={m.schritt}
                    fehler={m.fehler}
                    hatMusterloesung={m.hatMusterloesung}
                    musterGesperrt={m.musterGesperrt}
                    onWaehle={m.waehle}
                    onZurueck={m.zurueck}
                    onHole={mit => void m.hole(mit)}
                    onSchliesse={m.schliesse}
                />
            )}
        </>
    );
};
