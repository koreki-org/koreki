import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import AppLayout from '@/layouts/AppLayout';
import Logo from '@/components/Logo';
import AiConfigurationContent from '@/components/AiConfigurationContent';
import { BestaetigenSchritt } from '@/components/einrichtung/BestaetigenSchritt';
import { FertigSchritt } from '@/components/einrichtung/FertigSchritt';
import { LaufSchritt } from '@/components/einrichtung/LaufSchritt';
import { NetzSchritt } from '@/components/einrichtung/NetzSchritt';
import { Rahmen } from '@/components/einrichtung/Rahmen';
import { WahlSchritt } from '@/components/einrichtung/WahlSchritt';
import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import { useBatchStore } from '@/hooks/store/useBatchStore';
import { DIESER_RECHNER, pruefeRechner, type RechnerBefund } from '@/lib/ai/ki-einrichtung';
import { pruefeOllama } from '@/lib/ai/ollama-verwaltung';
import { isDesktopTarget } from '@/lib/env-context';
import type { AppSettings } from '@/types';

/**
 * Die KI einrichten — eine Seite mit Fortschritt statt einer Kette von Fenstern.
 * Nur Koreki Desktop: In Docker und im gehosteten Dienst gibt es hier nichts zu installieren.
 */
export default function Einrichtung() {
    const router = useRouter();
    const { ansicht, zeige, spaeter } = useEinrichtungStore();
    const { aiSettings, setAiSettings, modelSolution } = useDashboardStore();
    const hatArbeiten = useBatchStore(s => s.batchFiles.length > 0);
    const hatArbeit = hatArbeiten || !!modelSolution;
    const [befund, setBefund] = useState<RechnerBefund | null>(null);

    const pruefe = useCallback(async () => {
        const [rechner, ollama] = await Promise.all([pruefeRechner(), pruefeOllama(DIESER_RECHNER)]);
        setBefund({ ...rechner, ollamaInstalliert: rechner.ollamaInstalliert || ollama.erreichbar });
    }, []);

    useEffect(() => {
        if (!isDesktopTarget()) {
            void router.replace('/app');
            return;
        }
        void pruefe();
    }, [router, pruefe]);

    const zurApp = (mitDemo: boolean) => () => {
        spaeter(mitDemo);
        void router.push('/app');
    };
    const weg = hatArbeit ? { text: 'Zurück zur Korrektur', onClick: zurApp(false) } : { text: 'Erst die Demo ansehen', onClick: zurApp(true) };
    const uebernimm = (neu: Partial<AppSettings>) => {
        setAiSettings(alt => ({ ...alt, ...neu }));
        zeige('wahl');
        void router.push('/app');
    };

    return (
        <AppLayout showFooter={false}>
            <Head><title>Koreki | KI einrichten</title></Head>
            <div className="flex min-h-screen flex-col items-center px-4 py-12">
                <div className="mb-8"><Logo showText /></div>
                {(ansicht === 'wahl' || (ansicht === 'bestaetigen' && !befund)) && <WahlSchritt befund={befund} spaeter={weg} />}
                {ansicht === 'bestaetigen' && befund && <BestaetigenSchritt befund={befund} onNeuPruefen={() => void pruefe()} />}
                {ansicht === 'netz' && <NetzSchritt />}
                {ansicht === 'lauf' && <LaufSchritt zurDemo={hatArbeit ? weg : { ...weg, text: 'Demo ansehen' }} />}
                {ansicht === 'fertig' && <FertigSchritt hatArbeit={hatArbeit} onBeginnen={() => { zeige('wahl'); spaeter(false); void router.push('/app'); }} />}
                {ansicht === 'anbieter' && (
                    <Rahmen titel="Bei einem Anbieter in der EU" text="Dein Schlüssel bleibt auf diesem Gerät." links={{ text: 'Zurück', onClick: () => zeige('wahl') }}>
                        <AiConfigurationContent
                            ohneOllama
                            initialSettings={{ ...aiSettings, provider: 'openai-compatible' }}
                            onSaveOllama={(ollamaUrl, ollamaModel) => uebernimm({ provider: 'ollama', ollamaUrl, ollamaModel })}
                            onSaveMistral={mistralKey => uebernimm({ provider: 'mistral', mistralKey })}
                            onSaveCustom={(openaiUrl, openaiKey, openaiModel, enableThinking) => uebernimm({ provider: 'openai-compatible', openaiUrl, openaiKey, openaiModel, enableThinking })}
                        />
                    </Rahmen>
                )}
            </div>
        </AppLayout>
    );
}
