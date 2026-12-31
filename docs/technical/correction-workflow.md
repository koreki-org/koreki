---
title: "Korrektur-Workflow (Technical Lifecycle)"
description: "Technisches Architektur-Dokument: Korrektur-Workflow (Technical Lifecycle)"
author: "@principal_architect"
date: "2026-04-06"
last_updated: "2026-12-29"
status: "Approved"
domain: "technical"
security_classification: "Public"
---

# Korrektur-Workflow (Technical Lifecycle)

## 1. Executive Summary & Kontext

Diese Dokumentation beschreibt den präzisen technischen Ablauf einer Korrektur in Koreki. Das System folgt einer **Blueprint-First Architektur**, bei der die Musterlösung die strukturelle Basis für alle folgenden Analysen bildet.

**Update (Unified AI Bridge):** Alle KI-Anfragen werden nun über eine isomorphe Bridge (`mistral-provider.ts`) geschleust, um absolute Identität der Logik zwischen **STANDARD** und **PURE** Modus zu garantieren.

---

## 2. Übersicht des Gesamtprozesses

Der Workflow nutzt die **Mistral Bridge** als zentralen Hub für Prompts, Modell-Tiers und JSON-Parsing.

```mermaid
sequenceDiagram
    participant U as Nutzer (Lehrkraft)
    participant B as Browser (Frontend)
    participant BR as Mistral Bridge (Isomorph)
    participant K as Koreki API (Backend)
    participant M as Mistral AI (API)

    Note over U, M: PHASE: INITIALISIERUNG (Musterlösung)
    U->>B: Upload Musterlösung
    B->>BR: Action: 'clean-and-analyze'
    alt STANDARD Mode
        BR->>K: Proxy Request
        K->>M: API Call (Server-Key)
    else PURE Mode
        BR->>M: Direct Fetch (User-Key)
    end
    M-->>BR: Roh-JSON
    BR->>BR: Regex-Sanitization & Check
    BR-->>B: Blueprint (TasksLayout)

    Note over U, M: PHASE: KORREKTUR-BATCH
    U->>B: Start Batch (Schülerabgaben)
    B->>BR: Action: 'correction' (pro Schüler)
    alt STANDARD Mode
        BR->>K: Proxy Request (/api/ai-correct)
        K->>M: API Call (mistral-large)
    else PURE Mode
        BR->>M: Direct Fetch (mistral-large)
    end
    M-->>BR: Feedback & Punkte
    BR->>BR: Task-Mapping & Calculation
    BR-->>B: Fertige Korrektur
```

---

## 3. Die Unified AI Bridge (Isomorphic Core)

Die `MistralBridge` (`src/lib/ai/mistral-provider.ts`) ist das Herzstück der aktuellen Architektur. Sie garantiert:

1.  **Modell-Konsistenz**:
    -   **`mistral-large-latest`**: Standard für pädagogische Korrekturen und die Analyse von komplexen Scans (maximale Präzision).
    -   **`mistral-small-latest`**: Optimiert für `clean-and-analyze` bei **digitalen PDFs** (maximale Effizienz).
    -   **`mistral-ocr-latest`**: Spezialisiert für `ocr` (Hochpräzise Handschrifterkennung).

