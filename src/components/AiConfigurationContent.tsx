import React from 'react';
import { Button } from './ui/Button';
import { AppSettings } from '@/types';
import { denkschrittAktiv } from '@/lib/ai/temperature-guidance';
import { UnifiedAiConfig } from './settings/UnifiedAiConfig';
import { EMPFOHLENES_OLLAMA_MODELL } from './settings/ollama-vorschlaege';

interface AiConfigurationContentProps {
    initialSettings: Partial<AppSettings>;
    onSaveOllama: (url: string, model: string) => void;
    onSaveMistral: (key: string) => void;
    onSaveCustom?: (url: string, key: string, model: string, thinking: boolean) => void;
    isInline?: boolean;
    /** Die Einrichtungsseite bietet Ollama als eigenen Weg an. */
    ohneOllama?: boolean;
}

const AiConfigurationContent: React.FC<AiConfigurationContentProps> = ({ 
    initialSettings, onSaveOllama, onSaveMistral, onSaveCustom, isInline = false, ohneOllama
}) => {
    const [settings, setSettings] = React.useState<Partial<AppSettings>>(initialSettings);

    const handleSave = (updates: Partial<AppSettings>) => {
        const newSettings = { ...settings, ...updates };
        setSettings(newSettings);
    };

    const applyConfiguration = () => {
        if (settings.provider === 'ollama') {
            onSaveOllama(settings.ollamaUrl || 'http://127.0.0.1:11434', settings.ollamaModel || EMPFOHLENES_OLLAMA_MODELL);
        } else if (settings.provider === 'mistral') {
            onSaveMistral(settings.mistralKey || '');
        } else if (settings.provider === 'openai-compatible') {
            if (onSaveCustom) {
                onSaveCustom(
                    settings.openaiUrl || '', 
                    settings.openaiKey || '', 
                    settings.openaiModel || '', 
                    denkschrittAktiv(settings.enableThinking)
                );
            } else {
                // Fallback for generic save
                onSaveMistral(settings.openaiKey || ''); 
            }
        }
    };

    const containerClasses = isInline 
        ? "bg-muted/50 p-5 rounded-2xl border border-border animate-fade-in" 
        : "space-y-6 animate-fade-in";

    return (
        <div className={containerClasses}>
            <UnifiedAiConfig 
                settings={settings}
                onSave={handleSave}
                mode="USER_SETUP"
                ohneOllama={ohneOllama}
            />

            <div className="pt-4">
                <Button 
                    onClick={applyConfiguration} 
                    className="w-full rounded-2xl font-bold h-14 text-sm shadow-xl transition-all active:scale-[0.98]"
                >
                    Konfiguration anwenden
                </Button>
            </div>
        </div>
    );
};

export default AiConfigurationContent;
