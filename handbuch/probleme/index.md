# Probleme lösen

Hier stehen die Stolpersteine, die am häufigsten vorkommen — jeweils mit der Meldung, die du siehst, und was du tun kannst.

## Installation {#installation}

### Windows warnt beim Start des Installers

Windows zeigt bei neuen Programmen oft „Der Computer wurde durch Windows geschützt“. Das liegt daran, dass Koreki noch selten heruntergeladen wird, nicht an einem Fehler in der Datei.

**Was tun:** Klicke auf **Weitere Informationen** und dann auf **Trotzdem ausführen**. Lade den Installer nur von der [offiziellen Download-Seite](https://github.com/koreki-org/koreki/releases).

## KI-Verbindung {#ki-verbindung}

### „Ollama konnte nicht erreicht werden. Läuft die App?“ {#ollama-nicht-erreichbar}

Koreki findet Ollama unter der eingetragenen Adresse nicht. In der Community-Version steht hier stattdessen, dass der **KI-Server** nicht erreichbar ist: Dort fragt der Koreki-Server nach, nicht dein Browser.

1. Prüfe, ob Ollama läuft. Unter Windows siehst du das Lama-Symbol unten rechts in der Taskleiste. Fehlt es, starte Ollama aus dem Startmenü.
2. Prüfe in den Einstellungen von Koreki die **Ollama Adresse**. Läuft Ollama auf demselben Rechner, lautet sie `http://127.0.0.1:11434`.
3. Läuft Ollama auf einem anderen Rechner, etwa dem Schulserver, muss dieser im Netz erreichbar sein. Das richtet die Person ein, die den Server betreut.

### „… ist noch nicht geladen“ oder „Das Modell … ist bei Ollama nicht geladen“ {#modell-fehlt}

Koreki erreicht Ollama, aber das Modell fehlt dort. Koreki bewertet dann nichts, statt unbemerkt ein anderes Modell zu nehmen. Klicke in den Einstellungen unter dem gewählten Modell auf **Laden**. Es ist mehrere Gigabyte groß; der Download dauert eine Weile. Danach startest du die Korrektur noch einmal. In einer Schulinstallation macht das die Administration.

### Der Download eines Modells bricht ab {#modell-laden}

Was schon geladen ist, bleibt erhalten. Klicke noch einmal auf **Laden**, dann geht es an derselben Stelle weiter. Kommt die Meldung wieder, steht der Grund dabei:

- **Nicht genug Speicherplatz:** Mach auf dem Rechner Platz, auf dem Ollama läuft.
- **Ollama ist zu alt:** Installiere dort die neueste Version von [ollama.com](https://ollama.com/download).
- **Der Rechner kommt nicht ins Internet:** Oft sperrt das Schulnetz den Download. Ollama lädt von `registry.ollama.ai`.

### „Der KI-Anbieter hat den Zugang abgelehnt“

Bei DeutschlandGPT, Mittwald oder Mistral: Der Schlüssel ist ungültig oder abgelaufen, oder das Kontingent beim Anbieter ist aufgebraucht. Erstelle beim Anbieter einen neuen Schlüssel und trage ihn in den Einstellungen ein.

### „Beim KI-Anbieter ist das Guthaben aufgebraucht“

Dein Guthaben ist leer, oder der Schlüssel hat sein Monats- oder Tageslimit erreicht. Bei DeutschlandGPT öffnest du die Abrechnung über **Guthaben aufladen** in den Einstellungen; das Limit änderst du dort beim Schlüssel im Tab **Limits**. Danach startest du die Korrektur einfach noch einmal.

### „Der KI-Server … ist nicht erreichbar“

Koreki kommt nicht bis zum KI-Server durch. Hinter dem Satz steht immer, woran es lag:

- **Beim Verbindungsaufbau kam keine Antwort:** Der Server ist aus oder vom Netz getrennt. Liegt er in der Schule und du arbeitest von zu Hause, prüfe die VPN-Verbindung.
- **Der Server lehnt die Verbindung ab:** Der Rechner ist erreichbar, aber der KI-Dienst läuft nicht. Bei Ollama: Starte die Ollama-App dort.
- **Die Adresse ist unbekannt:** Prüfe in den Einstellungen die **Ollama Adresse** auf Tippfehler.
- **5 Minuten lang keine Antwort** oder **Verbindung mitten in der Arbeit getrennt:** Der Server ist ausgelastet, etwa weil gerade jemand anderes korrigiert, oder er wurde neu gestartet. Warte und versuche es erneut.

### „Der KI-Anbieter ist derzeit nicht erreichbar“

Der Anbieter ist kurz überlastet oder deine Internetverbindung ist weg. Warte einen Moment und versuche es erneut.

### Hinweis: „Diese Kombination ist nicht gegen den Referenzsatz gemessen“

Koreki ist mit **Qwen 3.6**, **Qwen 3.8** und **Qwen 4** über Ollama geprüft, jeweils in genau einer Fassung. Ein anderer Name im Modellfeld, etwa `qwen4:latest` statt `qwen4:35b-a3b-q4_K_M`, gilt deshalb als nicht gemessen. Nutzt du ein anderes Modell oder einen anderen Weg, funktioniert die Korrektur trotzdem — der Hinweis sagt nur, dass für diese Kombination keine Messung vorliegt. Prüfe die Vorschläge dann besonders sorgfältig.

### Die Korrektur ist sehr langsam

Mit einer KI auf dem eigenen Rechner hängt das Tempo fast nur an der Grafikkarte. Ohne leistungsfähige Grafikkarte rechnet der Prozessor, und eine Arbeit kann sehr lange dauern. Abhilfe: ein Rechner mit passender Grafikkarte, ein Schulserver — oder ein Anbieter in der EU, siehe [KI verbinden](/erste-schritte/ki-verbinden).

## Korrektur {#korrektur}

### „Korrigieren“ lässt sich nicht anklicken

Meist liegt einer dieser Fälle vor:

- **Scans sind noch nicht gelesen.** Klicke zuerst auf **Bilderkennung**, siehe [Scans lesen lassen](/korrigieren/ablauf#bilderkennung).
- **Bei einer Arbeit steht „Typ wählen“.** Koreki weiß nicht, ob es ein Scan oder digitaler Text ist. Klicke auf das Abzeichen und wähle.
- **Keine Arbeit ist angehakt** oder alle sind schon korrigiert — dann steht auf dem Knopf „Alle korrigiert“.

### Koreki hat etwas falsch gelesen

Verbessere den Text direkt in der Arbeit: In der Prüfansicht steht links die **Erkannte Schülerlösung** mit einem Stift zum Bearbeiten. Lass die Arbeit danach neu korrigieren. Fehlt viel, lohnt ein neuer Scan: gerade, hell, mindestens 300 dpi.

### Eine Aufgabe fehlt im Vorschlag

1. Sieh in der **Musterlösung** nach, ob die Aufgabe in der Aufgabenstruktur steht. Fehlt sie dort, ergänze sie — Koreki bewertet nur, was dort steht.
2. Hast du die Musterlösung nachträglich geändert, gleiche die Arbeiten mit **Aufgaben-Sync** an.
3. Korrigiere die betroffene Arbeit einzeln neu — mit dem Symbol rechts an der Arbeit.

### „Die KI hat eine leere Antwort zurückgegeben“ oder „… hat die Antwort abgebrochen“

Das Modell hat unterwegs aufgehört — oft, weil der Rechner an seiner Grenze ist oder der KI-Server neu gestartet wurde. Korrigiere die Arbeit einzeln erneut. Passiert es immer wieder, schließe andere Programme oder starte Ollama neu.

### Die Punkte passen grundsätzlich nicht

Ist Koreki durchweg zu streng, zu großzügig oder gewichtet falsch, liegt das selten an einer einzelnen Arbeit. Das stellst du unter [Bewertung anpassen](/bewertung/) ein — und gleichst einzelne Ausreißer in der Prüfansicht von Hand aus.

## Problem melden {#melden}

Hilft nichts davon, melde das Problem: in Koreki über das **?** unten in der Seitenleiste (auf dem Handy über **☰**) und **Problem melden**. Es öffnet sich eine Seite auf GitHub.

Hilfreich sind:

- die **Version** — sie steht im selben Menü ganz unten,
- welche KI du nutzt (Ollama mit welchem Modell, DeutschlandGPT, Mittwald oder Mistral),
- was du getan hast und welche Meldung erschien, gern mit Bildschirmfoto.

::: danger Keine Schülerarbeiten anhängen
Eine Meldung auf GitHub ist öffentlich. Hänge nie eine echte Schülerarbeit, einen Namen oder ein Bildschirmfoto mit Schülerdaten an. Nutze zur Not die **Demo**, um den Fehler zu zeigen.
:::
