import React from 'react';
import { Copy, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { KI_STATUS_TEXT, type KiStatus } from '@/lib/ai/ki-vorlagen';

/**
 * Vorlagen sind abgeschlossen — in allen Profil-Familien gleich.
 * 🔒
 *
 * Bis zum 03.12.2026 galt das nur fuer Skills: Dort waren die Haekchen einer
 * Vorlage gesperrt, und wer etwas aendern wollte, bekam eine Kopie. In
 * Intelligenz und Expertise liessen sich die Regler und der Text einer Vorlage
 * frei verstellen, und „Zuweisen" uebernahm die veraenderten Werte in die
 * Korrektur — waehrend oben weiter „Vorlage" stand. Wer nicht wusste, was ein
 * Regler tut, korrigierte so mit anderen Einstellungen als den mitgelieferten,
 * und nichts zeigte es an. Dieselbe Fehlerklasse wie bei jeder Regel, die in
 * einer Familie gilt und in der naechsten fehlt (profile-family-symmetry).
 *
 * Ein Schloss ohne Passwort schuetzt nicht — es sagt deutlich, dass man hier
 * nichts aus Versehen verstellt, und zeigt den Weg, wie man es mit Absicht tut.
 */

export const VorlageAbzeichen: React.FC = () => (
    <Badge
        variant="outline"
        title="Vorlagen sind gesperrt. Für eigene Einstellungen eine Kopie anlegen."
        className="text-xs bg-muted text-muted-foreground px-3 py-1 rounded-full border-transparent gap-1"
    >
        <Lock size={12} /> Vorlage
    </Badge>
);

export type { KiStatus } from '@/lib/ai/ki-vorlagen';

/**
 * Liegen diese Werte mit dem verbundenen Modell in der gemessenen
 * Konfiguration? Dieselbe Farbe wie „Experimentell“ bei der Modellwahl.
 */
export const KiStatusEtikett: React.FC<{ status: KiStatus }> = ({ status }) => (
    <span
        title={KI_STATUS_TEXT[status].lang}
        className={cn(
            'px-1.5 py-0.5 rounded-md text-xs font-medium tracking-tight',
            status === 'geprueft' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'
        )}
    >
        {KI_STATUS_TEXT[status].kurz}
    </span>
);

/** Steht bei einer Vorlage dort, wo sonst „Speichern" steht. */
export const VorlageKopierenKnopf: React.FC<{ onKopieren: () => void }> = ({ onKopieren }) => (
    <Button
        variant="outline"
        onClick={onKopieren}
        className="h-9 px-4 text-xs whitespace-nowrap font-medium rounded-full flex items-center gap-1.5"
    >
        <Copy size={14} /> Als Kopie bearbeiten
    </Button>
);
