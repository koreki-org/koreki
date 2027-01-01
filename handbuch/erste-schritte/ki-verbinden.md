# KI verbinden

Koreki bringt keine eigene KI mit. Du wählst, wer die Arbeiten liest und bewertet. Dafür gibt es zwei Wege.

## Weg 1: Auf deinem eigenen Rechner (Ollama)

Die KI läuft auf deinem Gerät. **Keine Schülerarbeit verlässt deinen Rechner.**

- **Du brauchst** einen Rechner mit leistungsfähiger Grafikkarte (NVIDIA oder Apple). Ohne sie ist die Korrektur sehr langsam.
- **Für Qwen 3.8** sollte die Grafikkarte 24 GB Speicher haben. Mit weniger dauert eine Arbeit sehr lange oder wird gar nicht fertig. Dann ist ein Anbieter in der EU der bessere Weg.
- **Platz auf der Festplatte:** etwa 28 GB für Ollama und das Modell.

**Koreki Desktop unter Windows** richtet alles selbst ein. Beim ersten Start fragt es, welche KI du nutzen willst:

1. Wähle **Auf diesem Rechner**. Koreki sagt dir vorher, ob deine Grafikkarte ausreicht.
2. Klicke auf **Herunterladen und einrichten**. Fehlt Ollama, lädt Koreki es und öffnet dessen Fenster. Klick dort auf **Install**.
3. Koreki lädt das Modell und macht einen kurzen Test. Du kannst währenddessen die Demo ansehen, nur Koreki muss geöffnet bleiben. Mit **Anhalten** unterbrichst du, mit **Weiterladen** geht es an derselben Stelle weiter.

Hast du die Einrichtung übersprungen, öffnest du sie in den Einstellungen unter **Ollama Lokal** mit **Einrichten**. Den Knopf siehst du, solange Ollama nicht erreichbar ist.

