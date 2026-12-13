import React from 'react';
import { SlidersHorizontal, RefreshCcw, Save, Brain, Eye } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { VorlageAbzeichen, VorlageKopierenKnopf, KiStatusEtikett, type KiStatus } from './VorlageGesperrt';
import { FloatingActions } from '@/components/ui/FloatingActions';
import { cn } from '@/lib/utils';
import { KorekiTooltip } from '@/components/ui/KorekiTooltip';
import { describeTemperature, TEMPERATURE_MINIMUM, TOP_P_DEFAULT } from '@/lib/ai/temperature-guidance';
import { ParameterSlider } from './ParameterSlider';

interface EditorProps {
    isCreatingNew: boolean;
    selectedProfile: string;
    isSystemSelected: boolean;
    kiStatus: KiStatus; // Liegen die angezeigten Werte mit dem verbundenen Modell in der gemessenen Konfiguration?
    isDirty: boolean;
    saving: boolean;
    newProfileName: string;
    setNewProfileName: (v: string) => void;
    onSaveToDB: () => void;
    onStartNew: (template?: any) => void;

    activeTab: 'correction' | 'vision';
    setActiveTab: (tab: 'correction' | 'vision') => void;

    // Parameters
    enableThinking: boolean;
    setEnableThinking: (v: boolean) => void;
    temperature: number;
    setTemperature: (v: number) => void;
    topP: number;
    setTopP: (v: number) => void;
    maxTokens: number;
    setMaxTokens: (v: number) => void;
    presencePenalty: number;
    setPresencePenalty: (v: number) => void;

    visionTemperature: number;
    setVisionTemperature: (v: number) => void;
    visionTopP: number;
    setVisionTopP: (v: number) => void;
    visionMaxTokens: number;
    setVisionMaxTokens: (v: number) => void;
    visionPresencePenalty: number;
    setVisionPresencePenalty: (v: number) => void;

    provider?: string; visionMinimum?: number;
    ollamaNumCtx: number;
    setOllamaNumCtx: (v: number) => void;
}

