---
title: "Prompt Architecture V2: Modular Identity & Skill Library"
description: "Migration der hardcodeten Expert-Profiles und Skills in ein einheitliches, Markdown-basiertes Library-System."
author: "@principal_architect"
date: "2026-05-14"
last_updated: "2026-11-27"
status: "Draft"
domain: "technical"
security_classification: "Internal"
---

# Prompt Architecture V2: Modular Identity & Skill Library

## 1. Executive Summary & Kontext
> [!NOTE]
> **Zusammenfassung:** Dieses Dokument beschreibt den Übergang von hart im Code definierten AI-Profilen und Skills zu einem modularen Dateisystem im `src/prompts` Verzeichnis. 
> **Zielgruppe:** @principal_architect, @ui_expert, @product_manager

Bisher waren die pädagogischen Experten-Profile und die modularen Korrektur-Skills über TypeScript-Konstanten (`standard-profiles.ts`, `standard-skills.ts`) definiert. Dies erschwerte die Wartung durch Nicht-Entwickler und widersprach der Koreki-Philosophie der klaren Trennung von Prozess-Logik und pädagogischem Content. Die V2-Architektur vereinheitlicht alle Textbausteine unter dem Dach von Markdown (`.md`) mit YAML-Frontmatter.

---

## 2. Architektur & Systemdesign

Das neue System trennt messerscharf zwischen der **Engine** (wie wird verarbeitet) und dem **Content** (was wird instruiert).

### 2.1 Ordnerstruktur
Welche Vorlage wann geladen wird, steht vollständig in der Landkarte [`src/prompts/README.md`](../../src/prompts/README.md) (Wächter: `tests/unit/prompt-landkarte.test.ts`). Grob:

```text
src/prompts/
├── README.md                    # Landkarte: jede Vorlage, Schicht, Inhalt
├── core/
│   ├── default/                 # Basis-Prompts je Schritt (Korrektur, Bilderkennung, Zuordnung …)
│   │   ├── correction/
│   │   │   ├── rechenaufgaben.md  # Alle Regeln für Rechenaufgaben, einmal pro Prompt (s. 2.5)
│   │   │   └── nebenwege/         # Rechengraph und Rechenaufgaben ohne Kriterien
│   │   └── bausteine/           # Regeln, die in mehreren Prompts gelten (s. 2.3)
│   └── specialized/             # Modell-spezifische Zusätze (Gemma)
├── expert-profiles/             # Die pädagogischen Profile (Wer)
└── skills/                      # Abschaltbare Korrektur-Regeln (Kulanz/Strenge)
```

### 2.2 Datenfluss (Runtime Injection)
```mermaid
graph TD
    A[UI Selector: Identity/Skill] --> B[PromptBuilder]
    C[core/default/system.md] --> B
    D[identities/*.md] --> B
    E[skills/*.md] --> B
    B --> F[Final Prompt Assembly]
    F --> G[LLM Provider]
```

### 2.3 Bausteine (seit 16.11.2026)
Eine Regel, die in mehreren Prompts gelten muss, steht genau einmal unter `core/default/bausteine/<name>.md`. Eine Vorlage bindet sie mit der Zeile `{{baustein:<name>}}` ein; `mitBausteinen` (`src/lib/ai/prompt-bausteine.ts`) setzt den Inhalt beim Zusammenbau ein. Das Modell sieht weiterhin einen einzigen Prompt.

Anlass war die Formel-Regel (`formeln.md`): Sie stand nur im Prompt der Musterlösung, nicht in der Zuordnung der Schülerarbeiten. Formeln ohne `$` stellt die Oberfläche als Rohtext dar. Im selben Zug wurde die Tabellen-Regel (`tabellen.md`) zum Baustein; sie stand wortgleich in beiden Prompts, nur ohne etwas, das sie zusammenhält.

| Baustein | Eingebunden in |
| :--- | :--- |
| `formeln` | `analyze-and-clean`, `analyze-and-map` |
| `tabellen` | `analyze-and-clean`, `analyze-and-map` |

Welche Vorlage welchen Baustein tragen muss, legt `tests/unit/prompt-baustein-governance.test.ts` fest (Liste `PFLICHT`). Der Test prüft auch, dass jede Vorlage mit Platzhalter dort samt ihrem Aufbau eingetragen ist — sonst stünde der Platzhalter wörtlich im Prompt.

Abgrenzung zu `core/default/eintragungen/`: Jene Regeln hängt `mitZeichenRegel` nur an, wenn der Text eine Zeichnung enthält. Ein Baustein steht immer da, an der Stelle, die die Vorlage bestimmt.

### 2.4 Der Code setzt Tatsachen ein, Anweisungen stehen in Vorlagen (seit 27.11.2026)
Die Trennung aus 2. galt bis hierhin nur für den Ordner `src/prompts/`. Im Code standen weiter Anweisungen an das Modell, darunter Bewertungsregeln. Eine davon („Formeln sind als ERFÜLLT zu werten, wenn die mathematische Struktur stimmt“) hing seit dem 13.07.2026 an jedem Formel-Kriterium und überstimmte die Formel-Regel des Skills. Sie fiel erst am 27.11.2026 auf, beim Mitschnitt des Denkwegs von qwen3.8.

Seitdem gelten zwei Wächter:

| Wächter | Was er prüft |
| :--- | :--- |
| `tests/unit/prompt-abbild.test.ts` | Der fertige Prompt für 22 feste Fälle liegt als Text unter `tests/fixtures/prompt-abbild/`. Jede Änderung, gleich woher, schlägt fehl, bis das Abbild mit `npm run test:prompt-abbild:erneuern` bewusst erneuert wird. Der Unterschied in den Dateien ist die Prompt-Änderung. |
| `tests/unit/prompt-text-im-code-governance.test.ts` | Texte im Code, die sich mit einem Imperativ oder Verstärker an das Modell richten. Altfälle sind je Datei eingefroren und dürfen nur weniger werden. Ausnahmen (Werkzeugbeschreibungen, Demo-Daten) stehen einzeln mit `// PROMPT-AUSNAHME: <Grund>` in der Datei. |

Ein dritter Wächter, `tests/unit/prompt-landkarte.test.ts`, hält die Landkarte `src/prompts/README.md` vollständig und meldet Vorlagen, die der Code nicht lädt.

Vorbild sind Hermes Agent („prompt surface“) und OpenClaw („prompt snapshots“). Beide legen den fertigen Prompt ebenfalls als Abbild ins Repo und prüfen ihn in CI. Prompt-Datenbanken mit Laufzeit-Änderung (Langfuse u. a.) passen nicht: Koreki läuft auf dem Schulrechner, und jede Prompt-Fassung muss in git nachvollziehbar sein.

### 2.5 Rechenaufgaben: eine Regel, ein Ort (seit 27.11.2026)
Die Regeln für Rechenaufgaben standen bis dahin in vier Dateien (Engine-Anweisung, Kriterien-Kopf, Rückgabe-Satz, Notizzettel-Skill) und hingen an JEDER Rechenaufgabe. Bei vielen Rechenaufgaben stand dieselbe Anweisung entsprechend oft im Prompt und machte mehr als die Hälfte davon aus. „Summe exakt“, „Sandbox-Befunde bindend“ und „Notizzettel vor Punkten“ standen je drei- bis viermal da.

Seitdem:

| Was | Wo |
| :--- | :--- |
| Tatsachen je Aufgabe (Kriterien, Sandbox-Befund, „Von dir zu beurteilen“) | `src/lib/ai/engine-report.ts` |
| Regeln, die immer gelten (bindend, Erwartungshorizont, Formel-Definition, Zielgrößen-Isolation, 0 oder voll, Notizzettel, Summe) | `correction/rechenaufgaben.md`, einmal pro Prompt |
| Kulanz und Strenge (Folgefehler, Formelstrenge, Einsetzen und Einheiten) | je ein Skill unter `skills/` |
| Rechengraph und Rechenaufgaben ohne Kriterien | `correction/nebenwege/` |

Die Regeln stehen einmal VOR den Kriterienlisten. Gemessen am 28.11.2026 mit qwen3.8 an ganzen Arbeiten: Einmal am Ende kippten Formel-Urteile häufiger als vorn. Hinter jeder Liste wiederholt war ein Grenzfall stabiler, das kostete aber mehr als die Hälfte des Prompts.

Der Skill „Kriterien-Dokumentation & Punkt-Addition“ (`skill-math-scratchpad`) ist dabei entfallen: Er war nicht abschaltbar — sein Notizen-Format liest der Code aus — und wiederholte Kern-Regeln. Gespeicherte Profile, die ihn noch nennen, laufen weiter; eine unbekannte Kennung wird beim Prompt-Aufbau übergangen.

---

## 3. Implementierung & Nutzung

### 3.1 Dateiformat (KPC - Koreki Prompt Catalog)
Jede Datei in `identities/` oder `skills/` nutzt YAML-Frontmatter für Metadaten.

```markdown
---
id: "skill-consecutive-errors"
name: "Folgefehler-Tracking"
category: "math-science"
description: "Pädagogisch kulante Bewertung von Folgefehlern."
---
FOLGEFEHLER-REGEL (MATHEMATISCH-LOGISCH):
- Wenn der Schüler in einem Rechenschritt einen Rechen- oder Übertragungsfehler macht (Primärfehler), ziehe für DIESEN Schritt Punkte gemäß der Vorgabe ab.
- Wenn der Schüler alle darauffolgenden Rechenschritte basierend auf diesem falschen Zwischenergebnis mathematisch, methodisch und logisch absolut korrekt durchführt, darfst du für diese Folgeschritte KEINE weiteren Punkte abziehen!
```

### 3.2 Der PromptRegistry Loader
Ein zentraler Service liest diese Dateien ein und stellt sie typsicher zur Verfügung. Im **PURE Mode** (Desktop) werden diese Dateien über Webpack-Assets direkt in das Client-Bundle kompiliert, um volle Offline-Fähigkeit zu gewährleisten.

---

## 4. Security & Compliance (Mandatory for Industrial Grade)
> [!IMPORTANT]
> Die Umstellung verbessert die Security, da Prompt-Injection-Gefahren durch eine klare Trennung von System-Anweisungen und variablen Inhalten (User-Input) besser kontrolliert werden können.

* **Datenverarbeitung:** Es werden keine personenbezogenen Daten in den Prompts gespeichert. Alle Identitäten sind rein funktionale pädagogische Profile.
* **Authentifizierung/Autorisierung:** System-Identitäten sind schreibgeschützt. User-spezifische Erweiterungen erfolgen über die Datenbank und werden zur Laufzeit mit der Library gemergt.
* **Audit-Logs:** Änderungen an der Prompt-Library werden über Git-History lückenlos protokolliert.

---

## 5. Testing & Referenzen
* **Abwärtskompatibilität:** Bestehende User-Einstellungen (IDs in DB/LocalStorage) müssen auf die neuen IDs im Frontmatter gemappt werden.
* **Validierung:** Ein neuer Unit-Test stellt sicher, dass alle `.md` Dateien im Katalog valides Frontmatter besitzen und keine kritischen Platzhalter fehlen.
* **Referenzen:** [OpenClaw Architecture Concepts](https://github.com/openclaw/openclaw)