**In der Community-Version** fragt der Installationsassistent bei einer neuen Installation nach der KI: [Welche KI soll Koreki nutzen?](/schule/#ki-auswahl)

**Koreki Desktop unter Linux und bestehende Community-Installationen:** Ollama installierst du einmal selbst.

1. [Ollama herunterladen](https://ollama.com/download) und installieren.
2. In Koreki die Einstellungen öffnen und unter **KI-Anbieter** den Eintrag **Ollama Lokal** wählen.
3. Das empfohlene Modell wählen — aktuell **Qwen 3.8** — und darunter auf **Laden** klicken. Der Download ist knapp 18 GB groß. Du kannst die Einstellungen dabei schließen, nur Koreki muss offen bleiben. Mit **Anhalten** unterbrichst du; beim nächsten **Laden** geht es an derselben Stelle weiter.

Ist dir die Korrektur mit Qwen 3.8 zu langsam, nimm **Qwen 4**: Es arbeitet deutlich schneller, gibt aber öfter Punkte für Antworten, die nur ungefähr zur Musterlösung passen. Prüfe volle Punktzahlen dann besonders genau.

### Ollama auf einem anderen Rechner {#anderer-rechner}

Zum Beispiel auf dem KI-Rechner deiner Schule. Trage dessen Adresse ein: bei der Einrichtung unter **Auf einem anderen Rechner im Netz**, später in den Einstellungen unter **Ollama Adresse**. Das Modell wird dann dort geladen und gespeichert, nicht auf deinem Gerät.

Findet Koreki dort kein Ollama, prüfe drei Dinge:

1. **Ollama ist auf dem KI-Rechner installiert und läuft.**
2. **Ollama ist im Netz freigegeben.** Ab Werk antwortet es nur dem eigenen Rechner. Wer den KI-Rechner betreut, setzt dort die Umgebungsvariable `OLLAMA_HOST` auf `0.0.0.0` und startet Ollama neu. Auch die Firewall muss den Anschluss 11434 zulassen.
3. **Du bist im selben Netz.** Von zu Hause brauchst du das VPN der Schule.

::: warning Nur im eigenen Netz freigeben
Ollama hat keine Anmeldung. Wer es erreicht, kann es benutzen. Gib es deshalb nie ins Internet frei.
:::

## Weg 2: Bei einem Anbieter in der EU

Die Arbeiten werden verschlüsselt an einen Anbieter mit Servern in der EU geschickt, der die KI für dich betreibt. Das geht auf jedem Rechner und braucht nur einen **Zugangsschlüssel** (API-Key) vom Anbieter.

| Anbieter | Schlüssel erstellen | In Koreki wählen |
| :--- | :--- | :--- |
| **DeutschlandGPT** (Deutschland) | auf der [DeutschlandGPT-Plattform](https://www.deutschlandgpt.de/plattform/api) | **OpenAI Kompatibel**, dann **DeutschlandGPT** |
| **Mittwald** (Deutschland) | im [mStudio](https://www.mittwald.de/mstudio/ai-hosting) unter **AI Hosting** | **OpenAI Kompatibel**, dann **Mittwald** |
| **Mistral** (Frankreich) | im [Mistral Studio](https://console.mistral.ai) unter **API Keys** | **Mistral API** |

So geht's:

1. Beim Anbieter ein Konto anlegen und einen Zugangsschlüssel erstellen.
2. In Koreki im KI-Setup den Anbieter wählen und den Schlüssel eintragen.

### DeutschlandGPT oder Mittwald einrichten {#deutschlandgpt}

1. Öffne in Koreki die Einstellungen und wähle unter **KI-Anbieter** den Eintrag **OpenAI Kompatibel**.
2. Wähle unter **Anbieter** **DeutschlandGPT** oder **Mittwald**. Die Adresse trägt Koreki selbst ein. Bei DeutschlandGPT wählst du zusätzlich das Modell: **Qwen 3.8** und **DeepSeek V4.1 Flash** laufen in Deutschland, **GPT-6.2 Sol** bei OpenAI in der EU. Bei DeepSeek liest Qwen 3.8 die Handschrift, DeepSeek bewertet.
3. Klicke auf **Zugang bei DeutschlandGPT anlegen** (bzw. bei Mittwald). Die Seite des Anbieters öffnet sich im Browser.
4. Bei DeutschlandGPT: Konto anlegen, unter **Platform API** Guthaben kaufen und unter **API-Schlüssel** einen Schlüssel hinzufügen. Setze dort im Tab **Limits** des Schlüssels ein Monats- oder Tageslimit, dann kann er nie mehr kosten als geplant. Mit **Deaktivieren** oder **Widerrufen** entziehst du Koreki den Zugang jederzeit. Guthaben kaufst du per Kredit- oder Debitkarte. Nachladen kannst du später über **Guthaben aufladen** in den Einstellungen.
5. Trage den Schlüssel in Koreki unter **API Key** ein und speichere ihn.

Für einen anderen Dienst, etwa einen Server deiner Schule, wählst du **Eigene Adresse** und trägst Adresse und Modell selbst ein.

::: tip Wo der Schlüssel liegt
Unter Windows speichert Koreki Desktop den Schlüssel verschlüsselt im Windows-Tresor, nicht als lesbare Datei.
:::

::: info Datenschutz
Verantwortlich für die Schülerdaten ist deine Schule. Kläre deshalb mit ihr, ob du einen Anbieter nutzen darfst, auch wenn du den Zugang selbst bezahlst. Dazu gehören ein Vertrag zur Auftragsverarbeitung, ein Eintrag im Verarbeitungsverzeichnis und die Information von Eltern und Schülern dazu. Die Schritte und Vorlagen stehen unter [Datenschutz für Schulen](https://koreki.org/security#schulen). Wie du Namen auf dem Blatt vermeidest, steht unter [Namen auf dem Blatt](/datenschutz/namen).
:::

## Eigenes Modell für die Bilderkennung {#lesemodell}

Normalerweise liest und bewertet dasselbe Modell. Willst du für die Handschrift ein anderes nehmen, wähle es in den Einstellungen unter **Modell für die Bilderkennung**. **Wie für die Korrektur** stellt den Normalfall wieder her.

- Beide Modelle laufen beim selben Anbieter. Bei Mistral und Mittwald gibt es die Auswahl nicht.
- Bei Ollama liest Koreki erst alle Arbeiten und korrigiert sie danach. So muss dein Rechner das andere Modell nur einmal laden. Trotzdem dauert der Stapel etwas länger, und die ersten Vorschläge kommen später.
- Die Auswahl ist als **Experimentell** gekennzeichnet: Wie gut ein solches Paar arbeitet, ist nicht gemessen. Lies die ersten Arbeiten vollständig gegen.

## Welcher Weg passt?

| | Eigener Rechner | Anbieter in der EU |
| :--- | :--- | :--- |
| Daten verlassen das Gerät | nein | ja, verschlüsselt |
| Grafikkarte nötig | ja | nein |
| Einrichtung | Programm und Modell laden | Schlüssel eintragen |

Du kannst den Weg später jederzeit in den Einstellungen wechseln (Zahnrad unten in der Seitenleiste; auf dem Handy öffnest du sie mit **☰**).
