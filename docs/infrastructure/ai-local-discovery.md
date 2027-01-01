---
title: Lokale KI-Infrastruktur (AMDS & SSL-Fidelity)
status: stable
domain: infrastructure
security_classification: internal
---

# Lokale KI-Infrastruktur (Desktop & Community)

## Übersicht
Um die User Experience bei der Nutzung lokaler LLMs (Ollama) zu optimieren, implementiert Koreki ein System zur automatischen Modell-Erkennung und flexiblen SSL-Handhabung.

## Features

### 1. AMDS (Automatic Model Discovery & Selection)
Seit 01.01.2027 gilt: Korrigiert wird mit dem gewählten Modell oder gar nicht. Ein anderes Modell derselben Marke nimmt Koreki nie still.
- **In den Einstellungen** (`vorhandeneFassung`, `src/components/settings/ollama-vorschlaege.ts`): Liegt ein Vorschlag unter einem genaueren Tag oder unter `:latest`, übernimmt Koreki diesen Tag und zeigt ihn an („Geladen, in der Fassung …“). Eine andere Größe zählt als anderes Modell.
- **Beim Aufruf** (`findeModell`, `src/lib/ai/ollama-modell.ts`): genau dieser Name, ohne Tag auch `:latest`. Fehlt das Modell, endet der Aufruf vor der Bewertung mit einer Meldung für die Lehrkraft.
- **Nachladen**: direkt unter dem gewählten Modell, siehe [KI-Anbieter-Infrastruktur](../technical/ai-provider-infrastructure.md).

### 2. SSL-Fidelity (Self-Signed Certificates)
Für Enterprise-Umgebungen unterstützt die Desktop-App die Verbindung zu Ollama-Instanzen über HTTPS mit selbstsignierten Zertifikaten.
- **Failover-Strategie**: Bei SSL-Fehlern versucht das Backend automatisch eine Verbindung mit deaktivierter Zertifikatsprüfung.
- **Sicherheit**: Die Verbindung wird nur zugelassen, wenn der Nutzer die URL explizit konfiguriert hat. Ein Warnhinweis/Indikator im UI informiert über den Status.

## Technische Details

### Backend (Rust/Tauri)
- **Kommandos**: `ping_ollama_command`, `get_ollama_models_command`, `execute_ollama_command`.
- **Client**: Nutzung von `reqwest` mit `danger_accept_invalid_certs(true)` im Failover-Fall.

### Frontend (React)
- **Logik**: Zentralisiert in `src/lib/ai/ollama-logic.ts`.
- **UI-Komponenten**: `AiSetupModal.tsx` und `PrivacySection.tsx` nutzen die Discovery-Logik.

## Security Notes
- Selbstsignierte Zertifikate werden nur im Desktop-Modus automatisch akzeptiert.
- In der Community Edition ist eine manuelle Bestätigung im Browser erforderlich.

## Einrichtung durch Koreki Desktop (Windows)

Seite `src/pages/einrichtung.tsx`, Ablauf in `src/hooks/store/useEinrichtungStore.ts`, Schritte in `src/lib/ai/ki-einrichtung.ts`, Windows-Teil in `src-tauri/src/ki_einrichtung.rs`.

- **Wann:** beim ersten Start ohne gewählten Anbieter, später über **Einrichten** in den Einstellungen.
- **Grafikkarte:** eigener Speicher der größten NVIDIA- oder AMD-Karte (DXGI). Unter 22 GiB warnt Koreki, sperrt aber nicht. Liegt das Modell nach dem Test nicht ganz auf der Karte (`/api/ps`), steht das auf der letzten Seite.
- **Ollama:** nur von `ollama.com`, mit Fortsetzung nach einem Abbruch. Ausgeführt wird die Datei nur, wenn ihre Windows-Signatur gültig ist **und** von Ollama Inc. stammt; sonst wird sie gelöscht. Ein vorhandenes Ollama wird gestartet, nie verändert.
- **Übernommen** wird die Einstellung erst nach dem bestandenen Aufruf der Beispielzeile. Ein abgebrochener Lauf beginnt beim nächsten Start wieder auf dieser Seite und überspringt, was schon da ist.
- **Linux:** Die Seite zeigt den Befehl. Auf einem anderen Rechner installiert Koreki nie etwas.
