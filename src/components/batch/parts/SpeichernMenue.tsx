import React, { useMemo } from 'react';
import { Save, ChevronDown } from 'lucide-react';
import { Button } from '../../ui/Button';
import { PopoverMenu } from '../../ui/PopoverMenu';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import { ohneBinaerdaten, scanGroessen, type ScanArt } from '@/lib/sitzung-scans';

interface SpeichernMenueProps {
    onSpeichern: (scans: ScanArt) => void;
    disabled: boolean;
}

/** 850 KB, 1,2 MB, 38 MB — gerundet, wie man Dateigroessen liest. */
function groesse(bytes: number): string {
    const mb = bytes / (1024 * 1024);
    if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('de-DE')} KB`;
    return `${mb.toLocaleString('de-DE', { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

const Eintrag: React.FC<{ titel: string; groesse: string; hinweis: string }> = ({ titel, groesse: g, hinweis }) => (
    <span className="flex flex-col items-start text-left">
        <span className="text-sm text-foreground">{titel} · <span className="tabular-nums">{g}</span></span>
        <span className="text-xs text-muted-foreground font-normal">{hinweis}</span>
    </span>
);

/**
 * „Korrektur speichern“ — ohne, mit geschwaerzten oder mit Original-Scans,
 * jeweils mit der Dateigroesse (30.11.2026, s. `sitzung-scans.ts`).
 *
 * Gibt es keine Dateien (getippte Arbeiten, Moodle, geoeffnet ohne Nachladen),
 * bleibt es ein Knopf ohne Menue. „Geschwärzt“ erscheint nur, wenn es Balken gibt.
 */
export const SpeichernMenue: React.FC<SpeichernMenueProps> = ({ onSpeichern, disabled }) => {
    const arbeiten = useBatchStore((s) => s.batchFiles);
    const protokoll = useBatchStore((s) => s.protokoll);
    const modelSolution = useDashboardStore((s) => s.modelSolution);
    const tasksLayout = useDashboardStore((s) => s.tasksLayout);

    // Die Datei ohne Scans — dieselben Teile, die `exportSessionToJson` schreibt.
    const g = useMemo(() => scanGroessen(arbeiten,
        JSON.stringify({ modelSolution, tasksLayout, batchFiles: arbeiten, protokoll }, ohneBinaerdaten('ohne'), 2).length
    ), [arbeiten, protokoll, modelSolution, tasksLayout]);

    if (g.original === null) {
        return (
            <Button variant="outline" onClick={() => onSpeichern('ohne')} disabled={disabled} className="whitespace-nowrap shrink-0 w-full sm:w-auto">
                <Save size={14} /> Korrektur speichern
            </Button>
        );
    }

    const items = [
        { key: 'ohne', label: <Eintrag titel="Ohne Scans" groesse={groesse(g.ohne)} hinweis="Scans beim Öffnen nachladen" />, onSelect: () => onSpeichern('ohne') },
        ...(g.geschwaerzt === null ? [] : [{
            key: 'geschwaerzt',
            label: <Eintrag titel="Mit geschwärzten Scans" groesse={groesse(g.geschwaerzt)} hinweis={g.ohneSchwaerzung > 0
                ? `${g.ohneSchwaerzung} ${g.ohneSchwaerzung === 1 ? 'Arbeit' : 'Arbeiten'} ohne Schwärzung im Original`
                : 'Namen auf dem Blatt sind abgedeckt'} />,
            onSelect: () => onSpeichern('geschwaerzt'),
        }]),
        { key: 'original', label: <Eintrag titel="Mit Original-Scans" groesse={groesse(g.original)} hinweis="So, wie du sie geladen hast" />, onSelect: () => onSpeichern('original') },
    ];

    return (
        <PopoverMenu
            align="right"
            widthClass="w-80"
            className="w-full sm:w-auto"
            triggerClassName="w-full sm:w-auto"
            items={items}
            trigger={
                <span className={`inline-flex w-full sm:w-auto items-center justify-center gap-2 h-10 px-4 rounded-lg border border-border bg-card text-sm font-medium whitespace-nowrap hover:border-foreground/30 transition-colors ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
                    <Save size={14} /> Korrektur speichern <ChevronDown size={14} className="opacity-60" />
                </span>
            }
        />
    );
};