2.  **Robuste Validierung**: Jede Antwort durchläuft eine Regex-Sicherung, die Markdown-Fences (` ```json `) entfernt, bevor `JSON.parse` ausgeführt wird.

3.  **Architektonische Rationale (SOLID Principles)**:
    Koreki verzichtet bewusst auf einen "Vision-Monolithen". Der Workflow folgt dem **Single Responsibility Principle (SRP)**:
    - **Isolation**: Texterkennung, Layout-Analyse und pädagogische Bewertung sind getrennte Verantwortlichkeiten.
    - **Präzision**: Ein Modell, das nur transkribiert ("Robotic Writing Head"), liefert eine höhere Verbatim-Treue als ein Modell, das gleichzeitig interpretieren muss.
    - **Wartbarkeit (ISP)**: Änderungen an der Analyse-Logik (z.B. Token-Upgrade auf 4000) können vorgenommen werden, ohne die Korrektur-Logik zu gefährden.

---

## 3.1 Der Notizzettel des Modells (`correctionNotes`)

Die Korrektur-KI schreibt zu jeder Aufgabe eine Begründung, **bevor** sie die Punkte setzt —
gemessen 899 bis 4221 Zeichen, auch ohne besondere Aufforderung. Sie steht im Feld
`correctionNotes` und ist bei Textaufgaben im Aufklapper der Korrekturkarte einsehbar
(»Notizen der KI zur Punktevergabe«), unter derselben Schaltfläche, die bei Rechen- und
Graphaufgaben die technische Detailanalyse zeigt.

Drei Eigenschaften sind bewusst so gewählt:

* **Nur lesbar.** Das Feld wird von zwei Parsern gelesen (`parseCriteriaScoresFromNotes`,
  `resolveTaskName`). Eine Lehrkraft, die dort »Teilaufgabe b: 2 / 3 Punkte« hineinschriebe,
  erzeugte lautlos ein Kriterium mit der Kennung `b`.
* **Nicht »Begründung« genannt.** Das Wort bezeichnet in dieser Oberfläche die Aussage der
  Lehrkraft und landet im Prüfungskontext potenziell in einer Akte.
* **Getrennt vom Feedback-Text.** Der Engine-Block liegt im Feedback und muss deshalb von
  jedem schülergerichteten Ausgabeweg per `stripPangBlock` wieder herausgeschnitten werden
  (`pdf.ts` an drei, `DigitalSlipsModal` an zwei Stellen). Als eigenes Feld sind alle
  Ausgabewege konstruktiv dicht — es gibt keine Ausnahme, an die jemand denken müsste.

> [!WARNING]
> Bis zum 24.08.2026 ging das Feld bei Textaufgaben verloren: Von den sieben `return`-Objekten
> in `correction-mapping.ts` trug genau eines es weiter. Die Lehrkraft sah eine Punktzahl ohne
> Herleitung, und die Fehlersuche musste sie aus dem Feedback rückwärts erschließen.
> [tests/unit/correction-notes-governance.test.ts](../../tests/unit/correction-notes-governance.test.ts)
> hält das jetzt offen — der Test prüft den Quelltext, weil sieben Fixtures den achten Ausgang
> nicht fangen würden.
>
> Der Verlust war **nicht** die Ursache der bekannten Nachsicht bei dünnen Antworten: Er
> passierte, nachdem die Punkte feststanden.

## 3.2 Die Musterlösung: gemeinsamer Rahmen und Stämme der Hauptaufgaben

Nach der Analyse ersetzt Koreki die hochgeladene Musterlösung durch eine **zusammengesetzte
Fassung** (`buildModelSolutionFromTasks`). Nur sie geht an die Korrektur — bei jedem Schüler.
Was die Analyse keinem Feld zuordnet, fehlt dort also.

Drei Ebenen hat die zusammengesetzte Fassung:

| Ebene | gilt für | Feld | in der Oberfläche |
|---|---|---|---|
| Gemeinsamer Rahmen | Aufgaben aus mindestens zwei Hauptaufgaben | `context` → `modelSolutionContext` | Feld „Gemeinsamer Rahmen“ |
| Stamm einer Hauptaufgabe | alle Teilaufgaben genau einer Hauptaufgabe | `tasks[].stamm` der ersten Teilaufgabe → `Task.hauptaufgabe` | „Ausgangslage …“ unter der Aufgaben-Leiste |
| Inhalt der Teilaufgabe | eine Teilaufgabe | `tasks[].content` | Karte der Teilaufgabe |

Die Analyse liefert den Stamm bei der **ersten** Teilaufgabe seiner Hauptaufgabe (`tasks[].stamm`),
weil das Modell sein JSON in einem Zug schreibt und der Stamm im Dokument genau dort steht; eine
vorab auszufüllende Stamm-Liste ließ erzählende Stämme fallen. Sie läuft dafür mit Denkschritt
(siehe [AI-Provider-Infrastruktur](./ai-provider-infrastructure.md)). Übersieht sie einen Stamm,
kann die Lehrkraft ihn unter der Aufgaben-Leiste nachtragen („Ausgangslage … hinzufügen“).

Der Stamm steht in der Musterlösung **einmal**, direkt vor der ersten Teilaufgabe seiner
Hauptaufgabe (`### Aufgabe 3 – Ausgangslage ###`). Gespeichert ist er an jeder Teilaufgabe der
Gruppe, damit er überall mitreist, wohin die Aufgabenliste reist (Store, Sitzungsexport,
Musterlösungs-Export); geschrieben wird er nur über `setzeStamm`, das alle Mitglieder gemeinsam
ändert.

> [!WARNING]
> Bis zum 24.10.2026 fiel der Stamm zwischen zwei Regeln durch: Die Analyse legte nur die
> Teilaufgaben an, und der Rahmen war für Text gedacht, der für *alle* Aufgaben gilt. Bei zwei
> echten Klassenarbeiten fehlte er in der Musterlösung der Korrektur. Warum der Kontext für
> gleichmäßige Bewertung zählt: [AI Pedagogy Framework §9](./ai-pedagogy-framework.md).

## 3.3 Zeichenaufgaben: Regeln nur bei Bedarf (seit 10.11.2026)

Die Bilderkennung meldet jede Eintragung in einer Grafik als Zeile `[EINTRAGUNG: …]` (siehe
[OCR Integrity Standards §3](./ocr-integrity-standards.md)). Zuordnung und Korrektur brauchen
dafür eigene Regeln. Sie stehen **nicht** fest in deren Prompts, sondern in
`src/prompts/core/default/eintragungen/`, und `mitZeichenRegel` (`src/lib/ai/eintragungen.ts`)
hängt sie nur an, wenn der Schülertext eine solche Zeile enthält:

| Phase | Regel (`eintragungen/…`) | Inhalt |
|---|---|---|
| Zuordnung | `zuordnung.md` | Die Zeile gehört zu der Aufgabe, die die Eintragung verlangt — nicht zu der, bei der die Grafik steht. |
| Korrektur | `korrektur.md` | Je Merkmal der Musterlösung Soll / Ist / Abweichung / Toleranz im Notizzettel; Toleranz eine halbe Teilung des feinsten Gitters. Fehlt ein Ablesewert, sinkt die Sicherheit unter 70 statt Punkte zu kosten. |

Eine Arbeit ohne Zeichnung bekommt damit exakt den bisherigen Prompt; die Regeln können die
Bewertung gewöhnlicher Textaufgaben nicht verändern (Test: `tests/unit/ai/eintragungen-weiche.test.ts`).
Die Musterlösung braucht keine eigene Regel: Lehrkräfte beschreiben die richtige Zeichnung in der
Regel als Text („Gerade durch (5|20) und (10|40)“), und die Korrektur vergleicht damit.

> [!WARNING]
> Bis zum 10.11.2026 verwarf die Zuordnung den Inhalt jeder Aufgabe, deren Namen das Modell
> veränderte — etwa „Aufgabe 3.1 (1 P)“ statt „Aufgabe 3.1“. qwen3.8 tat das regelmäßig; das
> ganze Blatt galt dann als „[unbeantwortet]“. Die Zuordnung nutzt seitdem dieselbe Namensrettung
> wie die Korrektur (`findeKiAufgabe`), und eine Punktangabe im Namen fällt vor dem Vergleich weg.

---

## 4. Large Payload Handling (Performance & Stability)

Koreki ist für Dokumentenstapel bis **100MB+** ausgelegt, ohne den Server zu fluten.

### A) Client-Side Page Chunking
Große PDFs werden nicht als Ganzes übertragen. Die `extraction-logic.ts` nutzt `pdf.js` im Browser, um jede Seite einzeln zu rendern.
- Jede Seite wird als separater, kleiner Bild-Chunk (ca. 2-5MB) an die Bridge gesendet. Außer bei Mistral besteht dieser Chunk für die Bilderkennung aus zwei Hälften derselben Seite, siehe [OCR Integrity Standards §2](./ocr-integrity-standards.md).
- **Vorteil**: Die Server-seitige Limitierung von `50MB` (Nginx/API) wird im Normalbetrieb nie erreicht, da die Last pro Seite und nicht pro Gesamtdokument skaliert.

### B) Sequential Processing & Resilience Layer
Um 429-Fehler (Rate Limits) bei der Mistral API (insb. im Free/Basic Tier) zu vermeiden, nutzt Koreki eine zwei-stufige Guardrail-Architektur:
1.  **Drosselung auf 1 (Sequentiell)**: Jede Seite/Anfrage wird erst vollständig abgeschlossen, bevor die nächste gestartet wird. Dies vermeidet parallele RPC-Kollisionen.
2.  **Retry-Backoff-Strategie**: In der `fetchWithRetry`-Utility sind **3 Retries** mit exponentiellem Backoff implementiert. Bei einem 429-Fehler wartet das System automatisch länger, bevor ein neuer Versuch gestartet wird.
- **Skalierbarkeit**: Im **Business Tier** von Mistral kann die Concurrency in den Konfigurationsdateien (`ocr-orchestrator.ts`, `extraction-logic.ts`) wieder auf **2-5** erhöht werden.

---

### C) Ablauf bei Scans: „Automatisch“ und „Schritt für Schritt“ (seit 31.12.2026)

Eine persönliche Einstellung (`useAblaufStore`, `localStorage`), nicht Teil von `AppSettings`: Sie ändert nicht, was die KI tut, sondern wann die Lehrkraft prüft. Voreingestellt ist „Automatisch“. Beide Abläufe nutzen denselben Stapellauf `laufeStapel` (`src/hooks/file-processor/stapel-lauf.ts`); „Automatisch“ hängt nur die Korrektur an.

| Lage | Reihenfolge |
| :--- | :--- |
| ein Modell | je Arbeit: lesen → zuordnen → (korrigieren) |
| eigenes Lesemodell auf Ollama (`wechseltModell`) | erst alle lesen, dann je Arbeit zuordnen → (korrigieren) — ein Modellwechsel je Stapel statt zwei je Arbeit |

- **Nichts geht verloren:** Gelesenes, aber noch nicht Zugeordnetes liegt als `gelesen` an der Arbeit. Nach einem Abbruch wird es nicht neu gelesen. Eine neue Schwärzung verwirft es.
- **Problemfälle warten:** Ist eine Seite unvollständig oder passt Text zu keiner Aufgabe (`wartetAufLehrkraft`), korrigiert „Automatisch“ die Arbeit nicht. Angehalten wird nur frisch Gelesenes; ein zweites „Korrigieren“ bewertet sie, nachdem die Rückfrage darauf hingewiesen hat.
- **Prüfansicht:** In „Automatisch“ öffnet sie mit dem Scan, darunter der erkannte Text der Aufgabe.

---

## 5. Besonderheit im PURE-Modus (Zero-Data-Footprint)

Im **PURE-Modus** (Eigener API-Key) erreicht das System das höchste Datenschutzniveau:
- **Keine Inhaltsdaten auf dem Koreki-Server**: Weder Musterlösungen noch Schülertexte berühren die Koreki-API.
- **Direktverbindung**: Die `MistralBridge` kommuniziert direkt mit `api.mistral.ai`.
- **Minimaler Billing-Ping**: Der Koreki-Server erhält lediglich einen anonymisierten Ping (`/api/billing/pure-deduct`) mit der Anzahl der verarbeiteten Seiten zur Credit-Abrechnung.

---

## 6. Zusammenfassung der Modell-Zuweisung

| Phase | Ziel | Modell (Unified Tier) | Begründung |
| :--- | :--- | :--- | :--- |
| **OCR** | Text aus Scans lesen | `mistral-ocr-latest` | Handschrift-Spezialist |
| **Analyse (Digital)** | Layout aus PDF-Text | `mistral-small-latest` | Effizienz bei digitalem Text |
| **Analyse (Scan)** | Layout aus Transkript | `mistral-large-latest` | Präzision für unstrukturierte Scans |
| **Korrektur** | Pädagogische Bewertung | `mistral-large-latest` | Maximale pädagogische Tiefe |

---
*Status: INDUSTRIAL STABLE *
> [!IMPORTANT]
> ARCHITECT-NOTE: Jegliche Erweiterung der Prompt-Logik MUSS in der `MistralBridge` erfolgen, um die Synchronität zwischen PURE und STANDARD zu wahren. Die `fetchWithRetry`-Logik ist das zentrale Sicherheitsnetz gegen API-Instabilitäten.
