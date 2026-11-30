---
name: handbuch
description: Das Handbuch für Lehrkräfte und Schul-IT unter hilfe.koreki.org — wann es mitgeändert wird, wie man schreibt, was hinein gehört und was nach docs/
---

# Skill: Handbuch (hilfe.koreki.org)

Gilt für alles unter [handbuch/](../../../handbuch/) und für jede Änderung an der App, die man auf dem Bildschirm sieht.

## 1. Drei Orte, drei Leserschaften

| Ort | Für wen | Frage |
| :--- | :--- | :--- |
| `handbuch/` → hilfe.koreki.org | Lehrkräfte, Schul-IT | *Wie benutze ich es?* |
| `docs/` | Entwickler | *Wie ist es gebaut, und warum?* |
| `compliance/` (privat) | Behörden, Betreiber | bleibt eigenständig, verweist nicht auf die beiden anderen |

**Betriebsanleitung und Handbuch.** Die Betriebsanleitung (`src/legal/betriebsanleitung_v*.md`, Art. 13 KI-VO) ist die **verbindliche** Fassung. Sie ist versioniert, von Andreas freigegeben und wird mit der App ausgeliefert. Zuständig sind der `product-manager` und der Skill `eu-ai-act`. Für jede Tatsache mit rechtlichem Gewicht ist sie die Quelle: Zweck, Grenzen, Genauigkeit, menschliche Aufsicht, Kennzeichnung, Datenflüsse, Formate und Mengengrenzen. Das Handbuch darf solche Tatsachen in einfachen Worten wiederholen, ihr aber **nie widersprechen**. Ändert sich so eine Tatsache, kommt zuerst die Betriebsanleitung (neue Fassung mit Freigabe), danach das Handbuch. Das Handbuch darf auf die Betriebsanleitung verweisen, umgekehrt nie (Skill `eu-ai-act` §4). *(Wächter für die Werte, die im Code stehen: `tests/unit/angaben-synchron.test.ts`)*

**Datenschutz-Unterlagen sind die zweite Quelle.** Für Datenflüsse, Auftragsverarbeitung und die Pflichten der Schule gilt dieselbe Regel wie für die Betriebsanleitung. Quelle sind diese Dokumente, das Handbuch folgt ihnen und widerspricht nie:

| Dokument | Gilt für | Was dort steht |
| :--- | :--- | :--- |
| `docs/user-guides/datenschutz-paket-schulen.md` | Desktop, Community | Schritte für die Schule (Verarbeitungsverzeichnis, Folgenabschätzung, Eltern und Schüler informieren, Lehrkräfte einweisen). Daraus wird die Word-Datei erzeugt (`npm run docs:datenschutz-word`). |
| `src/pages/privacy.tsx` | gehosteter Dienst | Datenschutzerklärung |
| `src/legal/avv_v*.md`, `src/legal/tom_v*.md` | gehosteter Dienst | Auftragsverarbeitung, technische und organisatorische Maßnahmen |

Berührt ein Handbuch-Kapitel diese Themen, betrifft das vor allem „Namen auf dem Blatt“, „KI verbinden“ und „Koreki für die ganze Schule“. Dann werden die Aussagen vor dem Schreiben mit diesen Dokumenten abgeglichen. Ändert sich ein Datenfluss im Code, zum Beispiel ein neuer KI-Anbieter oder ein neuer Empfänger, werden zuerst die Dokumente angepasst. Rechtstexte (Datenschutzerklärung, AVV, TOM) gibt Andreas frei, wie die Betriebsanleitung. Das Handbuch kommt danach. Die Rechtstexte bleiben förmlich (`koreki-design-system` §2). Das Handbuch duzt.

Jeder Inhalt hat **genau einen** Ort. Berühren sich zwei, verweist einer auf den anderen — nie kopieren. Das Handbuch erklärt nie, warum etwas technisch so gebaut ist; `docs/` erklärt nie, wo man klickt. `docs/user-guides/` wird nicht weiter befüllt.

## 2. Wann das Handbuch mitgeändert wird

Wer einen **sichtbaren Ablauf oder eine Beschriftung** ändert, prüft das passende Kapitel im selben Commit:

| Bereich der App | Kapitel |
| :--- | :--- |
| Musterlösung, Upload, Alle Arbeiten, Bilderkennung, Schwärzen | `korrigieren/ablauf.md`, `datenschutz/namen.md` |
| Prüfansicht, Öffnen und Blättern, „KI unsicher“, KI-Vertrauen, Kulanz | `korrigieren/vorschlaege-pruefen.md` |
| Export-Leiste, Slips, `.koreki` | `korrigieren/exportieren.md` |
| Expertise, Skills, Erfahrungsschatz, Intelligenz (alle vier Familien) | `bewertung/index.md` |
| KI-Setup, Ollama, Mittwald, Mistral | `erste-schritte/ki-verbinden.md`, `probleme/index.md` |
| Seitenleiste (Einträge, Profile, **?**, Zahnrad) | `korrigieren/vorschlaege-pruefen.md`, `bewertung/index.md`, `probleme/index.md`, `schule/index.md` |
| Fehlermeldungen an Lehrkräfte | `probleme/index.md` |
| Installer (`scripts/cli`), Docker, Keycloak | `schule/index.md`, `erste-schritte/installieren.md` |
| Kurzanleitung (`QuickStartModal.tsx`) | folgt wörtlich den Schritten in `korrigieren/ablauf.md` |

## 3. Wie man schreibt

- **du**, Deutsch, kurze Sätze. Begriffe aus der Tabelle in `koreki-design-system` §2 (Expertise, Vorschlag, Bilderkennung …) — kein „OCR“, „Prompt“, „Inferenz“.
- **Bezeichnungen wörtlich aus dem Code**, fett: **Korrigieren**, **Bilderkennung**. Jede Aussage über Verhalten ist am Code geprüft, bevor sie dasteht. Was nicht geprüft ist, sagt das („in der Regel“).
- **Keine Zahl ohne Beleg** (`marketing-communication` §3). Keine Vollautomatik andeuten — Koreki macht Vorschläge, die Lehrkraft entscheidet.
- **Ehrlich über Grenzen.** Wo eine Funktion weniger schützt oder kann, als ihr Name vermuten lässt, steht das im Text (Beispiel: der PIN der Slips, die lineare Einschätzung).
- **Bilder** nur aktuelle App-Aufnahmen mit echtem Inhalt, gerahmt mit `{.app-bild}`.
- Hell, kein Dark Mode — `appearance: false` in `.vitepress/config.mts` bleibt.

## 4. Links aus der App

Die App verlinkt nur über [src/lib/handbuch.ts](../../../src/lib/handbuch.ts) (`oeffneHandbuch`, Tooltip-Prop `handbuch`), immer im Browser des Systems, nie im Koreki-Fenster. Jede Stelle zeigt auf eine **feste Sprungmarke** `## Überschrift {#marke}`.

*(Wächter: `tests/unit/handbuch-links.test.ts` — Seite und Marke müssen existieren. Tote Links innerhalb des Handbuchs lassen den VitePress-Build scheitern.)*

## 5. Bauen und veröffentlichen

- Lokal: `npm --prefix handbuch run dev` (Port 5173, in `.claude/launch.json` als `handbuch`).
- Jeder Push auf `main`, der `handbuch/**` berührt, baut und veröffentlicht über `.github/workflows/handbuch.yml`.
- Neues Kapitel: Datei anlegen, in die `sidebar` in `.vitepress/config.mts` eintragen, bauen.
