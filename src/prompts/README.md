# Landkarte der Prompts

Jede Vorlage unter `src/prompts/` steht hier genau einmal: wann sie geladen wird, auf welcher Schicht und was drinsteht. Wer eine Vorlage anlegt, löscht oder verschiebt, trägt das hier ein. `tests/unit/prompt-landkarte.test.ts` prüft, dass die Tabelle vollständig ist und dass jede Datei auch benutzt wird.

Was das Modell am Ende wirklich bekommt, steht als Abbild unter `tests/fixtures/prompt-abbild/` (Erneuern: `npm run test:prompt-abbild:erneuern`).

**Schichten** (Skill `prompt-engineering` §2): **Kern** gilt immer und ist nicht abschaltbar. **Kulanz** ist ein Skill, den die Lehrkraft an- oder abschaltet. **Profil** ist ein Expertise-Profil. **Modell** ist ein Zusatz für eine bestimmte Modellfamilie. **Nebenweg** gilt nur für Aufgaben mit Rechengraph oder ohne Bewertungskriterien.

**Grundregel:** Eine Regel steht an genau einem Ort. Der Code setzt nur Tatsachen ein (Aufgabennamen, Punktzahlen, Sandbox-Befunde), keine Anweisungen.

## 1. Bilderkennung

| Datei | Schicht | Inhalt |
|---|---|---|
| `core/default/vision/system.md` | Kern | Handschrift und Scans abschreiben, Unsicherheiten markieren |
| `core/default/vision/user.md` | Kern | Auftrag für eine Seite |
| `core/default/vision/haelften.md` | Kern | Nicht bei Mistral: Die Seite kommt in zwei Hälften (`src/lib/bild-zuschnitt.ts`) |

## 2. Musterlösung einlesen

| Datei | Schicht | Inhalt |
|---|---|---|
| `core/default/analyze-and-clean/system.md` | Kern | Musterlösung in Aufgaben mit Punkten zerlegen |
| `core/default/analyze-and-clean/user.md` | Kern | Auftrag mit dem Text der Musterlösung |
| `core/specialized/gemma4/analyze-and-clean/guard.md` | Modell | Zusatz für Gemma |
| `core/default/calc-trace-generation/system.md` | Kern | Aus einer Rechenaufgabe Zielwerte und Bewertungskriterien ableiten |
| `core/default/bausteine/formeln.md` | Kern | Baustein: Formeln in `$` einschließen (auch in 3.) |
| `core/default/bausteine/tabellen.md` | Kern | Baustein: Tabellen als Markdown (auch in 3.) |

## 3. Schülerarbeit zuordnen

| Datei | Schicht | Inhalt |
|---|---|---|
| `core/default/analyze-and-map/system.md` | Kern | Schülertext den Aufgaben der Musterlösung zuordnen |
| `core/default/analyze-and-map/user.md` | Kern | Auftrag mit Schülertext und Aufgabenliste |
| `core/specialized/gemma4/analyze-and-map/guard.md` | Modell | Zusatz für Gemma |
| `core/default/eintragungen/zuordnung.md` | Kern | Nur wenn der Text `[EINTRAGUNG]` enthält: Zeichnungen in Diagrammen |

## 4. Rechenweg auslesen (für die Sandbox)

| Datei | Schicht | Inhalt |
|---|---|---|
| `calc-trace/rechenweg-auslesen.md` | Kern | Rechenschritte des Schülers als nachrechenbare Ausdrücke, ohne zu korrigieren |
| `calc-trace/extraction.md` | Kern | Älterer Weg: einzelne Variablen statt Schritte auslesen |
| `core/default/variable-extraction/system.md` | Kern | Variablen für den Rechengraphen auslesen |
| `core/default/variable-extraction/user.md` | Kern | Auftrag dazu |

*Offen (27.11.2026):* `calc-trace/extraction.md` und `core/default/variable-extraction/system.md` sind fast wortgleich. Beide lesen Variablen aus, einmal für den älteren Rechenketten-Weg, einmal für den Rechengraphen. Zusammenlegen, sobald jemand ohnehin am Rechengraphen arbeitet.

## 5. Korrektur

Reihenfolge im fertigen Prompt: Kern-Prompt → Expertise-Profil → aktive Skills → Aufgabenliste → **einmal** die Regeln für Rechenaufgaben → je Rechenaufgabe die Kriterien mit Sandbox-Befund. Im User-Teil: Musterlösung, Erfahrungsschatz, Schülerarbeit.

Die Regeln stehen vor den Kriterienlisten, nicht dahinter (gemessen 28.11.2026). Hinter jeder einzelnen Liste wiederholt, kosteten sie bei vielen Rechenaufgaben mehr als die Hälfte des Prompts. Einmal am Ende ließ das Modell Formel-Urteile häufiger kippen.

