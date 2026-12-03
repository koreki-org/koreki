import { TEMPERATURE_MINIMUM, TOP_P_DEFAULT, visionTemperaturUntergrenze } from '@/lib/ai/temperature-guidance';
import { aktivesModell } from '@/lib/ai/gepruefte-konfiguration';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { GRUNDWERTE, standardVorlage, modellAnzeige, STANDARD_VORLAGE_ID } from '@/lib/ai/ki-vorlagen';
import { AppSettings, AiProfile } from '@/types';
import { isDesktopTarget } from '@/lib/env-context';
import { apiClient } from '@/lib/api-client';
import { isSameName, nameTakenMessage, resolveProfileRef } from '@/lib/services/profile-naming';
import { askConfirmation, confirmOverwrite } from '@/lib/confirm-dialog';
import { createProfileStore } from '@/lib/services/profile-store';
import { toErrorMessage } from '@/lib/error-message';
import { meldeErfolg, meldeFehler, meldeHinweis } from '@/lib/notify';

/** Ablage der KI-Profile — Desktop wie Server, siehe profile-store. */
const aiProfileStore = createProfileStore<AiProfile>({
    speicherSchluessel: 'koreki_local_ai_profiles',
    endpunkt: '/api/user/ai-profiles',
    idPraefix: 'local-ai'
});

/**
 * Standard default AI model profile values.
 */
export const STANDARD_AI_PROFILE: AiProfile & { isSystem: boolean } = {
    id: STANDARD_VORLAGE_ID,
    name: 'Standard',
    ...GRUNDWERTE,
    isSystem: true
};

// „Logik & Mathe“ (system-math) entfiel am 03.12.2026: nie gemessen, und Mathe
// regeln die MINT-Skills. Wer sie aktiv hatte, landet auf Standard (useAiGovernance).

/**
 * Unified state hook for saving and loading custom AI parameters.
 * Seamlessly manages LocalStorage for Desktop/Offline/Local-Dev and Postgres SQL DB for SaaS modes.
 * Detects local instance status dynamically from api-controller data structures.
 */
