---
title: "Unified AI Provider Infrastructure & Reasoning Mode"
description: "Dokumentation der provider-agnostischen KI-Architektur, des Qwen 3.6 'Thinking Mode' und der tier-spezifischen Konfigurationslogik."
author: "@principal_architect"
date: "2026-04-30"
last_updated: "2026-12-31"
status: "Approved"
domain: "technical"
security_classification: "Public"
---

# Unified AI Provider Infrastructure & Reasoning Mode 🏮🏛️🛡️

## 1. Executive Summary & Kontext
> [!NOTE]
> **Zusammenfassung:** Seit Version 0.9.17 nutzt Koreki eine unifizierte Provider-Infrastruktur, die den nahtlosen Wechsel zwischen Mistral, Ollama und generischen OpenAI-kompatiblen Endpunkten (z.B. Mittwald) ermöglicht.
> **Zielgruppe:** CORE-Entwickler, System-Admins.

Die Architektur wurde entworfen, um die Abhängigkeit von einzelnen Providern zu minimieren und gleichzeitig High-Performance Modelle wie **Qwen 3.6 (Reasoning)** mit spezialisierten Parametern zu unterstützen.

---

## 2. Architektur & Systemdesign

### Die Isomorphe Bridge (`OpenAICompatibleProvider`)
Im Gegensatz zum spezialisierten `MistralProvider` fungiert der `OpenAICompatibleProvider` als generische Brücke zu jedem Dienst, der den `/v1/chat/completions` Standard implementiert.

*   **Endpoint:** Dynamisch konfigurierbar via `openaiUrl`.
*   **Authentication:** Träger-Token via `openaiKey`.
*   **Reasoning-Injektion:** Unterstützt den nativen **Thinking Mode** (Qwen-Standard) durch Injektion des `enable_thinking` Parameters in den Request-Body.

### Tier-spezifische UI-Logik (`UnifiedAiConfig`)
Die Konfigurationsoberfläche passt sich dynamisch dem Deployment-Tier an:

| Tier | UI-Strategie | Fokus |
| :--- | :--- | :--- |
| **SaaS** | Premium-Karten | DSGVO-Transparenz (Standort-Badges DE/FR), Abstraktion technischer Komplexität. |
| **Community** | Technische Steuerung | Volle Kontrolle über URLs, Keys und Modelle. Unterstützung von globalen Schlüsseln via ENV. |
| **Desktop** | Technische Steuerung | Fokus auf lokale Modelle (Ollama) und CORS-Bypass für Custom-Provider. |

---

### Eigenes Modell für die Bilderkennung (seit 31.12.2026)
`ollamaLesemodell` und `openaiLesemodell` wählen ein zweites Modell desselben Anbieters, das nur die Bilder abschreibt. Leer heißt: dasselbe Modell wie für die Korrektur. Die eine Stelle dafür ist `src/lib/ai/lesemodell.ts`; `einstellungenZumLesen` setzt das Modell für den Bild-Aufruf um, im Browser (`ocr-orchestrator.ts`) wie auf dem Server (`api/extract-image.ts`, nach dem Gate).

* **Nur derselbe Anbieter:** Ein zweiter hieße zwei Zugänge, zwei Empfänger und zwei Bestätigungen.
* **Zuordnung bleibt beim Korrekturmodell:** Sie ist Textarbeit.
* **Gate:** Wo die Schule das Modell vorgibt, gilt das auch hier (`MODELL_FELDER` in `client-settings-gate.ts`).
* **Vorrang:** Ein fest hinterlegtes Lesemodell (DeepSeek bei DeutschlandGPT liest mit Qwen 3.8) bleibt; solche Modelle stehen nicht zur Auswahl.
* **Nachvollziehbar:** Das Lesemodell steht im KI-Protokoll der Arbeit.
* **Offen:** Ob zwei Modelle zugleich in den Grafikspeicher passen, entscheidet Ollama. Passen sie nicht, lädt es einmal je Stapel um.

---

## 3. Community Mode & Multi-User Isolation 👥🛡️

In der **Community Edition** kann die KI-Infrastruktur auf zwei Ebenen konfiguriert werden:

1.  **Global (Server-Side):** Der Administrator setzt `MITTWALD_API_KEY` oder `MISTRAL_API_KEY` in der Docker-Umgebung. 
    *   Dies signalisiert der App via `hasGlobalAiKey: true`, dass ein Standard-Provider bereitsteht.
    *   Das automatische **AI-Setup-Modal** wird für Endnutzer unterdrückt, um einen nahtlosen Start zu ermöglichen.