export const AiProfileEditor: React.FC<EditorProps> = ({
    isCreatingNew, selectedProfile, isSystemSelected, isDirty, saving, kiStatus,
    newProfileName, setNewProfileName, onSaveToDB, onStartNew,
    activeTab, setActiveTab,
    enableThinking, setEnableThinking,
    temperature, setTemperature,
    topP, setTopP,
    maxTokens, setMaxTokens,
    presencePenalty, setPresencePenalty,
    visionTemperature, setVisionTemperature,
    visionTopP, setVisionTopP,
    visionMaxTokens, setVisionMaxTokens,
    visionPresencePenalty, setVisionPresencePenalty,
    provider, visionMinimum = 0,
    ollamaNumCtx,
    setOllamaNumCtx
}) => {
    const istLokalerAnbieter = provider === 'ollama' || provider === 'openai-compatible'; // Nur lokale Modelle brauchen die Temperaturboeden

    return (
        <div className="flex-1 flex flex-col space-y-4 sm:space-y-6 overflow-y-auto p-4 sm:p-8">
            <div className="flex justify-between items-center gap-6">
                <div className="flex-1 space-y-2">
                    <label className="text-xs font-medium text-muted-foreground">
                        {isCreatingNew ? 'Name für neues KI-Profil' : 'Gewähltes KI-Profil'}
                    </label>
                    {isCreatingNew ? (
                        <Input
                            autoFocus value={newProfileName} onChange={e => setNewProfileName(e.target.value)}
                            placeholder="z.B. Kalt & Präzise" className="text-lg sm:text-xl font-bold border-primary/20 h-12 sm:h-14 rounded-xl sm:rounded-2xl"
                        />
                    ) : (
                        <h3 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-3 truncate">
                            {selectedProfile}
                            {isSystemSelected && <VorlageAbzeichen />}<KiStatusEtikett status={kiStatus} />
                        </h3>
                    )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {isDirty && !isCreatingNew && !isSystemSelected && (
                        <div className="flex items-center gap-2 text-warning px-2 hidden sm:flex">
                            <RefreshCcw size={14} />
                            <span className="text-xs font-medium">Ungespeichert</span>
                        </div>
                    )}
                    {isSystemSelected ? <VorlageKopierenKnopf onKopieren={() => onStartNew({ name: selectedProfile, temperature, topP, maxTokens, presencePenalty, enableThinking, visionTemperature, visionTopP, visionMaxTokens, visionPresencePenalty, ollamaNumCtx })} /> : (
                        <Button 
                            onClick={onSaveToDB} 
                            disabled={!isDirty || saving}
                            className="h-9 px-4 text-xs whitespace-nowrap font-medium rounded-full flex items-center gap-1.5 shadow-md transition-all border-0"
                        >
                            {saving ? (
                                <div className="animate-spin rounded-full h-3 w-3 border-2 border-primary-foreground border-t-transparent" />
                            ) : (
                                <Save size={14} />
                            )}
                            Speichern
                        </Button>
                    )}
                </div>
            </div>

            {/* Tabs Navigation */}
            <div className="flex bg-muted p-1 rounded-xl border border-border/50">
                <button
                    onClick={() => setActiveTab('correction')}
                    className={cn(
                        "flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-lg transition-all duration-200",
                        activeTab === 'correction'
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                    )}
                >
                    <Brain size={14} className={activeTab === 'correction' ? "text-primary" : "text-muted-foreground"} />
                    Korrektur &amp; Analyse
                </button>
                <button
                    onClick={() => setActiveTab('vision')}
                    className={cn(
                        "flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-lg transition-all duration-200",
                        activeTab === 'vision'
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                    )}
                >
                    <Eye size={14} className={activeTab === 'vision' ? "text-success" : "text-muted-foreground"} />
                    Texterkennung (Handschrift)
                </button>
            </div>

            {/* Sliders and Toggles form */}
            <div className="flex-1 flex flex-col space-y-6">
                <div className="flex justify-between items-center">
                    <label className="text-sm font-bold text-foreground flex items-center gap-2">
                        <SlidersHorizontal size={18} className="text-primary" /> Feineinstellung
                    </label>
                </div>

                <div className="space-y-6 overflow-y-auto pr-1">
                    {activeTab === 'correction' ? (
                        <>
                            {/* Toggle for Deep Reasoning */}
                            <div className="p-4 bg-primary/5 border border-primary/10 rounded-2xl space-y-2">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className={cn("p-1.5 rounded-lg transition-colors", enableThinking ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                                            <Brain size={14} />
                                        </div>
                                        <div>
                                            <p className="text-xs font-medium tracking-tight text-foreground">Gründlich nachdenken</p>
                                            <p className="text-xxs text-muted-foreground font-medium">Überlegt vor der Bewertung ausführlicher — genauer, aber langsamer</p>
                                        </div>
                                    </div>
                                    <button
                                        type="button" disabled={isSystemSelected}
                                        role="switch"
                                        aria-checked={enableThinking}
                                        onClick={() => {
                                            const nextVal = !enableThinking;
                                            setEnableThinking(nextVal);
                                            if (nextVal) {
                                                setTemperature(0.6);
                                                setTopP(0.95);
                                            } else {
                                                setTemperature(0.7);
                                                setTopP(0.8);
                                            }
                                        }}
                                        className={cn(
                                            "relative inline-flex h-5 w-10 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                                            enableThinking ? "bg-primary" : "bg-muted"
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out",
                                                enableThinking ? "translate-x-5" : "translate-x-0"
                                            )}
                                        />
                                    </button>
                                </div>
                            </div>

                            <ParameterSlider disabled={isSystemSelected}
                                label="Temperatur (Kreativität)"
                                tooltipTitle="Temperatur"
                                tooltipContent="Steuert die Kreativität des Modells. 0.0 ist maximal deterministisch (präzise). Höhere Werte erlauben kreativeres und abwechslungsreicheres Feedback."
                                value={temperature}
                                onChange={setTemperature}
                                min={istLokalerAnbieter ? String(TEMPERATURE_MINIMUM) : "0.0"}
                                max="2.0"
                                step="0.1"
                                decimals={1}
                                description={describeTemperature(temperature, 'correction')}
                                defaultHint={String(TEMPERATURE_MINIMUM)}
                            />

                            <ParameterSlider disabled={isSystemSelected}
                                label="Top P (Nucleus Sampling)"
                                tooltipTitle="Top P"
                                tooltipContent="Eingrenzung des Wortschatzes. 0.95 bedeutet, dass nur die obersten 95% der wahrscheinlichsten Wörter berücksichtigt werden, um Ausreißer zu vermeiden."
                                value={topP}
                                onChange={setTopP}
                                min="0.0"
                                max="1.0"
                                step="0.05"
                                decimals={2}
                                description="Beschränkt den Token-Auswahlpool"
                                defaultHint={String(TOP_P_DEFAULT)}
                            />

                            <ParameterSlider disabled={isSystemSelected}
                                label="Max Tokens (num_predict)"
                                tooltipTitle="Max Tokens"
                                tooltipContent="Die absolute Obergrenze für die Länge der KI-Generierung. Verhindert unendliche Textschleifen. System-Aktionen (z. B. Mapping) werden im Backend automatisch auf 8.192 gedeckelt, um Kontextüberläufe zu verhindern."
                                value={maxTokens}
                                onChange={setMaxTokens}
                                min="2048"
                                max="32768"
                                step="1024"
                                description="Maximale Länge des KI-Antworttexts"
                                defaultHint="32.768"
                            />

                            <ParameterSlider disabled={isSystemSelected}
                                label="Presence Penalty"
                                tooltipTitle="Presence Penalty"
                                tooltipContent="Bestraft die wiederholte Verwendung gleicher Wörter. Ein Wert von 0.0 ist empfohlen für mathematische Aufgaben und präzise Tabellen-Mappings, um Auslassungen von Aufgabenbezeichnern zu vermeiden."
                                value={presencePenalty}
                                onChange={setPresencePenalty}
                                min="-2.0"
                                max="2.0"
                                step="0.1"
                                decimals={1}
                                description="Bestraft Wortwiederholungen im Fließtext"
                                defaultHint="0.0"
                            />
                        </>
                    ) : (
                        <>
                            <ParameterSlider disabled={isSystemSelected}
                                label="Vision Temperatur"
                                tooltipTitle="Vision Temperatur"
                                tooltipContent="Steuert die Temperatur speziell für die Handschriften-Erkennung (OCR). Für Qwen 3.6, 3.8 und Qwen 4 ist 0 am besten. Andere lokale Modelle brauchen mindestens 0.4, sonst bleiben sie bei unklaren Schriftzeichen hängen."
                                value={visionTemperature}
                                onChange={setVisionTemperature}
                                min={visionMinimum.toFixed(1)}
                                max="2.0"
                                step="0.1"
                                decimals={1}
                                description={describeTemperature(visionTemperature, 'vision')}
                                defaultHint={visionMinimum.toFixed(1)}
                            />

                            <ParameterSlider disabled={isSystemSelected}
                                label="Vision Top P"
                                tooltipTitle="Vision Top P"
                                tooltipContent="Begrenzung des Wortschatzes bei der OCR. Hilft dem Vision-Modell, sich auf wahrscheinliche Zeichenkombinationen zu fokussieren."
                                value={visionTopP}
                                onChange={setVisionTopP}
                                min="0.0"
                                max="1.0"
                                step="0.05"
                                decimals={2}
                                description="Vokabularbegrenzung bei der Texterkennung"
                                defaultHint="0.80"
                            />

                            <ParameterSlider disabled={isSystemSelected}
                                label="Vision Max Tokens (num_predict)"
                                tooltipTitle="Vision Max Tokens"
                                tooltipContent="Die maximale Token-Länge für die OCR-Erkennung pro Seite. Standardmäßig auf 32.768 begrenzt."
                                value={visionMaxTokens}
                                onChange={setVisionMaxTokens}
                                min="1024"
                                max="32768"
                                step="1024"
                                description="Maximale Länge des extrahierten Texts"
                                defaultHint="16.000"
                            />

                            {provider !== 'ollama' && <ParameterSlider disabled={isSystemSelected}
                                label="Vision Presence Penalty"
                                tooltipTitle="Vision Presence Penalty"
                                tooltipContent="Bestrafung wiederholter Wörter beim OCR-Durchlauf. Empfohlener Standard ist 0.0."
                                value={visionPresencePenalty}
                                onChange={setVisionPresencePenalty}
                                min="-2.0"
                                max="2.0"
                                step="0.1"
                                decimals={1}
                                description="Steuert Wortwiederholungs-Bestrafung bei OCR"
                                defaultHint="0.0"
                            />}
                        </>
                    )}

                    {/* Kontext-Größe (num_ctx) - Desktop / Local Inference only */}
                    {provider === 'ollama' && (
                        <div className="pt-4 border-t border-border space-y-3">
                            <div className="flex justify-between items-center">
                                <div className="flex items-center gap-1">
                                    <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                                        Kontext-Größe
                                    </label>
                                    <KorekiTooltip 
                                        title="Kontext-Größe" 
                                        content="Wie viel Text das Modell in einem Durchgang verarbeiten kann: Aufgaben, Musterlösung, Schülerantwort und seine eigene Antwort zusammen. Automatisch wählt Koreki die Größe passend zur Arbeit. Ist sie zu klein, wird die Antwort abgeschnitten — Koreki weist dann darauf hin."
                                        buttonClassName="h-6 w-6"
                                        iconSize={14}
                                        align="left"
                                    />
                                </div>
                                <span className="text-xs font-mono font-bold bg-muted px-2 py-0.5 rounded-md text-foreground">
                                    {!ollamaNumCtx || ollamaNumCtx === 0 ? 'Automatisch' : `${ollamaNumCtx.toLocaleString()}`}
                                </span>
                            </div>

                            <div className="flex items-center gap-2 bg-muted border border-border p-2.5 rounded-xl hover:bg-foreground/5 transition-all cursor-pointer" onClick={() => { if (isSystemSelected) return;
                                if (ollamaNumCtx === 0) {
                                    setOllamaNumCtx(16384);
                                } else {
                                    setOllamaNumCtx(0);
                                }
                            }}>
                                <input
                                    type="checkbox" disabled={isSystemSelected}
                                    id="ollamaNumCtxAuto"
                                    checked={!ollamaNumCtx || ollamaNumCtx === 0}
                                    onChange={(e) => {
                                        setOllamaNumCtx(e.target.checked ? 0 : 16384);
                                    }}
                                    className="h-4 w-4 rounded border-border text-primary focus:ring-primary/30 transition-all cursor-pointer"
                                />
                                <div className="flex-1 cursor-pointer select-none">
                                    <label htmlFor="ollamaNumCtxAuto" className="text-xs font-bold text-foreground block cursor-pointer">
                                        Automatische Kontext-Skalierung (Empfohlen)
                                    </label>
                                    <span className="text-xxs text-muted-foreground block leading-tight">
                                        Skaliert das Kontextfenster dynamisch je nach Dokumenten- und Bildgröße, um Grafikspeicher (VRAM) zu sparen.
                                    </span>
                                </div>
                            </div>
                            
                            {ollamaNumCtx > 0 && (
                                <div className="flex gap-2 animate-fade-in">
                                    <select disabled={isSystemSelected}
                                        value={[8192, 16384, 32768, 65536].includes(ollamaNumCtx) ? ollamaNumCtx : 'custom'}
                                        onChange={e => {
                                            const val = e.target.value;
                                            if (val !== 'custom') {
                                                setOllamaNumCtx(Number(val));
                                            }
                                        }}
                                        className="rounded-xl border-2 border-border focus:border-primary/50 bg-card px-3 py-2 text-xs font-bold text-foreground outline-none transition-all"
                                    >
                                        <option value={8192}>8k (8192)</option>
                                        <option value={16384}>16k (16384)</option>
                                        <option value={32768}>32k (32768)</option>
                                        <option value={65536}>64k (65536)</option>
                                        <option value="custom">Benutzerdefiniert</option>
                                    </select>
                                    
                                    <Input disabled={isSystemSelected}
                                        type="number"
                                        placeholder="z.B. 16384"
                                        value={ollamaNumCtx || ''} 
                                        onChange={e => {
                                            const val = e.target.value ? Number(e.target.value) : 16384;
                                            setOllamaNumCtx(val);
                                        }}
                                        className="rounded-xl border-2 focus:border-primary/50 transition-all text-xs font-mono flex-1 h-9"
                                        min={2048}
                                        max={262144}
                                    />
                                </div>
                            )}
                            {ollamaNumCtx > 0 && (
                                <p className="text-xxs text-muted-foreground font-medium">
                                    Größere manuelle Werte ermöglichen die Verarbeitung extrem großer Dokumente, verbrauchen aber dauerhaft viel Grafikspeicher (VRAM).
                                </p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
