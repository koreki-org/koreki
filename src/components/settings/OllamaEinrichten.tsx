import React from 'react';
import { useRouter } from 'next/router';
import { Button } from '@/components/ui/Button';
import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { isDesktopTarget } from '@/lib/env-context';
import { wartetAufLauf } from '@/lib/laufender-vorgang';

/** Ollama fehlt: Koreki Desktop kann es selbst einrichten. */
export const OllamaEinrichten: React.FC = () => {
    const router = useRouter();
    if (!isDesktopTarget()) return null;
    const oeffne = () => {
        if (wartetAufLauf()) return;
        const { zeige, schritt } = useEinrichtungStore.getState();
        if (!schritt) zeige('wahl');
        void router.push('/einrichtung');
    };
    return <Button variant="outline" size="xs" onClick={oeffne}>Einrichten</Button>;
};