2.  **Individuell (User-Side):** Falls keine globalen Keys gesetzt sind (oder der Nutzer ein eigenes Modell nutzen möchte), erlaubt das **Expert Center** die Hinterlegung individueller Keys (z.B. ein eigener Ollama-Endpunkt für eine Lehrkraft). Diese Keys werden isoliert im Profil des Nutzers gespeichert.

### Serverseitiges Ollama-Routing (Community Edition)
> [!IMPORTANT]
> Um in verteilten Schulnetzen den Zugriff auf lokale oder zentrale Inferenz-Ressourcen zu garantieren, werden im Community-Modus (STANDARD) alle Ollama-Anfragen **serverseitig** durch die Next.js-API-Endpunkte geschleift.
> * **Vorteil:** Die App-Server können auf eine zentrale Ollama-Instanz zugreifen, die im privaten Schulnetzwerk gehostet wird, ohne dass Lehrkräfte Ollama auf ihren Arbeitsplatzrechnern installieren müssen.
> * **Sicherheit:** CORS-Probleme des Browsers werden vollständig vermieden, da der Server direkt via HTTP mit dem Ollama-Host kommuniziert.
> * **Keine stillen Fallbacks:** Sollte Ollama auf der Serverseite nicht erreichbar sein, wird ein Verbindungsfehler zurückgegeben und nicht unbemerkt auf SaaS-Modelle (wie Mistral oder Mittwald) ausgewichen.
> * **Auch die Einstellungen fragen über den Server (seit 01.01.2027):** Erreichbarkeit, Modellliste und das Laden eines Modells laufen über `POST /api/admin/ollama` (nur lokale Instanzen, nur Verwaltung, Zod-geprüft, feste Ollama-Pfade). Vorher prüfte der Browser und meldete bei einem eigenen KI-Rechner „nicht erreichbar“, obwohl die Korrektur lief. Der Desktop fragt weiterhin selbst (`pull_ollama_command` in `src-tauri/src/ollama_pull.rs`). Gelesen wird der Fortschritt für beide Wege in `src/lib/ai/ollama-laden.ts`.

---

## 3. Qwen 3.6 & Deep Thinking Mode 🧠

> [!TIP]
> **Modell-Empfehlung (Goldstandard):** Für alle Bilderkennungs- (Vision/OCR), Mapping- und Korrekturaufgaben in Koreki ist **Qwen 3.6** (insbesondere das Preset `qwen3.6:35b`) derzeit **mit Abstand das beste und leistungsfähigste Modell**. Dank seiner dynamischen Bildauflösung und der hochentwickelten Mixture-of-Experts (MoE) Inferenz liefert es präzisere OCR-Ergebnisse bei Handschriften und komplexen Tabellen als andere Open-Weight-Modelle (wie Gemma).

Koreki optimiert die Inferenz-Parameter automatisch, sobald der **Thinking Mode** (gesteuert über `enableThinking` im KI-Intelligenz-Modal) aktiviert wird, um die Reasoning-Qualität von Qwen 3.6 zu maximieren:

1.  **Temperature Hardening & Clamping** (überarbeitet am 25.08.2026):
    *   **Eine Quelle, keine Kopien:** Untergrenzen und Standardwerte stehen als Konstanten in [temperature-guidance.ts](../../src/lib/ai/temperature-guidance.ts). Oberfläche, beide Provider und der Prompt-Bau beziehen sie von dort. Zeigt der Regler eine Zahl an, die der Server anschließend anhebt, zählt die Oberfläche etwas an, das nie ankommt — genau dieser Zustand bestand vorher an drei Parametern gleichzeitig.
    *   **Korrektur:** `0.1`, zugleich Untergrenze. Kein providerspezifischer Sonderwert mehr — der OpenAI-Weg setzte hier bis dahin eigenmächtig `0.6`, sobald Thinking aktiv war.
    *   **Zweitmeinung:** Untergrenze `0.2`. Die einzige Aktion, die in Prosa antwortet; dort kann die Wiederholungsschleife tatsächlich auftreten, weil kein Schema die Ausgabe zum Ende zwingt.
    *   **Bilderkennung:** Temperatur `0` und `repeat_penalty` `1.0`, für **jedes** Modell gleich, auch für selbst eingetragene (seit 31.12.2026). Qwen liest so messbar besser als mit `0.4` und Bremse (`qwen3.8` 9,4 % → 6,9 % Wortfehler, `qwen3.6` 13,4 % → 8,4 %; 27 Seiten ohne Hänger). Bis dahin hingen beide Werte am Modellnamen, ein eigenes Modell las deshalb unbemerkt mit `0.4`. Bekannte Grenze: `gemma4:12b` blieb im Oktober ohne Untergrenze an einzelnen Seiten hängen und ist mit dem zweiten Leseversuch, der Schleifen heute auffängt, nicht nachgemessen. Die Schleifen von Qwen 4 kamen aus der Leseanweisung, siehe [OCR-Integrität](ocr-integrity-standards.md), „Marker“. Mit der neuen Fassung hing 1 von 260 gelesenen Seiten, bei 8,1 bis 8,5 % Wortfehlern gegen 12,2 % bei `qwen3.8` auf denselben Seiten. Eine festgefahrene Seite liest Koreki einmal neu, mit anderem Startwert und mindestens Temperatur `0.3` (`fuerZweitenVersuch`, `visionFehlversuche`); die Temperatur steigt mit, weil ein Startwert bei `0` nicht wirkt. Bricht Ollama die Schleife selbst ab (`token repeat limit reached`), zählt das ebenfalls als festgefahren (`ABBRUCH_MARKE` in `src/lib/ocr-schleife.ts`) statt als Fehler. Eine abgebrochene Bewertung bleibt ein Fehler. Gespeicherte Profile behalten ihren Wert; das Standard-Profil steht auf `0`. Auf dem Desktop geht die Bremse nur beim Lesen mit, für die Bewertung gilt dort weiter die Vorgabe von Ollama.
    *   **Seite in Hälften (Ollama und OpenAI-kompatible Anbieter, seit 29.12.2026):** Ollama verkleinert seit 0.40.25 jedes Bild auf eine feste Obergrenze an Bildpunkten, bei Qwen rund 2.100 Bild-Token. Die Grenze gilt je Bild. Koreki dreht eine Seite deshalb gerade, nimmt hohe leere Streifen heraus und schickt sie als zwei Hälften in **einem** Aufruf (`src/lib/bild-zuschnitt.ts`, Hinweistext `vision/haelften.md`). Zum Schutz fällt nur weg, was über die ganze Breite bis an die Blattkante leer ist; schon ein einzelner senkrechter Strich (eine „1“) hält den Streifen, und im Zweifel bleibt die Seite ganz. Ablauf und Grenzen stehen unter [OCR-Integrität §2](ocr-integrity-standards.md). Kleine Bilder und Querformate gehen unverändert hinaus, ebenso der zweite Versuch einer festgefahrenen Seite. `/api/extract-image` nimmt eine geteilte Seite als Liste von zwei Bildern in `buffers` an; ein Eintrag ist eine Seite, auch bei der Abrechnung. Mistral liest weiter ganze Seiten: Ein Vorteil war dort nicht messbar, und der Endpunkt `/v1/ocr` nimmt nur ein Bild je Aufruf. Entscheidend ist, wer wirklich liest (`liestMistral` in `ocr-orchestrator.ts`): Mit „Hohe Genauigkeit“ geht die Bilderkennung im Server-Betrieb an den OpenAI-kompatiblen Anbieter, auch wenn Mistral eingestellt ist. Lehnt ein Anbieter zwei Bilder ab (HTTP 400, 413 oder 422), liest Koreki die ganze Seite (`istAnfrageAbgelehnt`; im Server-Betrieb verlangt die Route sie mit `ganzeSeite` vom Browser).
    *   **Kein modellspezifischer Boden mehr:** Der frühere Aufschlag für Gemma/MoE (`0.5`) ist entfallen. Er schützte vor derselben Schleife, traf aber auch die strukturierte Korrektur, wo sie nicht entstehen kann — und kostete dort Reproduzierbarkeit.

    > [!WARNING]
    > **Frühere Fassungen dieses Dokuments beschrieben eine Backend-Sperre in `ollama-logic.ts`, die es dort nie gab.** Sie existierte ausschließlich im `openai-provider.ts` und in der Oberfläche. Wer sich darauf verließ, dass eine zu niedrige Temperatur serverseitig abgefangen wird, lag beim Ollama-Weg falsch. Die Untergrenze greift dort jetzt tatsächlich.
2.  **Context Escalation:** Setzt `max_tokens` automatisch auf bis zu `32.768`, um Raum für die Reasoning-Kette zu schaffen.
3.  **Response Sanitizing:** Der Provider bereinigt die Antwort chirurgisch von `<thinking>` Blöcken und Markdown-Fences, um die Datenintegrität für den nachgelagerten JSON-Parser zu gewährleisten.

### Der Denkschritt: eine Leiter, zwei Felder (07.09.2026)

Wer bei welcher Aktion laut mitdenkt, entscheidet **eine** Funktion für alle Anbieter-Familien: `denktBeiAktion` in [denkschritt.ts](../../src/lib/ai/denkschritt.ts). Nur das Feld, in dem die Antwort beim Anbieter ankommt, unterscheidet sich:

| Familie | Feld |
| :--- | :--- |
| Ollama (Desktop / Community) | `think: boolean`, oberste Ebene |
| OpenAI-kompatibel (SaaS „Hohe Genauigkeit", BYOK) | `chat_template_kwargs: { enable_thinking: boolean }` — **verschachtelt** |
| Mistral | `reasoning_effort` je Modell ([mistral-denkschalter.ts](../../src/lib/ai/mistral-denkschalter.ts)): Medium 2604 `high`/`none`; Large 4 `high`/`low` (nicht abschaltbar); Large 2512 kein Feld (lehnt es mit HTTP 400 ab) |

**Nachtrag 23.11.2026 — Mistral:** Bis dahin stand in der Mistral-Zeile „kein Feld". Die Leiter kam bei Mistral nie an, und Medium 2604 denkt ohne Angabe **nicht**. Der Schalter „Denken" war dort also wirkungslos, und die Rechenweg-Extraktion lief ohne Denkschritt und mit 1.000 Tokens. Seitdem folgt Mistral der Leiter; wer denkt, bekommt mindestens 16.384 Tokens. Gemessen mit `run_messung.ts` (12 Fälle, Profil „Standard", mit Rechenkette): Medium vorher 0,50 Punkte mittlere Abweichung, nachher 0,08. Large 4 erreicht dieselben 0,08, braucht aber etwa zehnmal so lange. Mistral bleibt in der Betriebsanleitung eine ungeprüfte Konfiguration.

Die Leiter von oben nach unten: `vision` nie · `anonymize` nie · `calc-trace-extraction` immer · übrige Struktur-Aktionen nie · alles andere (`correction`, `second-opinion`, `student-simulator`) nach KI-Intelligenz-Modal, ungesetzt heißt an.

> [!WARNING]
> **Die oberste Ebene wird stillschweigend verworfen.** `enable_thinking` als normales Feld im Anfragerumpf nimmt Mittwalds Vermittler an, befolgt es aber nicht — ohne Fehler, ohne Warnung, das Denken läuft weiter. Nur die verschachtelte Form wirkt. Ein Test, der `body.enable_thinking` prüft, ist deshalb grün, während das Modell denkt; [tests/unit/ai/denkschritt-leiter.test.ts](../../tests/unit/ai/denkschritt-leiter.test.ts) prüft ausdrücklich die verschachtelte Form.

**Gemessen am 07.09.2026** gegen `Qwen3.6-35B-A3B-FP8` über `llm.aihosting.mittwald.de`, je drei Läufe mit eindeutigen Prompts (identische Anfragen beantwortet der Endpunkt aus einem Cache — wer das übersieht, misst den Cache):

| Form | Qwen 3.6 | Qwen 3.8 |
| :--- | :--- | :--- |
| `enable_thinking: false` oberste Ebene | ignoriert | ignoriert |
| `chat_template_kwargs.enable_thinking: false` | **wirkt** | **wirkt** |
| `reasoning_effort: 'low' / 'high' / 'xhigh'` | wirkungslos | wirkt |
| `reasoning_effort: 'none'` | wirkt | wirkt |

`reasoning_effort` ist damit **kein Ersatz** für den An/Aus-Schalter: Bei Qwen 3.6 — dem Modell hinter „Hohe Genauigkeit" im SaaS — ändern die Denktiefen-Stufen nachweislich nichts.

#### Was der fehlende Schalter gekostet hat

Bis zum 07.09.2026 sendete der OpenAI-kompatible Weg **gar kein** Feld für den Denkschritt. Die Regel „bei Bilderkennung wird nicht gedacht" stand dort nur als Kommentar. Qwen 3.6 denkt von sich aus — also auch beim Abschreiben einer Seite. Gemessen an einer echten Schülerseite (2304×3264) mit den Parametern aus dem Betrieb:

| Bilderkennung | Dauer je Seite | Denktext | Ergebnis |
| :--- | :--- | :--- | :--- |
| Denkschritt offen (Zustand bis 07.09.2026) | 60,6 / 112,5 s | ~46.000 Zeichen | `content` **leer**, `finish_reason: length` |
| Denkschritt aus | 0,8 / 0,9 s | 0 | Text vollständig |

Das war kein Geschwindigkeitsproblem, sondern ein Ausfall: Das Modell verbrauchte die gesamte Antwortlänge mit Abwägen und lieferte keinen Text. Gegenprobe durch den Produktionscode nach der Änderung: **0,9 s, 169 Zeichen, vollständig.**

---

## 4. Isomorphe Präzisions-Sperre & Mistral Medium 3.5 (System-Lock) 🏛️🔒

Um die absolute Integrität von Schülerabgaben zu schützen und unerwünschte „mentale Reparaturen“ (das semantische Glattbügeln von Schülerfehlern durch die KI) zu verhindern, verfügt die Pipeline über einen strikten **System-Lock** für Vorbereitungs- und Mapping-Schritte (`clean-and-map`, `clean-and-analyze`):

### Präzisions-Sperre (System-Lock)
* **Wirkung:** Sobald eine systeminterne Extraktions- oder Mapping-Aktion ausgeführt wird, werden benutzerdefinierte Profiltemperaturen ( z. B. eine hohe Kreativitätstemperatur von `0.7` für freies Feedback) **ignoriert**.
* **Parameter:** Diese Aktionen werden im Provider-Layer standardmäßig fest auf `temperature: 0.0` und `top_p: 0.1` (SaaS APIs wie Mistral) fixiert. Dies erzwingt ein vollständig deterministisches Verhalten (Greedy Decoding) ohne jegliche Halluzination.
* **Ollama-Sonderregelung (Lokale Inferenz):** Bei der Ausführung über lokale Ollama-Modelle weicht das System ab, um Inferenz-Schleifen und Abstürze in Verbindung mit dem JSON-Modus (`format: "json"`) zu verhindern. Hier gelten für `clean-and-map` und `clean-and-analyze` fest `temperature: 0.3` und `top_p: 0.9`, für jedes Modell gleich (seit 31.12.2026). Profileinstellungen werden ignoriert.
* **Prompt-Absicherung:** Die Zuordnungsanweisung (`analyze-and-map/system.md`) verlangt wörtliches Abschreiben mit allen Fehlern, auch in Formeln.
* **Zuordnung in drei Schritten (seit 14.12.2026):** `qwen4:35b-a3b` verlor in der Zuordnung Antworten und ordnete ganze Blöcke der falschen Aufgabe zu, obwohl die Nummern im gelesenen Text richtig standen. Drei Maßnahmen zusammen beheben das; keine genügte allein:
  * **Fundliste zuerst:** Das Modell notiert im Feld `gefunden` die Kennzeichnungen der Reihe nach (`1: a, b | 2: a, c`) und füllt erst dann `tasks`. Koreki wertet das Feld nicht aus. Die Anweisung schrumpfte dabei auf etwa ein Drittel.
  * **Anführungszeichen geschützt:** Ein unmaskiertes `"` beendet den JSON-Wert, der Rest der Antwort fehlt. Das Modell sieht deshalb « und »; `zitatzeichen-schutz.ts` setzt die Zeichen danach wieder ein.
  * **Keine Wiederholungsbremse:** `repeat_penalty` 1.0, seit 31.12.2026 für jedes Modell. Ohne die Fundliste verschlechtert das Abschalten die Zuordnung.

### Mistral Medium Standard (`mistral-medium-2604`)
* Für Vorbereitungsaufgaben (`clean-and-map` und `clean-and-analyze`) nutzt Koreki im Mistral-Modus standardmäßig das mathematisch optimierte **Mistral Medium** (`mistral-medium-2604`).
* Dies stellt eine signifikant höhere Genauigkeit und Prompt-Treue sicher als kleinere Modelle (*Small*), vermeidet jedoch den unnötigen Latenz- und Kosten-Overhead von Flaggschiff-Modellen (*Large*).

### Integrierte Vision- & Thinking-Governance
* **Vision-Steuerung:** Die benutzerspezifischen Parameter aus dem Intelligenz-Modal (`settings.visionTemperature`, `settings.visionTopP`, etc.) werden nun über alle Schnittstellen (einschließlich des OCR-Endpunkts `extract-image.ts`) getreu berücksichtigt.
* **Thinking-Governance (Selektive Deaktivierung):**
  * **Didaktische Aktionen (Thinking AN):** Der Thinking-Modus wird standardmäßig ausschließlich für didaktische Kernbereiche verwendet, die menschliche Bewertung und Freitext-Feedback erfordern. Dies betrifft die Aktionen `correction` und `second-opinion`.

    > [!NOTE]
    > **Gemessen am 24.08.2026** (120 Korrekturläufe gegen `qwen3.6:35b`, lokal): Thinking ist der wirksamste Einzelschalter für die Genauigkeit der Punktevergabe. Auf einer Aufgabe, bei der die Korrektur ohne Thinking in 1 von 10 Läufen den fachlich verteidigbaren Wert traf, traf sie ihn mit Thinking und Temperatur `0.0` in **10 von 10** — bei einer Streuung von null. Die Toleranz gegenüber eigener Formulierung litt dabei nicht: Eine vollständige Antwort in eigenen Worten behielt 10/10 die volle Punktzahl. Endlosschleifen traten in keinem der 80 Thinking-Läufe auf.
    >
    > **Der Preis ist Rechenzeit: Faktor 4,4** (14,8 s → 64,7 s je Aufgabe). Bei 25 Schülern ist das der Unterschied zwischen etwa 6 und etwa 27 Minuten. Auf einem Rechner ohne GPU, wo bereits ohne Thinking 290–500 s je Korrektur anfallen, ist das nicht zumutbar — die Voreinstellung gehört deshalb an die verfügbare Rechenleistung gebunden, nicht global gesetzt. Gegen Mistral ist der Effekt ungemessen.
    >
    > Der Rückfallwert im Ollama-Pfad stand bis zum 25.08.2026 auf `false` und widersprach damit dieser Governance, dem Standardprofil und ADR 001. Ohne geladenes Profil lief die Korrektur also ohne Denkschritt.
  * **Strukturelle Systemaktionen & Tool-Calling (Thinking AUS):** Für rein strukturelle Aktionen ist Thinking abgeschaltet — der Denktext landete sonst in genau dem JSON, das sie erzeugen sollen. Dies betrifft `generate-graph`, `refine-graph`, `generate-calc-trace`, `clean-and-map` und `variable-extraction`, dazu `vision` und `anonymize`.
    **Ausnahme `clean-and-analyze` (seit 24.10.2026):** folgt dem Modal wie die Korrektur, ungesetzt AN. Ohne Denkschritt schreibt das Modell die Analyse in einem Zug und lässt erzählende Stamm-Texte von Hauptaufgaben fallen (an einer echten Musterlösung qwen3.6 1–3 von 4, teils falsch zugeordnet). Mit Denkschritt an zwei echten Musterlösungen 8 von 8 — qwen3.6 und qwen3.8 über Ollama wie Qwen3.6 über Mittwald; Mistral nicht gemessen. Die Antwortgrenze von 8.192 Tokens für Aufbereitungsaktionen gilt deshalb nicht, sobald die Analyse denkt, und das Kontextfenster wird auf 32k gesetzt. Preis: bei Ollama ~2–4 Minuten statt ~0,5–1,5 einmal je Musterlösung, bei Mittwald ~30 Sekunden.
    **Ausnahme `calc-trace-extraction`:** denkt immer, unabhängig vom Modal (gemessen 04.09.2026 — ohne Denkschritt trägt das Modell den Wert der Formel statt den des Schülers ein). Diese Ausnahme galt bis zum 07.09.2026 nur bei Ollama; auf dem OpenAI-kompatiblen Weg wurde sie nicht gesendet, was Anhang IV Nummer 4 als offene Lücke führte.
    **Nachtrag 07.09.2026:** „standardmäßig global deaktiviert (sowohl bei Ollama als auch beim OpenAI-Provider)" beschrieb bis dahin eine Absicht, keinen Zustand. Beim OpenAI-Provider stand die Liste als Kommentar und wurde an keiner Stelle gesendet.
  * **vLLM-Konformität (Mittwald) — korrigiert am 07.09.2026:** Hier stand, der LiteLLM-Proxy stürze bei `chat_template_kwargs` ab, weshalb `openai-provider.ts` das Feld bewusst nicht mehr sende und sich auf das native Modellverhalten verlasse. **Nachgemessen widerlegt:** Er stürzt nicht, er befolgt das Feld. Der Satz hatte eine Folge, die niemand beabsichtigt hatte — „das native Modellverhalten" heißt bei Qwen 3.6 schlicht *immer denken*, auch dort, wo dieses Dokument zwei Zeilen weiter oben das Gegenteil vorschreibt. Das Feld wird seitdem verschachtelt gesendet, siehe Abschnitt 3.
  * **Wo `enableThinking` wirkt:** beim Ollama- und beim OpenAI-kompatiblen Weg als echter Schalter am Anbieter, zusätzlich überall bei den Inferenz-Parametern (`max_tokens`). Bei Mistral seit 23.11.2026 ebenfalls über `reasoning_effort` (siehe Abschnitt 3); Modelle ohne Eintrag in `mistral-denkschalter.ts` bekommen kein Feld.
  * **Kontextfenster bei langen Prüfungen — 64k-Stufe (seit 13.11.2026):** Prompt und Ausgabe teilen sich bei Ollama EIN Fenster (`num_ctx`), die Ausgabe bekommt den Rest. Die automatische Stufung (8k / 16k / 32k) endete bei 32k. An einer IHK-Zwischenprüfung mit 13 Teilaufgaben (Prompt ≈ 13.900 Tokens) blieben so 15.254 Tokens für Denken und Antwort; `qwen3.8` dachte alle Aufgaben durch und wurde beim Aufschreiben in Aufgabe 3.3 abgeschnitten (Mitschnitt: `done_reason: length`). Gebraucht waren 15.754. Seitdem gilt: Denkt das Modell und blieben im 32k-Fenster weniger als `MINDEST_AUSGABE_BEIM_DENKEN` (24.000, bis 22.12.2026: 20.000) Tokens für die Ausgabe, wird `num_ctx` auf 65.536 gesetzt. Angehoben, weil bei 16 Teilaufgaben gut 20.000 Tokens frei blieben und trotzdem 6 von 13 Antworten abbrachen; mit 64k brach keine mehr an der Längengrenze ab. Kurze Arbeiten bleiben bei 32k, eine ausdrücklich eingestellte Kontextgröße gilt unverändert. Gemessen auf dem KI-Server: +600 MiB (`qwen3.8`) bzw. +900 MiB (`qwen3.6:35b`) Grafikspeicher, beides vollständig auf der GPU, Ladezeit unverändert. Auf kleineren GPUs ungemessen — dort lagert Ollama notfalls aus und wird langsamer statt abzuschneiden.
  * **Abgeschnittene Antworten (seit 13.11.2026):** Alle drei Anbieter melden das Erreichen der Längengrenze (`done_reason` bzw. `finish_reason` = `length`, bei Mistral auch `model_length`). Die Teilantwort bleibt erhalten (Entscheidung 18.08.2026: „acht von zehn Aufgaben bewertet“ statt Totalverlust), wird aber am Ergebnis vermerkt (`antwortAbgeschnitten`). Die Zuordnung verwirft die zuletzt angefangene Aufgabe — deren Punkte können fehlen und würden sonst als 0 gelesen — und beschriftet alle nicht bewerteten Aufgaben mit „Längengrenze abgeschnitten, bitte erneut korrigieren“ statt „nicht erkannt“. Code: `src/lib/ai/laengengrenze.ts`.
  * **Strukturfehler in der Antwort (seit 22.12.2026):** `qwen3.8` antwortet beim Denken ohne JSON-Vorgabe und vertippt sich in langen Antworten gelegentlich an der Struktur; bis dahin ging dann die ganze Korrektur verloren. Als letzte Stufe, wenn sonst nichts lesbar ist, repariert `parseLlmJson` drei eindeutige Fälle: fehlendes Anführungszeichen vor einem Schlüssel, Liste mit `}` statt `]` geschlossen, leeres Objekt im Objekt. Gilt für alle Anbieter. Teilaufgaben, die das Modell nicht geschrieben hat, entstehen dabei nicht — sie erscheinen als „nicht erkannt“. Code: `src/lib/ai/llm-json-struktur.ts`.

---

## 5. OCR-Strategie: Der Umschalter »Hohe Genauigkeit« 🖋️

> [!IMPORTANT]
> **Kurzfassung:** Die Schalterstellung *aus* ist für **Mistral OCR** vorgesehen. Für Handschriften reicht dessen Qualität derzeit nicht, deshalb läuft Handschrift ausschließlich über Qwen/Mittwald (Schalter *an*). Ein automatischer Rückfall existiert bewusst nicht.

### Was der Schalter tut

| Stellung | Bilderkennung | Korrektur |
| :--- | :--- | :--- |
| **Aus** (Standard) | Mistral, dedizierter Endpunkt `POST /v1/ocr`, Modell `MISTRAL_OCR_MODEL` | Mistral `mistral-medium-latest` |
| **An** (Hohe Genauigkeit) | Qwen 3.6 über Mittwald (`/chat/completions` mit `image_url`) | Qwen 3.6 über Mittwald |

Entscheidungsstellen im Code: Sichtbarkeit in `BatchHeader.tsx` (`!isLocalInstance() && provider === 'mistral'`), OCR-Routing in `extract-image.ts`, Korrektur-Routing in `ai-correct.ts`.

**Warum es den Schalter nur im SaaS gibt:** Auf Desktop- und Community-Instanzen wählt der Betreiber sein Modell ohnehin direkt in den Einstellungen — eine „Eskalation" wäre dort sinnlos. Der Schalter ist die einzige Schreibstelle für `ocrStrategy`, und der Batch-Store hält den Wert nur im Speicher (kein `persist`, Vorgabe `'standard'`). Auf lokalen Instanzen kann `isComplex` daher **strukturell nie** `true` werden. Wer diese Annahme ändert, muss die Routing-Bedingungen in beiden Endpunkten erneut prüfen.

### Warum Mistral OCR die Handschrift derzeit nicht trägt

`MISTRAL_OCR_MODEL` zeigt auf `mistral-ocr-latest`. Dieser Alias ist inzwischen auf die **vierte OCR-Generation** weitergerollt (`mistral-ocr-4-1`); die ursprüngliche Ablehnungsentscheidung fiel noch gegen eine ältere Generation. Ein erneuter Test am 10.08.2026 gegen `tests/fixtures/schuelerloesung.pdf` (echte Handschrift, 4 Seiten, ~59 s) zeigt:

* Seitenstruktur und Aufgabenzuordnung werden zuverlässig erkannt.
* Auf **Wortebene** bricht die Erkennung an genau den fachlich tragenden Stellen: „auf alle Datenträger verteilt" wurde zu „auf alle Daten-träge verkelt", „Vorteil: Höhere Geschwindigkeit" zu „vorkel: Höher Geschwindigkeit".

Für eine Bewertung ist das disqualifizierend: Ein verlesener Fachbegriff kostet den Schüler den Punkt. Mistral OCR bleibt damit für getippte und sauber gescannte Dokumente gesetzt, für Handschrift jedoch nicht ausreichend.

### Bewusste Entscheidung: kein Rückfall

Fällt Mittwald aus (ungültiger Schlüssel, erschöpftes Kontingent, Nichterreichbarkeit), weicht Koreki **nicht** selbsttätig auf Mistral OCR aus. Handschrift-Erkennung ist damit von Mittwald einfach abhängig — ein bekannter Single Point of Failure, kein Versehen.

Begründung:

1. **Prinzipientreue:** Ein automatischer Wechsel wäre ein stiller Fallback und widerspricht der Leitplanke »Keine stillen Fallbacks« im Abschnitt *Community Mode & Multi-User Isolation*. Bei einer Bewertung wiegt das schwerer als bei einer Verbindung — die Lehrkraft bekäme eine Note, die auf schlechter erkanntem Text beruht, ohne es zu bemerken.
2. **Die Qualität trägt es nicht:** Ein Sicherheitsnetz, das systematisch Fachbegriffe verfälscht, ersetzt einen Ausfall durch einen schwerer erkennbaren Fehler.
3. **Der Ausfall ist inzwischen lesbar:** Seit der Vereinheitlichung der Fehlerübersetzung (`provider-error.ts`) meldet ein Anbieter-Ausfall sich als **502** mit klarem Text („Zugang abgelehnt … Kontingent aufgebraucht") statt als generischer 500. Die Lehrkraft kann den Schalter bewusst ausschalten und mit Standard-OCR weiterarbeiten.

> [!NOTE]
> **Auslöser zur Neubewertung:** Sobald Mistral eine neue OCR-Generation veröffentlicht (`mistral-ocr-5*` oder ein neuer `-latest`-Alias), ist der Test oben zu wiederholen. Trägt die Handschrift-Qualität dann, kann diese Entscheidung fallen — dann aber als *sichtbarer* Rückfall mit Markierung der betroffenen Abgaben, nicht als stiller.

Der auskommentierte Vision-Zweig in `extract-image.ts` stammt aus der Zeit vor Qwen: Mistrals `vision`-Aktion läuft über `/chat/completions` mit `mistral-large-latest` und ist **nicht** der OCR-Pfad. Er ist bewusst stillgelegt, nicht vergessen.

---

## 6. Desktop Hardening: Der Generic AI Proxy 🛡️

Aufgrund der **Same-Origin-Policy (SOP)** im Browser können Custom-KI-Endpunkte oft nicht direkt aus der Webview aufgerufen werden (CORS-Fehler).

*   **Lösung:** Koreki nutzt ein generisches Proxy-Kommando im Rust-Backend (`src-tauri/src/lib.rs`).
*   **Mechanismus:** `execute_ai_proxy_command` nimmt den Request entgegen, führt ihn nativ im OS aus (Bypass) und reicht das Ergebnis an das Frontend zurück.
*   **Security:** Der Proxy erzwingt TLS, erlaubt aber (optional konfiguriert) `danger_accept_invalid_certs` für interne Schulnetzwerke.

---

## 7. Konfiguration (Operations)

### SaaS Environment Variables
Für die globale Bereitstellung von Mittwald/Qwen im SaaS-Modus sind folgende Variablen erforderlich:
*   `MITTWALD_API_KEY`: Globaler Schlüssel für den Standard-Reasoning-Provider.

---
*Dokument ID: KOREKI-TECH-012 | Revision: 1.2* 🏛️
