import React, { useState, useEffect, useCallback } from 'react';
import { Cpu, CheckCircle2, Shield, Server, Info, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { AppSettings } from '@/types';
import { pruefeOllama, type OllamaBefund } from '@/lib/ai/ollama-verwaltung';
import { OLLAMA_VORSCHLAEGE, VORSCHLAG_IDS, installierteFassung, vorhandeneFassung } from './ollama-vorschlaege';
import { OllamaModellStand } from './OllamaModellStand';
import { LesemodellWahl } from './LesemodellWahl';
import { OllamaEinrichten } from './OllamaEinrichten';
import { istGepruefteKonfiguration, EXPERIMENTELL_KENNZEICHEN } from '@/lib/ai/gepruefte-konfiguration';

interface OllamaConfigProps {
    settings: Partial<AppSettings>;
    onSave: (updates: Partial<AppSettings>) => void;
    /** Bei der Ersteinrichtung nicht: Dort genuegt EIN Modell. */
    mitLesemodell?: boolean;
}

/** Eine feste leere Liste — eine neue je Aufbau loeste die Effekte unten jedes Mal aus. */
const OHNE_MODELLE: string[] = [];

export const OllamaConfig: React.FC<OllamaConfigProps> = ({ settings, onSave, mitLesemodell }) => {
    const [isChecking, setIsChecking] = useState(false);
    const [befund, setBefund] = useState<OllamaBefund | null>(null);
    const adresse = settings.ollamaUrl || 'http://127.0.0.1:11434';
    const availableModels = befund?.modelle ?? OHNE_MODELLE;
    const checkStatus = befund ? (befund.erreichbar ? 'ok' : 'error') : 'idle';

    const [isCustomMode, setIsCustomMode] = useState(() => {
        if (!settings.ollamaModel) return false;
        return !VORSCHLAG_IDS.includes(settings.ollamaModel);
    });
    const hasInitializedRef = React.useRef(false);
    /** Erst nach einem Klick auf eine Karte — beim Oeffnen soll das Fenster nicht von selbst rollen. */
    const hatGewaehlt = React.useRef(false);

    // Sync custom mode once when models are loaded (to support initial mapped presets)
    useEffect(() => {
        if (hasInitializedRef.current || availableModels.length === 0 || !settings.ollamaModel) return;
        
        // Ein Vorschlag bleibt seine Karte, auch wenn er noch nicht geladen ist.
        const isPresetMatched = VORSCHLAG_IDS.some(pid => (vorhandeneFassung(pid, availableModels) ?? pid) === settings.ollamaModel);
        if (isPresetMatched) {
            setIsCustomMode(false);
        } else {
            setIsCustomMode(true);
        }
        hasInitializedRef.current = true;
    }, [availableModels, settings.ollamaModel]);

    const handleVerifyConnection = useCallback(async (silent = false) => {
        if (!silent) setIsChecking(true);
        try {
            const neu = await pruefeOllama(adresse);
            setBefund(neu);
            // Ein Vorschlag, der dort unter einem anderen Tag liegt, bekommt diesen Tag.
            const ersetzt = installierteFassung({ ollamaModel: settings.ollamaModel, ollamaLesemodell: settings.ollamaLesemodell }, neu.modelle);
            if (Object.keys(ersetzt).length > 0) onSave(ersetzt);
        } catch {
            setBefund({ erreichbar: false, modelle: [], version: '', selbstsigniert: false });
        } finally {
            if (!silent) setIsChecking(false);
        }
    }, [adresse, settings.ollamaModel, settings.ollamaLesemodell, onSave]);

    // Auto-Discovery on Mount
    useEffect(() => {
        handleVerifyConnection(true);
    }, []);

    /** Ist das Modell da, und wenn nicht: laden. Erst sinnvoll, wenn Ollama antwortet. */
    const stand = (modell?: string, nurWennFehlt = false) => befund?.erreichbar && modell && (
        <OllamaModellStand modell={modell} installiert={availableModels} adresse={adresse} nurWennFehlt={nurWennFehlt} insBild={hatGewaehlt.current && !nurWennFehlt} onGeladen={() => handleVerifyConnection(true)} />
    );

    return (
        <div className="space-y-6">
            {/* 1. Connection Header */}
            <div className="p-4 bg-muted/30 rounded-2xl border border-border space-y-4">
                <div className="flex gap-2">
                    <div className="flex-1">
                        <label htmlFor="ollama-url" className="block text-xs font-bold text-foreground mb-2">Ollama Adresse (URL)</label>
                        <Input 
                            id="ollama-url"
                            placeholder="http://127.0.0.1:11434" 
                            value={settings.ollamaUrl || ''} 
                            onChange={e => onSave({ ollamaUrl: e.target.value })}
                            className="rounded-xl border-2 focus:border-primary/50 transition-all"
                        />
                    </div>
                    <div className="flex items-end">
                        <Button 
                            variant="outline" 
                            onClick={() => handleVerifyConnection(false)}
                            disabled={isChecking}
                            className={`h-10 px-4 rounded-xl border-2 font-bold text-xs transition-all ${
                                checkStatus === 'ok' ? 'border-success text-success bg-success/5' :
                                checkStatus === 'error' ? 'border-destructive text-destructive bg-destructive/5' : 'border-border'
                            }`}
                        >
                            {isChecking ? <Loader2 size={16} className="animate-spin" /> : 'Verbindung prüfen'}
                        </Button>
                    </div>
                </div>
                
                {checkStatus === 'ok' && (
                    <div className="flex items-center justify-between text-xxs text-success font-bold bg-success/5 p-2.5 rounded-xl border border-success/20">
                        <div className="flex items-center gap-2">
                            <CheckCircle2 size={14} />
                            <span>Ollama {befund?.version ? `v${befund.version}` : ''} bereit</span>
                        </div>
                        
                        <div className="flex items-center gap-3">
                            {(settings.ollamaUrl || '').startsWith('https') ? (
                                befund?.selbstsigniert ? (
                                    <div className="flex items-center gap-1 text-primary/70" title="Selbstsigniertes Zertifikat aktiv">
                                        <Shield size={12} strokeWidth={3} />
                                        <span className="tracking-tighter">Self-Signed</span>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-1 text-success/70" title="Gesicherte Verbindung">
                                        <Shield size={12} strokeWidth={3} />
                                        <span className="tracking-tighter">Sicher</span>
                                    </div>
                                )
                            ) : (
                                <div className="flex items-center gap-1 text-muted-foreground/70" title="Lokale unverschlüsselte Verbindung">
                                    <Server size={12} strokeWidth={3} />
                                    <span className="tracking-tighter">Lokal</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}
                
                {checkStatus === 'error' && (
                    <div className="flex items-center gap-2 text-xxs text-destructive font-bold bg-destructive/5 p-2.5 rounded-xl border border-destructive/20">
                        <Info size={14} />
                        <span className="flex-1">{befund?.grund ?? 'Ollama konnte nicht erreicht werden. Läuft die App?'}</span>
                        <OllamaEinrichten />
                    </div>
                )}
            </div>

            {/* 2. Model Selection */}
            <div className="space-y-3">
                <label className="block text-xs font-medium text-muted-foreground ml-1">Modell wählen</label>
                <div className="grid grid-cols-1 gap-2">
                    {OLLAMA_VORSCHLAEGE.map(p => {
                        const modellDerKarte = vorhandeneFassung(p.id, availableModels) ?? p.id;
                        const isSelected = !isCustomMode && (
                            settings.ollamaModel === p.id || 
                            settings.ollamaModel === modellDerKarte
                        );

                        return (
                            <React.Fragment key={p.id}>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    hatGewaehlt.current = true;
                                    setIsCustomMode(false);
                                    onSave({ ollamaModel: modellDerKarte });
                                }}
                                className={`h-auto py-3.5 px-4 justify-between rounded-xl border-2 transition-all duration-300 ${
                                    isSelected ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'bg-background hover:border-border/80'
                                }`}
                            >
                                <div className="text-left">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold text-foreground">{p.name}</span>
                                        {!istGepruefteKonfiguration('ollama', p.id) && (
                                            <span className="px-1.5 py-0.5 rounded-md bg-warning/10 text-xs font-medium text-warning tracking-tight">
                                                {EXPERIMENTELL_KENNZEICHEN}
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-xxs text-muted-foreground font-medium">{p.desc}</div>
                                </div>
                                {isSelected && <CheckCircle2 size={18} className="text-primary" />}
                            </Button>
                            {isSelected && stand(modellDerKarte)}
                            </React.Fragment>
                        );
                    })}

                    {/* Eigene Modell-Konfiguration (Custom Model) Card */}
                    <Button
                        variant="outline"
                        onClick={() => {
                            setIsCustomMode(true);
                            // Fallback to llama3:latest only if current model is empty or a preset
                            const isCurrentPreset = settings.ollamaModel && (
                                VORSCHLAG_IDS.includes(settings.ollamaModel) || 
                                (availableModels.length > 0 && VORSCHLAG_IDS.some(pid => vorhandeneFassung(pid, availableModels) === settings.ollamaModel))
                            );
                            if (!settings.ollamaModel || isCurrentPreset) {
                                onSave({ ollamaModel: 'llama3:latest' });
                            }
                        }}
                        className={`h-auto py-3.5 px-4 justify-between rounded-xl border-2 transition-all duration-300 ${
                            isCustomMode ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'bg-background hover:border-border/80'
                        }`}
                    >
                        <div className="text-left flex items-center gap-3">
                            <Cpu size={18} className={isCustomMode ? 'text-primary' : 'text-muted-foreground'} />
                            <div>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-bold text-foreground">Eigene Modell-Konfiguration</span>
                                    {/*
                                      * Von Hand kann auch das gemessene Modell eingetragen werden.
                                      * Das Kennzeichen richtet sich deshalb nach dem tatsaechlich
                                      * eingetragenen Tag, nicht nach der Karte — sonst stuende
                                      * "experimentell" ueber der geprueften Konfiguration.
                                      */}
                                    {!istGepruefteKonfiguration('ollama', settings.ollamaModel) && (
                                        <span className="px-1.5 py-0.5 rounded-md bg-warning/10 text-xs font-medium text-warning tracking-tight">
                                            {EXPERIMENTELL_KENNZEICHEN}
                                        </span>
                                    )}
                                </div>
                                <div className="text-xxs text-muted-foreground font-medium">Manuelle Eingabe eines beliebigen Modell-Tags</div>
                            </div>
                        </div>
                        {isCustomMode && <CheckCircle2 size={18} className="text-primary" />}
                    </Button>

                    {/* 3. Dynamic Manual Override (Only visible in Custom Mode) */}
                    {isCustomMode && (
                        <div className="pt-2">
                            <label htmlFor="ollama-model-manual" className="block text-xs font-medium text-muted-foreground ml-1 mb-2">Manueller Modell-Tag</label>
                            <div className="relative group">
                                <Input 
                                    id="ollama-model-manual"
                                    placeholder="z.B. llama3:latest" 
                                    value={settings.ollamaModel || ''} 
                                    onChange={e => onSave({ ollamaModel: e.target.value })}
                                    className="h-10 rounded-xl text-xs font-mono bg-muted/20 border-2 group-hover:border-border/80 transition-colors"
                                />
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground/50 tracking-tighter">Custom</div>
                            </div>
                            {stand(settings.ollamaModel)}
                        </div>
                    )}

                </div>
            </div>

            {mitLesemodell && (
                <LesemodellWahl
                    wert={settings.ollamaLesemodell}
                    onWahl={ollamaLesemodell => onSave({ ollamaLesemodell })}
                    // Meldet Ollama nichts, stehen die Vorschlaege von oben da — nie eine leere Auswahl (31.12.2026).
                    modelle={availableModels.length > 0
                        ? availableModels.map(m => ({ kennung: m, name: m }))
                        : OLLAMA_VORSCHLAEGE.map(v => ({ kennung: v.id, name: v.name }))}
                    unvollstaendig={checkStatus === 'error' ? 'Ollama antwortet gerade nicht. Steht die Verbindung, findest du hier alle deine Modelle.' : undefined}
                    hinweis="Koreki liest zuerst alle Arbeiten und korrigiert sie danach. So lädt Ollama das andere Modell nur einmal."
                />
            )}
            {mitLesemodell && settings.ollamaLesemodell !== settings.ollamaModel && stand(settings.ollamaLesemodell, true)}
        </div>
    );
};
