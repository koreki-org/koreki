import React, { useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Cloud, Cpu, ArrowLeft, ArrowRight, CheckCircle2, ExternalLink, Zap, Key, MousePointerClick, Monitor } from 'lucide-react';
import { isLocalInstance, getKorekiMode } from '@/lib/env-context';
import { openExternal } from '@/lib/os-utils';
import MarketingLayout from '@/layouts/MarketingLayout';
import { ModelProfiles } from '@/components/marketing/ModelProfiles';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import Logo from '@/components/Logo';
import { ImageLightbox } from '@/components/marketing/ImageLightbox';
import { SchulDatenschutzLink } from '@/components/marketing/site/DatenschutzFuerSchulen';
import { ANBIETER_VOREINSTELLUNGEN } from '@/lib/ai/anbieter-voreinstellungen';

/** Die Anmeldeseite aus der Anbieter-Liste, nicht ein zweites Mal von Hand. */
const DEUTSCHLANDGPT_ZUGANG = ANBIETER_VOREINSTELLUNGEN.find(a => a.id === 'deutschlandgpt')!.zugang;

export default function DesktopSetup() {
    const router = useRouter();
    const [zoomedImage, setZoomedImage] = React.useState<string | null>(null);

    useEffect(() => {
        // SaaS Discovery allowed
    }, []);

    const setupPhases = [
        {
            title: "1. Hardware bereitstellen",
            desc: "Für lokale KI (Ollama) ist eine GPU (NVIDIA/Apple) erforderlich.",
            img: "/help/hardware-gpu.jpg"
        },
        {
            title: "2. Ollama installieren & Modell herunterladen",
            desc: "Lade Ollama herunter und installiere ein empfohlenes KI-Modell – aktuell Qwen 3.8 (siehe unten).",
            img: "/help/ollama-download.png"
        },
        {
            title: "3. Koreki mit Ollama verbinden",
            desc: "Stell die Verbindung her und wähle das installierte Modell aus.",
            img: "/help/ollama-setup.png"
        }
    ];
    
    const mistralPhases = [
        {
            title: "1. API-Key beim Anbieter erstellen",
            desc: "DeutschlandGPT: auf der Plattform unter „API-Schlüssel“. Mittwald: im mStudio unter „AI Hosting“. Mistral: im Mistral Studio unter „API Keys“.",
            img: "/help/mistral-guide-1.png"
        },
        {
            title: "2. Anbieter wählen, Key eintragen",
            desc: "DeutschlandGPT oder Mittwald: „OpenAI Kompatibel“, dann den Anbieter wählen. Mistral: „Mistral API“. Der Key wird nur lokal gespeichert.",
            img: "/help/mistral-guide-2.png"
        },
        {
            title: "3. Sichere Speicherung im Windows Tresor",
            desc: "Koreki Desktop speichert deinen Key verschlüsselt im Windows Credential Manager – nicht im Klartext.",
            img: "/help/windows-desktop-api-key-storage.png"
        }
    ];

    return (
        <MarketingLayout hideHeader={isLocalInstance()} hideFooter={isLocalInstance()}>
            <Head>
                <title>Setup Guide | Koreki Desktop</title>
                <meta name="description" content="Anleitung zur Einrichtung von Koreki Desktop – lokales Modell über Ollama oder KI in der EU über DeutschlandGPT, Mittwald bzw. Mistral." />
            </Head>

            {/* Lightbox Zoom Overlay */}
            {zoomedImage && (
                <ImageLightbox 
                    src={zoomedImage} 
                    onClose={() => setZoomedImage(null)} 
                />
            )}

            <div className="min-h-screen py-8 px-6 max-w-7xl mx-auto flex flex-col items-center">
                <div className="mb-6 flex justify-between items-center w-full">
                    <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => router.push('/desktop')}
                        className="text-muted-foreground hover:text-primary font-bold flex items-center gap-1.5 group h-9"
                    >
                        <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
                        Zurück
                    </Button>
                    <div className="w-20"></div> {/* Spacer to keep layout balanced if needed */}
                    <div className="w-20"></div> {/* Spacer */}
                </div>

                <div className="text-center mb-10 animate-fade-down">
                    <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
                        Wähle deine <span className="text-gradient">KI-Strategie.</span>
                    </h1>
                    <p className="text-sm text-muted-foreground max-w-2xl mx-auto font-medium leading-relaxed">
                        Entscheide dich für einen Cloud-Anbieter in der EU (etwa DeutschlandGPT, Mittwald oder Mistral) oder ein lokales Modell auf deinem Rechner (Ollama).
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full mb-10">
                    {/* Ollama Card */}
                    <Card className="border-primary/20 shadow-lg hover:shadow-xl transition-all duration-500 group animate-fade-up bg-primary/10 rounded-2xl overflow-hidden">
                        <CardHeader className="p-6 pb-2">
                            <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary mb-4 flex items-center justify-center transition-transform border border-primary/20">
                                <Cpu size={24} />
                            </div>
                            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">Ollama Lokal</CardTitle>
                            <p className="text-xs text-primary font-bold mt-1">Eigene Infrastruktur</p>
                        </CardHeader>
                        <CardContent className="p-6 pt-0 space-y-4">
                            <ul className="space-y-3">
                                <li className="flex items-start gap-3 text-muted-foreground text-sm font-medium leading-tight">
                                    <CheckCircle2 size={16} className="text-primary shrink-0 mt-0.5" />
                                    <span>Eigene Hardware (Lokaler Betrieb)</span>
                                </li>
                                <li className="flex items-start gap-3 text-muted-foreground text-sm font-medium leading-tight">
                                    <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" />
                                    <span>Vollständige offline-Verarbeitung</span>
                                </li>
                            </ul>
                            <div className="pt-4 border-t border-border/50">
                                <button 
                                    onClick={() => openExternal('https://ollama.com/download')}
                                    className="inline-flex items-center gap-1.5 text-primary font-bold text-xs hover:underline"
                                >
                                    Ollama Download <ExternalLink size={12} />
                                </button>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Mistral Card */}
                    <Card className="border-white/60 shadow-lg hover:shadow-xl transition-all duration-500 group animate-fade-up delay-100 rounded-2xl overflow-hidden">
                        <CardHeader className="p-6 pb-2">
                            <div className="w-12 h-12 rounded-xl bg-primary/5 text-primary mb-4 flex items-center justify-center transition-transform border border-primary/20">
                                <Cloud size={24} />
                            </div>
                            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">KI-Anbieter in der EU</CardTitle>
                            <p className="text-xs text-primary font-bold mt-1">DeutschlandGPT · Mittwald (Deutschland) · Mistral (Frankreich)</p>
                        </CardHeader>
                        <CardContent className="p-6 pt-0 space-y-4">
                            <ul className="space-y-3">
                                <li className="flex items-start gap-3 text-muted-foreground text-sm font-medium leading-tight">
                                    <Zap size={16} className="text-primary shrink-0 mt-0.5" />
                                    <span>Sofort einsatzbereit (Nur API-Key nötig)</span>
                                </li>
                                <li className="flex items-start gap-3 text-muted-foreground text-sm font-medium leading-tight">
                                    <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" />
                                    <span>Verschlüsselte Übertragung an Server in der EU</span>
                                </li>
                                <li className="flex items-start gap-3 text-sm leading-tight">
                                    <SchulDatenschutzLink />
                                </li>
                            </ul>
                            <div className="pt-4 border-t border-border/50 flex flex-wrap gap-x-6 gap-y-2">
                                <button 
                                    onClick={() => openExternal('https://www.mittwald.de/mstudio/ai-hosting')}
                                    className="inline-flex items-center gap-1.5 text-primary font-bold text-xs hover:underline"
                                >
                                    Mittwald AI Hosting <ExternalLink size={12} />
                                </button>
                                <Button
                                    variant="link"
                                    size="sm"
                                    onClick={() => openExternal(DEUTSCHLANDGPT_ZUGANG)}
                                    className="h-auto p-0 gap-1.5 font-bold text-xs"
                                >
                                    DeutschlandGPT <ExternalLink size={12} />
                                </Button>
                                <button
                                    onClick={() => openExternal('https://console.mistral.ai')}
                                    className="inline-flex items-center gap-1.5 text-primary font-bold text-xs hover:underline"
                                >
                                    Mistral Studio <ExternalLink size={12} />
                                </button>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-10 mb-10">
                    <div className="animate-fade-up">
                        <div className="text-left mb-6">
                            <h2 className="text-xl font-bold text-foreground mb-2 tracking-tight">Ollama Einrichtungs-Guide</h2>
                            <div className="w-12 h-1 bg-primary/100 rounded-full" />
                        </div>
                        <div className="grid grid-cols-1 gap-4 text-left">
                            {setupPhases.map((phase, idx) => (
                                <Card 
                                    key={idx} 
                                    className="border-white/60 shadow-sm rounded-2xl bg-white overflow-hidden flex group hover:shadow-md transition-all duration-300 cursor-zoom-in"
                                    onClick={() => setZoomedImage(phase.img)}
                                >
                                    <div className="w-32 bg-background relative overflow-hidden p-2 flex items-center justify-center shrink-0 border-r border-border/50">
                                        <img 
                                            src={phase.img} 
                                            alt={phase.title} 
                                            className="w-full h-full object-contain transition-transform"
                                        />
                                        <div className="absolute top-1 left-1 w-4 h-4 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center">
                                            {idx + 1}
                                        </div>
                                    </div>
                                    <CardContent className="p-4 flex-grow">
                                        <h4 className="font-bold text-foreground text-xs mb-1">{phase.title}</h4>
                                        <p className="text-xs text-muted-foreground font-medium leading-normal">{phase.desc}</p>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>

                    <div className="animate-fade-up delay-100">
                        <div className="text-left mb-6">
                            <h2 className="text-xl font-bold text-foreground mb-2 tracking-tight">Cloud-API Einrichtungs-Guide</h2>
                            <div className="w-12 h-1 bg-accent-1 rounded-full" />
                        </div>
                        <div className="grid grid-cols-1 gap-4">
                            {mistralPhases.map((phase, idx) => (
                                <Card 
                                    key={idx} 
                                    className="border-white/60 shadow-sm rounded-2xl bg-white overflow-hidden flex group hover:shadow-md transition-all duration-300 cursor-zoom-in"
                                    onClick={() => setZoomedImage(phase.img)}
                                >
                                    <div className="w-32 bg-background relative overflow-hidden p-2 flex items-center justify-center shrink-0 border-r border-border/50">
                                        <img 
                                            src={phase.img} 
                                            alt={phase.title} 
                                            className="w-full h-full object-contain transition-transform duration-500"
                                        />
                                        <div className="absolute top-1 left-1 w-4 h-4 rounded-full bg-primary/50 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                                            {idx + 1}
                                        </div>
                                    </div>
                                    <CardContent className="p-4 flex-grow">
                                        <h4 className="font-bold text-foreground text-xs mb-1">{phase.title}</h4>
                                        <p className="text-xs text-muted-foreground font-medium leading-normal">{phase.desc}</p>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>
                </div>

                <ModelProfiles />



                {getKorekiMode() === 'desktop' && (
                    <Button 
                        onClick={() => router.push('/app')}
                        className="w-full max-w-md h-14 bg-primary hover:bg-primary/90 text-white font-bold text-base rounded-2xl flex items-center justify-center gap-3 transition-all shadow-xl active:scale-[0.98] group"
                    >
                        Fertig, zur Applikation
                        <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                    </Button>
                )}
                </div>
        </MarketingLayout>
    );
}