export const useAiProfiles = (
    settings: AppSettings,
    onSave: (newSettings: AppSettings, profileName?: string, profileId?: string) => void,
    onClose: () => void,
    currentProfileId: string = 'system-standard'
) => {
    const [profiles, setProfiles] = useState<AiProfile[]>([]);
    /** 🏮 Identitaet ueber die Kennung — Begruendung siehe useSkillProfiles. */
    const [selectedProfileId, setSelectedProfileId] = useState<string>('');
    const [isCreatingNew, setIsCreatingNew] = useState(false);
    const [newProfileName, setNewProfileName] = useState('');
    const [saving, setSaving] = useState(false);
    
    const [showEditorMobile, setShowEditorMobile] = useState(false);
    const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
    const [editingName, setEditingName] = useState('');

    // Active tuning slider properties
    const [temperature, setTemperature] = useState(settings.temperature ?? TEMPERATURE_MINIMUM);
    const [topP, setTopP] = useState(settings.topP ?? TOP_P_DEFAULT);
    const [maxTokens, setMaxTokensState] = useState(settings.maxTokens ?? 32768);
    const [presencePenalty, setPresencePenalty] = useState(settings.presencePenalty ?? 0.0);
    const [enableThinking, setEnableThinking] = useState(settings.enableThinking ?? true);

    const [visionTemperature, setVisionTemperature] = useState(settings.visionTemperature ?? 0.0);
    const [visionTopP, setVisionTopP] = useState(settings.visionTopP ?? 0.8);
    const [visionMaxTokens, setVisionMaxTokensState] = useState(settings.visionMaxTokens ?? 32768);
    const [visionPresencePenalty, setVisionPresencePenalty] = useState(settings.visionPresencePenalty ?? 0.0);
    
    const [ollamaNumCtx, setOllamaNumCtxState] = useState(settings.ollamaNumCtx ?? 0);
    /** Woraus ein neues Profil kopiert wurde, z. B. „Standard · Qwen 3.8“ — Anzeige in der Liste. */
    const [herkunft, setHerkunft] = useState<string | undefined>(undefined);

    const setMaxTokens = (val: number) => {
        setMaxTokensState(val);
        if (ollamaNumCtx > 0 && ollamaNumCtx < val + 4000) {
            setOllamaNumCtxState(val + 4000);
        }
    };

    const setVisionMaxTokens = (val: number) => {
        setVisionMaxTokensState(val);
        if (ollamaNumCtx > 0 && ollamaNumCtx < val + 4000) {
            setOllamaNumCtxState(val + 4000);
        }
    };

    const setOllamaNumCtx = (val: number) => {
        setOllamaNumCtxState(val);
        if (val > 0) {
            if (val < maxTokens + 4000) {
                setMaxTokensState(Math.max(2000, val - 4000));
            }
            if (val < visionMaxTokens + 4000) {
                setVisionMaxTokensState(Math.max(1000, val - 4000));
            }
        }
    };

    const selectedProfileData = profiles.find(p => p.id === selectedProfileId);
    /** Reine Anzeige. */
    const selectedProfile = selectedProfileData?.name || '';
    const isSystemSelected = !!selectedProfileData?.isSystem;

    const isLocal = isDesktopTarget();
    const { provider, ollamaModel, openaiModel, model } = settings;
    const vorlage = useMemo(() => standardVorlage({ provider, ollamaModel, openaiModel, model }), [provider, ollamaModel, openaiModel, model]);

    // Compare current state parameters to loaded baseline to detect unsaved changes
    const isDirty = (() => {
        const base = selectedProfileData || vorlage;
        return (
            temperature !== base.temperature ||
            topP !== base.topP ||
            maxTokens !== base.maxTokens ||
            presencePenalty !== base.presencePenalty ||
            enableThinking !== base.enableThinking ||
            visionTemperature !== base.visionTemperature ||
            visionTopP !== base.visionTopP ||
            visionMaxTokens !== base.visionMaxTokens ||
            visionPresencePenalty !== base.visionPresencePenalty ||
            ollamaNumCtx !== (base.ollamaNumCtx ?? 0)
        );
    })();

    const fetchProfiles = useCallback(async () => {
        if (isLocal) {
            const stored = localStorage.getItem('koreki_local_ai_profiles');
            let customProfiles = [];
            if (stored) {
                try { customProfiles = JSON.parse(stored); } catch(e) {}
            }
            const allProfiles = [vorlage, ...customProfiles];
            setProfiles(allProfiles);
            return;
        }

        try {
            const res = await apiClient.get('/api/user/ai-profiles');
            if (res.ok) {
                const data = await res.json();
                
                if (Array.isArray(data)) {
                    setProfiles([vorlage, ...data]);
                } else {
                    setProfiles([vorlage]);
                }
            }
        } catch (err) {
            console.error("Fehler beim Laden der KI-Profile", err);
        }
    }, [isLocal, vorlage]);

    useEffect(() => {
        fetchProfiles();
    }, [fetchProfiles]);

    const hasHydratedRef = useRef(false);

    // Initial Hydration matching settings.activeAiProfileId
    useEffect(() => {
        if (profiles.length > 0 && !hasHydratedRef.current) {
            const found = resolveProfileRef<AiProfile>(profiles, settings.activeAiProfileId || currentProfileId)
                ?? profiles.find(p => p.id === STANDARD_VORLAGE_ID);
            if (found) {
                setSelectedProfileId(found.id);
                setTemperature(found.temperature);
                setTopP(found.topP);
                setMaxTokensState(found.maxTokens);
                setPresencePenalty(found.presencePenalty);
                setEnableThinking(found.enableThinking);
                setVisionTemperature(found.visionTemperature);
                setVisionTopP(found.visionTopP);
                setVisionMaxTokensState(found.visionMaxTokens);
                setVisionPresencePenalty(found.visionPresencePenalty);
                setOllamaNumCtxState(found.ollamaNumCtx ?? 0);
            }
            hasHydratedRef.current = true;
        }
    }, [profiles, settings.activeAiProfileId, currentProfileId]);

    const handleSelectProfile = (profile: AiProfile) => {
        setIsCreatingNew(false);
        setSelectedProfileId(profile.id);

        setTemperature(profile.temperature);
        setTopP(profile.topP);
        setMaxTokensState(profile.maxTokens);
        setPresencePenalty(profile.presencePenalty);
        setEnableThinking(profile.enableThinking);

        setVisionTemperature(profile.visionTemperature);
        setVisionTopP(profile.visionTopP);
        setVisionMaxTokensState(profile.visionMaxTokens);
        setVisionPresencePenalty(profile.visionPresencePenalty);
        setOllamaNumCtxState(profile.ollamaNumCtx ?? 0);
        setShowEditorMobile(true);
    };

    const handleStartNew = (template?: Partial<AiProfile>) => {
        setIsCreatingNew(true);
        setSelectedProfileId('');

        if (template) {
            setNewProfileName(`Kopie von ${template.name}`);
            setHerkunft(template.isSystem ? `${template.name} · ${modellAnzeige(settings)}` : (template.herkunft ?? undefined));
            setTemperature(template.temperature ?? TEMPERATURE_MINIMUM);
            setTopP(template.topP ?? TOP_P_DEFAULT);
            setMaxTokensState(template.maxTokens ?? 32768);
            setPresencePenalty(template.presencePenalty ?? 0.0);
            setEnableThinking(template.enableThinking ?? true);

            setVisionTemperature(template.visionTemperature ?? 0.0);
            setVisionTopP(template.visionTopP ?? 0.8);
            setVisionMaxTokensState(template.visionMaxTokens ?? 32768);
            setVisionPresencePenalty(template.visionPresencePenalty ?? 0.0);
            setOllamaNumCtxState(template.ollamaNumCtx ?? 0);
        } else {
            setNewProfileName('');
            setHerkunft(undefined);
            // Reset settings to default values for a clean start
            setTemperature(TEMPERATURE_MINIMUM);
            setTopP(TOP_P_DEFAULT);
            setMaxTokensState(32768);
            setPresencePenalty(0.0);
            setEnableThinking(true);

            setVisionTemperature(0.0);
            setVisionTopP(0.8);
            setVisionMaxTokensState(32768);
            setVisionPresencePenalty(0.0);
            setOllamaNumCtxState(0);
        }
        setShowEditorMobile(true);
    };

    const handleSaveProfile = async () => {
        // Beim Bearbeiten entscheidet die Kennung, nicht der Name.
        let zielId = isCreatingNew ? '' : selectedProfileId;
        const nameToSave = isCreatingNew ? newProfileName.trim() : (selectedProfileData?.name || '');
        if (!nameToSave) {
            meldeHinweis("Bitte gib einen Namen für das KI-Profil ein.");
            return;
        }

        // Dieselbe Regel wie bei Skill-Sets und Experten-Profilen. Sie fehlte
        // hier: In SaaS und Community endete das Anlegen unter vergebenem Namen
        // in der Eindeutigkeits-Sperre der Datenbank, im Desktop-Modus entstand
        // ungefragt eine namensgleiche Dublette.
        if (isCreatingNew) {
            if (profiles.some(p => p.isSystem && isSameName(p.name, nameToSave))) {
                meldeHinweis('Dieser Name gehört zu einer System-Vorlage. Bitte wähle einen anderen Namen.');
                return;
            }

            const belegt = profiles.find(p => !p.isSystem && isSameName(p.name, nameToSave));
            if (belegt) {
                if (!(await confirmOverwrite('KI-Profil', nameToSave))) return;
                // Zugesagtes Überschreiben trifft den bestehenden Datensatz, statt einen zweiten daneben zu legen.
                zielId = belegt.id;
            }
        }

        setSaving(true);

        const payload = {
            id: zielId || undefined,
            name: nameToSave,
            temperature,
            topP,
            maxTokens,
            presencePenalty,
            enableThinking,
            visionTemperature,
            visionTopP,
            visionMaxTokens,
            visionPresencePenalty,
            ollamaNumCtx,
            herkunft: isCreatingNew ? herkunft : selectedProfileData?.herkunft
        };

        if (isLocal) {
            const stored = localStorage.getItem('koreki_local_ai_profiles');
            let customProfiles: AiProfile[] = [];
            if (stored) {
                try { customProfiles = JSON.parse(stored); } catch(e) {}
            }

            // Ueber die Kennung statt ueber den Namen — ein gleichnamiges Profil
            // kann das bearbeitete nicht mehr verdraengen. `zielId` ist gesetzt,
            // wenn ein bestehendes Profil bearbeitet ODER sein Ueberschreiben
            // zugesagt wurde.
            const existingIdx = zielId ? customProfiles.findIndex(p => p.id === zielId) : -1;

            let gespeicherteId = zielId;
            if (existingIdx >= 0) {
                customProfiles[existingIdx] = {
                    ...customProfiles[existingIdx],
                    ...payload,
                    // Die Kennung des bestehenden Eintrags gewinnt. `payload.id`
                    // ist `zielId || undefined` — ein `undefined` im Spread
                    // wuerde sie ueberschreiben und das Profil unauffindbar
                    // machen. Heute kann das nicht passieren (dieser Zweig wird
                    // nur mit gesetztem `zielId` erreicht), aber die Sicherheit
                    // haengt dann an zwei Zeilen Abstand statt an einer Zusage.
                    id: customProfiles[existingIdx].id,
                    name: nameToSave
                };
            } else {
                gespeicherteId = `local-ai-${Date.now()}`;
                customProfiles.push({
                    ...payload,
                    id: gespeicherteId,
                    name: nameToSave,
                    isSystem: false
                });
            }

            localStorage.setItem('koreki_local_ai_profiles', JSON.stringify(customProfiles));
            setIsCreatingNew(false);
            setNewProfileName('');
            setSelectedProfileId(gespeicherteId);
            await fetchProfiles();
            meldeErfolg("KI-Profil erfolgreich lokal gespeichert!");
            setSaving(false);
            return;
        }

        try {
            const res = await apiClient.post('/api/user/ai-profiles', payload);
            const data = await res.json();

            if (res.ok) {
                setSelectedProfileId(data.id);
                await fetchProfiles();
                setIsCreatingNew(false);
                setNewProfileName('');
                meldeErfolg("KI-Profil erfolgreich gespeichert!");
            } else {
                meldeFehler(`Fehler: ${data.message || 'Speichern fehlgeschlagen'}`);
            }
        } catch (err) {
            console.error("Save AI Profile Error:", err);
            meldeFehler("Speichern fehlgeschlagen. Bitte Internetverbindung prüfen.");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteProfile = async (id: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        const profile = profiles.find(p => p.id === id);
        if (profile?.isSystem) return;
        if (!(await askConfirmation({ title: 'KI-Profil löschen', message: 'Dieses KI-Profil wirklich dauerhaft löschen?' }))) return;

        try {
            await aiProfileStore.loesche(id);
            await fetchProfiles();
            if (selectedProfileData?.id === id) {
                handleSelectProfile(vorlage);
            }
        } catch (err) {
            meldeFehler(toErrorMessage(err, 'Löschen fehlgeschlagen.'));
        }
    };

    const handleConfirmRename = async () => {
        if (!editingName.trim() || !editingProfileId) {
            setEditingProfileId(null);
            return;
        }

        try {
            const erfolgreich = await aiProfileStore.benenneUm(editingProfileId, editingName);
            if (!erfolgreich) {
                meldeHinweis(nameTakenMessage('KI-Profil'));
                return;
            }

            // Die Auswahl haengt an der Kennung — kein Nachziehen noetig.
            await fetchProfiles();
            setEditingProfileId(null);
        } catch (err) {
            meldeFehler(toErrorMessage(err, 'Fehler beim Umbenennen'));
        }
    };


    const handleApplyToSession = () => {
        const profile = selectedProfileData;
        onSave({
            ...settings,
            temperature,
            topP,
            maxTokens,
            presencePenalty,
            enableThinking,
            visionTemperature,
            visionTopP,
            visionMaxTokens,
            visionPresencePenalty,
            ollamaNumCtx,
            activeAiProfileId: !profile || profile.id === 'system-standard' ? undefined : profile.id
        }, selectedProfile, profile?.id || 'system-standard');
        onClose();
    };

    useEffect(() => {
        // Untergrenze gegen Wiederholungsschleifen; nach oben bleibt alles frei.
        const lokal = settings.provider === 'ollama' || settings.provider === 'openai-compatible';
        if (lokal && temperature < TEMPERATURE_MINIMUM) setTemperature(TEMPERATURE_MINIMUM);
        setVisionTemperature(v => Math.max(v, visionTemperaturUntergrenze(settings.provider, aktivesModell(settings))));
    }, [settings, temperature, visionTemperature]);

    return {
        profiles,
        /** Kennung des gewaehlten KI-Profils — die Identitaet. */
        selectedProfileId,
        /** Name des gewaehlten KI-Profils — reine Anzeige. */
        selectedProfile,
        selectedProfileData,
        isSystemSelected,
        isCreatingNew,
        setIsCreatingNew,
        newProfileName,
        setNewProfileName,
        saving,
        isDirty,
        
        showEditorMobile,
        setShowEditorMobile,
        editingProfileId,
        setEditingProfileId,
        editingName,
        setEditingName,

        temperature, setTemperature,
        topP, setTopP,
        maxTokens, setMaxTokens,
        presencePenalty, setPresencePenalty,
        enableThinking, setEnableThinking,
        
        visionTemperature, setVisionTemperature,
        visionTopP, setVisionTopP,
        visionMaxTokens, setVisionMaxTokens,
        visionPresencePenalty, setVisionPresencePenalty,
        
        ollamaNumCtx, setOllamaNumCtx,

        handleSelectProfile,
        handleStartNew,
        handleSaveProfile,
        handleDeleteProfile,
        handleConfirmRename,
        handleApplyToSession
    };
};