| Datei | Schicht | Inhalt |
|---|---|---|
| `core/default/correction/system.md` | Kern | Rolle, JSON-Format, Listen-Aufgaben, Konfidenz, Schutz vor Anweisungen im Schülertext |
| `core/default/correction/user.md` | Kern | Rahmen für Musterlösung und Schülerarbeit |
| `core/default/correction/aufgabenliste.md` | Kern | An die Aufgabenliste halten |
| `core/default/correction/rechenaufgaben.md` | Kern | **Alle Regeln für Rechenaufgaben**, einmal pro Prompt: Sandbox-Befunde bindend, Erwartungshorizont verteilt die Punkte, was eine Formel ist, Kriterien 0 oder voll, Notizzettel, Summe |
| `core/default/correction/erfahrungsschatz-kopf.md` | Kern | Wie die Beispiele aus dem Erfahrungsschatz zu nutzen sind |
| `core/default/correction/erfahrungsschatz-ohne-aufgabe.md` | Kern | Beispiele ohne Aufgabenzuordnung |
| `core/default/eintragungen/korrektur.md` | Kern | Nur wenn der Text `[EINTRAGUNG]` enthält: Zeichnungen bewerten |
| `core/specialized/gemma4/correction/guard.md` | Modell | Zusatz für Gemma |
| `skills/math-consecutive-errors.md` | Kulanz | Folgefehler und Selbstkorrektur |
| `skills/math-formula-concept.md` | Kulanz | Formelstrenge: falsche Symbole, Einheit statt Größe, erlaubte Synonyme, linke Seite |
| `skills/math-substitution-units.md` | Kulanz | Einsetzen und Einheiten: was ein Einsetzfehler ist, wie weit ein Einheitenfehler reicht |
| `skills/calc-vlsm.md` | Kulanz | Netzwerk-Aufgaben (VLSM) |
| `skills/orthography-lenient.md` | Kulanz | Rechtschreibung nicht werten |
| `skills/marks-classic.md` | Kulanz | Korrekturzeichen (allgemein) |
| `skills/marks-bayern.md` | Kulanz | Korrekturzeichen (Bayern) |
| `skills/marks-nrw.md` | Kulanz | Korrekturzeichen (NRW) |
| `skills/feedback-general.md` | Kulanz | Feedback-Stil allgemein |
| `skills/feedback-sandwich.md` | Kulanz | Feedback nach der Sandwich-Methode |
| `expert-profiles/standard.md` | Profil | Allgemeine Korrektur |
| `expert-profiles/mathe-logik.md` | Profil | Mathematik und Logik |
| `expert-profiles/informatik.md` | Profil | Informatik |
| `expert-profiles/wirtschaftskunde.md` | Profil | Wirtschaftskunde |
| `expert-profiles/gemeinschaftskunde.md` | Profil | Gemeinschaftskunde |
| `expert-profiles/geschichte.md` | Profil | Geschichte |
| `expert-profiles/ethik.md` | Profil | Ethik |

### 5a. Nebenwege der Korrektur

Nur für Aufgaben mit Rechengraph oder Rechenaufgaben ohne Bewertungskriterien (selten — Kriterien entstehen beim Einlesen der Musterlösung).

| Datei | Schicht | Inhalt |
|---|---|---|
| `core/default/correction/nebenwege/calc-trace-template.md` | Nebenweg | Rechenaufgabe ohne Kriterien: Befund und Teilpunkt-Regeln |
| `core/default/correction/nebenwege/calc-trace-status-hybrid.md` | Nebenweg | Status-Satz dazu, wenn das Modell die Punkte vergibt |
| `core/default/correction/nebenwege/calc-trace-fiktive-werte.md` | Nebenweg | Werte, die nur durch einen Rechenfehler stimmen |
| `core/default/correction/nebenwege/hybrid-header.md` | Nebenweg | Kopf, wenn das Modell die Punkte vergibt |
| `core/default/correction/nebenwege/auto-header.md` | Nebenweg | Kopf, wenn die Engine die Punkte festlegt (Netzwerk-Aufgaben) |
| `core/default/correction/nebenwege/auto-instruction.md` | Nebenweg | Vorgegebene Punktzahl übernehmen und begründen |
| `core/default/correction/nebenwege/fallback-instruction.md` | Nebenweg | Vorgaben, die der Schüler nicht aufgeschrieben hat |
| `core/default/correction/nebenwege/graph-status-hybrid.md` | Nebenweg | Status-Satz zum Rechengraphen |

## 6. Rechengraph erstellen

| Datei | Schicht | Inhalt |
|---|---|---|
| `graph-generation/system.md` | Kern | Bewertungsgraph aus einer Musterlösung erzeugen |
| `graph-generation/user.md` | Kern | Auftrag dazu |
| `graph-generation/refine-system.md` | Kern | Bestehenden Graphen nach Anweisung der Lehrkraft ändern |
| `graph-generation/refine-user.md` | Kern | Auftrag dazu |

## 7. Weitere Werkzeuge

| Datei | Schicht | Inhalt |
|---|---|---|
| `core/default/anonymize/system.md` | Kern | Schülerantwort für den Erfahrungsschatz anonymisieren, im Ton einer Schülerantwort |
| `second-opinion/system.md` | Kern | Zweitmeinung zu einer einzelnen Bewertung im Gespräch mit der Lehrkraft |
| `second-opinion/user.md` | Kern | Auftrag dazu |
| `gesamtfeedback/system.md` | Kern | Gesamtfeedback einer Arbeit an die Änderungen der Lehrkraft anpassen |
| `gesamtfeedback/user.md` | Kern | Auftrag dazu |
| `student-simulator/system.md` | Kern | Testantworten in verschiedenen Schülertypen erzeugen |
| `student-simulator/user.md` | Kern | Auftrag dazu |
