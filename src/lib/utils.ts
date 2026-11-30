import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

import { BatchFile } from '../types';
import { downloadFile } from './file-utils';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import { ohneBinaerdaten, packeScans, type ScanArt } from './sitzung-scans';

const customTwMerge = extendTailwindMerge({
    classGroups: {
        'font-size': [{ text: ['xxs'] }],
        'rounded': [{ rounded: ['hero'] }],
    },
});

export function cn(...inputs: ClassValue[]) {
    return customTwMerge(clsx(inputs));
}

/**
 * Exports the full session to a .koreki (JSON) file.
 * Excludes large binary data (previews, raw files) to keep it lightweight.
 */
export async function exportSessionToJson(
    batchFiles: BatchFile[],
    modelSolution: string,
    tasksLayout: any[],
    metadata?: {
        activeProfileId?: string;
        activeProfileName?: string;
        activeAiProfileId?: string;
        activeAiProfileName?: string;
        activeGradingMemoryId?: string;
        activeGradingMemoryName?: string;
        activeGradingMemoryCases?: any[];
    },
    isStudentSolution: boolean = false,
    /** Scans mitspeichern? s. `sitzung-scans.ts` (30.11.2026). */
    scans: ScanArt = 'ohne'
): Promise<boolean> {
    const exportData: any = {
        version: '2.0',
        modelSolution,
        // Der gemeinsame Rahmen steht nicht in den Aufgaben. Der Import las ihn schon
        // immer ein, der Export schrieb ihn nie — nach dem Wiederladen fehlte er (25.10.2026).
        modelSolutionContext: useDashboardStore.getState().modelSolutionContext,
        tasksLayout,
        batchFiles,
        timestamp: new Date().toISOString(),
        metadata: metadata || {},
        // Das Protokoll der KI-Laeufe reist mit der Sitzung (Art. 12 KI-VO).
        // Es kommt direkt aus dem Store — der Weg ueber app.tsx waere der
        // einzige, der jene Datei vergroessern wuerde, und die steht unter der
        // Groessen-Ratsche. Vorbild: lib/skills/skill-persistence.ts.
        protokoll: useBatchStore.getState().protokoll,
        // Ohne Scans kein `await`: Der Weg bleibt synchron bis zum Herunterladen, wie bisher.
        scans: scans === 'ohne' ? undefined : await packeScans(batchFiles, scans)
    };

    // Vorschauen und Datei-Objekte nie; die Scans selbst stehen gepackt unter `scans`.
    const data = JSON.stringify(exportData, ohneBinaerdaten(scans), 2);
    
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');

    const filename = isStudentSolution
        ? `koreki-sl-${yyyy}-${mm}-${dd}_${hh}${min}.koreki`
        : `koreki-session-${yyyy}-${mm}-${dd}.koreki`;

    return downloadFile(data, filename, 'application/json;charset=utf-8');
}


export function isValidRedirectUrl(url: string): boolean {
    if (!url) return false;
    // Allow relative URLs
    if (url.startsWith('/') && !url.startsWith('//')) return true;

    const allowedDomains = [
        process.env.NEXT_PUBLIC_BASE_URL,
        'https://checkout.stripe.com',
    ].filter(Boolean) as string[];

    try {
        const parsedUrl = new URL(url);
        return allowedDomains.some(domain => {
            const domainUrl = new URL(domain);
            return parsedUrl.origin === domainUrl.origin;
        });
    } catch {
        return false;
    }
}
