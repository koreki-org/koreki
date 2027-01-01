import React from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

interface RahmenProps {
    titel: string;
    text?: React.ReactNode;
    children?: React.ReactNode;
    /** Links unten: zurueck oder spaeter. Rechts: die eine Hauptaktion. */
    links?: { text: string; onClick: () => void };
    rechts?: { text: string; onClick: () => void; disabled?: boolean };
}

/** Jeder Schritt der Einrichtung sieht gleich aus: Ueberschrift, Inhalt, unten links und rechts eine Aktion. */
export const Rahmen: React.FC<RahmenProps> = ({ titel, text, children, links, rechts }) => (
    <Card className="w-full max-w-xl p-6 md:p-card-padding">
        <h1 className="text-2xl font-semibold text-foreground m-0">{titel}</h1>
        {text && <p className="mt-2 mb-0 text-sm/relaxed text-muted-foreground">{text}</p>}
        {children && <div className="mt-6 space-y-3">{children}</div>}
        {(links || rechts) && (
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                {links ? <Button variant="ghost" onClick={links.onClick}>{links.text}</Button> : <span />}
                {rechts && <Button onClick={rechts.onClick} disabled={rechts.disabled}>{rechts.text}</Button>}
            </div>
        )}
    </Card>
);

/** Eine nummerierte Zeile, fuer den Lauf und die Pruefliste. */
export const Zeile: React.FC<{ marke: React.ReactNode; titel: string; aktiv?: boolean; children?: React.ReactNode }> = ({ marke, titel, aktiv = true, children }) => (
    <li className="flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{marke}</span>
        <div className="flex-1 min-w-0 pt-0.5">
            <p className={cn('m-0 text-sm font-medium', aktiv ? 'text-foreground' : 'text-muted-foreground')}>{titel}</p>
            {children && <div className="mt-1 text-sm text-muted-foreground">{children}</div>}
        </div>
    </li>
);

/** Downloadgroessen wie im Entwurf: „17,7 GB“. */
export const alsGb = (bytes: number): string => `${(bytes / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB`;
