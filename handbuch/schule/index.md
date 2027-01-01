# Koreki für die ganze Schule

Dieses Kapitel richtet sich an die Person, die an deiner Schule die IT betreut. Die **Community-Ausgabe** läuft auf einem Server der Schule. Lehrkräfte öffnen Koreki im Browser — eine Installation auf ihren Rechnern ist nicht nötig.

## Welche Variante? {#varianten}

| | Einzelplatz | Mehrere Lehrkräfte |
| :--- | :--- | :--- |
| Für wen | eine Lehrkraft oder ein kleines Team | das Kollegium |
| Anmeldung | keine | jede Lehrkraft mit eigenem Konto (Keycloak) |
| KI-Zugang | in Koreki selbst eingestellt | einmal zentral für alle |
| Adresse | `http://<server>:3000` | eigene Adresse, z. B. `https://koreki.deine-schule.de` |
| Bestandteile | Koreki | Koreki, Keycloak, Datenbank, Gateway |

Keycloak ist eine verbreitete Software für Anmeldung und Benutzerverwaltung. Koreki bringt sie fertig eingerichtet mit.

## Voraussetzungen {#voraussetzungen}

- Ein Server oder Rechner mit **Docker** und **Docker Compose**.
- **Node.js 18 oder neuer** — der Einrichtungsassistent ist damit geschrieben.
- **Git** — der Assistent lädt Koreki darüber herunter.
- Für eine KI im Haus: ein Rechner mit einer Grafikkarte mit 24 GB Speicher. Er kann derselbe sein wie der Koreki-Server, muss es aber nicht.

## Installation {#installation}

Öffne ein Terminal im Ordner, in dem Koreki liegen soll, und starte den Assistenten:

::: code-group

```powershell [Windows]
iwr -useb https://get.koreki.org | iex
```

```bash [Linux / macOS]
curl -fsSL https://get.koreki.org/sh | bash
```

:::

Der Assistent prüft zuerst, ob Docker vorhanden ist, und fragt dann nach der Variante:

- **1 — Community Single-User:** Einzelplatz. Koreki startet auf Port 3000.
- **2 — Community Multi-User:** mehrere Lehrkräfte. Er fragt nach der **öffentlichen Adresse**, unter der das Kollegium Koreki aufruft, und bei einer eigenen Domain nach dem Port auf dem Server (Vorgabe 8080). Die Passwörter für Keycloak und die Datenbank erzeugt er selbst.

Die Punkte 3 und 4 im Menü (SaaS, Desktop) brauchst du für eine Schule nicht.

### Welche KI soll Koreki nutzen? {#ki-auswahl}

Das fragt der Assistent bei beiden Varianten:

1. **Ollama auf diesem Rechner.** Läuft hier schon ein Ollama, nutzt Koreki es und verändert nichts daran. Sonst kommt es auf das System an:
   - **Linux:** Der Assistent richtet Ollama als eigenen Container neben Koreki ein. Aus dem Schulnetz ist es nicht erreichbar. Das geht mit einer NVIDIA-Grafikkarte und dem [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). Fehlt das Toolkit, zeigt dir der Assistent, was zu tun ist. Plane etwa 35 GB freien Speicherplatz ein.
   - **Windows und macOS:** Du installierst [Ollama](https://ollama.com/download) selbst, der Assistent wartet so lange.
2. **Ollama auf einem anderen Rechner im Netz.** Du gibst die Adresse an, etwa `192.168.1.50`. Der Assistent prüft, ob Ollama dort antwortet.
3. **Anbieter in der EU.** DeutschlandGPT, Mittwald oder Mistral, mit deinem Zugangsschlüssel. Er steht danach in der Datei `.env` im Koreki-Ordner.
4. **Später in Koreki einstellen**, siehe [KI anbinden](#ki).

Fehlt Qwen 3.8, lädt es der Assistent auf Wunsch gleich mit (knapp 18 GB). Ist die Grafikkarte zu klein, warnt er dich.

::: tip Hinter einem Reverse Proxy
Läuft vor dem Server schon HAProxy, Traefik oder Nginx mit dem Zertifikat der Schule, leitest du die Domain dort auf den Port weiter, den du im Assistenten angegeben hast. Koreki und Keycloak teilen sich diesen einen Port: `/` ist Koreki, `/auth` ist Keycloak.
:::

## Erste Anmeldung (Mehrere Lehrkräfte) {#anmeldung}

Koreki legt bewusst **kein Konto mit Standardpasswort** an. Einmalig nach der Installation:

1. Öffne die Benutzerverwaltung unter `<deine Adresse>/auth/admin` und melde dich als `admin` an. Das Passwort steht in der Datei `.env` im Koreki-Ordner unter `KC_ADMIN_PASSWORD`.
2. Wähle oben links den Bereich **koreki**, dann **Users** → `koreki` → Reiter **Credentials**.
3. Setze ein Passwort. Mit **Temporary** an muss die Person es bei der ersten Anmeldung selbst ändern.

Das Konto `koreki` hat Administratorrechte in Koreki.

## Lehrkräfte hinzufügen {#lehrkraefte}

Weitere Lehrkräfte legst du in derselben Benutzerverwaltung an (**Users** → **Add user**) und vergibst ein vorläufiges Passwort. Sie brauchen die Rolle `koreki-user`; wer Koreki verwalten soll, zusätzlich `koreki-admin`. Nach einer Änderung der Rollen muss sich die Person einmal ab- und wieder anmelden.

## KI anbinden {#ki}

Hast du die KI schon im Assistenten gewählt, ist hier nichts mehr zu tun. Ändern kannst du sie jederzeit in Koreki.

Bei mehreren Lehrkräften stellst du die KI **einmal zentral** ein: Melde dich mit Administratorrechten an und öffne das Zahnrad (**System-Einstellungen**) unten in der Seitenleiste, auf dem Handy über **☰**. Alle Lehrkräfte nutzen dann diesen Zugang. Anbieter und Modell legst damit nur du fest, auch ein eigenes [Modell für die Bilderkennung](/erste-schritte/ki-verbinden#lesemodell): Lehrkräfte sehen unter **Intelligenz** den Hinweis „von der Schule festgelegt“ und stellen dort nur die Werte fein ein.

- **Ollama auf einem eigenen KI-Rechner:** Trage dessen Adresse ein, etwa `http://192.168.1.50:11434`. Ollama muss dafür im Netz erreichbar sein, nicht nur auf dem Rechner selbst — dazu startet man Ollama mit `OLLAMA_HOST=0.0.0.0`.
- **Ollama auf demselben Server wie Koreki:** Koreki läuft in Docker und erreicht `localhost` des Servers nicht. Die Adresse lautet `http://host.docker.internal:11434`. Hat der Assistent Ollama als Container eingerichtet, lautet sie `http://ollama:11434`.
- **Modell laden:** Wähle es in den System-Einstellungen aus und klicke darunter auf **Laden**. Es landet auf dem Rechner, auf dem Ollama läuft, und steht danach allen Lehrkräften zur Verfügung. Lass das Browserfenster so lange offen.
- **DeutschlandGPT, Mittwald oder Mistral:** Schlüssel eintragen — siehe [KI verbinden](/erste-schritte/ki-verbinden).

## Moodle anbinden {#moodle}

Mit dem Moodle-Plugin „Koreki“ (`local_koreki`) holen Lehrkräfte abgegebene Tests direkt in Koreki und tragen die Punkte zurück ein: [Mit Moodle arbeiten](/korrigieren/moodle). Das Plugin läuft ab Moodle 4.5.

1. Hol das Plugin von [github.com/koreki-org/moodle-local_koreki](https://github.com/koreki-org/moodle-local_koreki). Leg es in Moodle in den Ordner `local/koreki` (ab Moodle 5: `public/local/koreki`) und führe das Upgrade aus. Lädst du es stattdessen als ZIP über **Plugins › Plugin installieren** hoch, muss der Ordner im ZIP `koreki` heißen. Das ZIP von GitHub enthält einen Ordner mit anderem Namen, den du vorher umbenennst.
2. Unter **Website-Administration › Plugins › Lokale Plugins › Koreki** siehst du, ob Webservices, REST und der Dienst „Koreki“ aktiv sind. Das Plugin legt dabei die Systemrolle „Koreki“ an.
3. Gib den Lehrkräften die Systemrolle „Koreki“. Den Link dazu findest du auf derselben Seite.
4. Jede Lehrkraft erzeugt ihren Schlüssel selbst in Moodle und trägt ihn in Koreki ein.

Welche Tests eine Lehrkraft lesen und bewerten darf, entscheidet weiterhin ihre Rolle im Kurs. Koreki bekommt von Moodle nur die Namen, die Antworten und die Punkte, keine E-Mail-Adressen. Eingetragen wird über denselben Weg wie die manuelle Bewertung in Moodle, das Moodle-Protokoll nennt die Lehrkraft.

Für **Zeichenfragen**, bei denen die Antwort von Hand geschrieben wird, braucht Moodle zusätzlich den Fragetyp „Freehand drawing“ (`qtype_drawing`) aus dem Moodle-Plugin-Verzeichnis.

**Mehrere Lehrkräfte (Community):** Trag die Adresse eures Moodle in die Datei `.env` im Koreki-Ordner ein, etwa `MOODLE_URL=https://moodle.deine-schule.de`, und starte Koreki neu (Assistent, **(U)pdate**). Ohne diesen Eintrag können sich die Lehrkräfte nicht mit Moodle verbinden. Eine eigene Adresse dürfen sie bewusst nicht eintragen: So kann niemand über den Koreki-Server Anfragen an andere Rechner im Schulnetz schicken. Ihre Schlüssel legt der Server verschlüsselt ab, je Anmeldung. Den Schlüssel dafür erzeugt er selbst; willst du ihn selbst festlegen, setzt du `KOREKI_MOODLE_SECRET`. Änderst du ihn später, müssen sich alle Lehrkräfte neu mit Moodle verbinden.

## Updates {#updates}

Starte den Assistenten erneut im selben Ordner. Er erkennt die bestehende Installation und fragt: **(U)pdate** oder **(R)econfigure**. Mit **U** bleiben Einstellungen, Schlüssel und Passwörter erhalten; Koreki wird auf die neueste Version gebracht und neu gestartet. Die eingestellte KI bleibt, wie sie ist, und auch ein Ollama, das du selbst installiert hast. Nur ein Ollama-Container, den der Assistent eingerichtet hat, wird mit aktualisiert.

## Datenschutz {#datenschutz}

- **Schülerarbeiten werden nicht auf dem Server gespeichert.** Sie liegen im Browser der Lehrkraft, solange sie korrigiert, und laufen nur auf dem Weg zur KI durch den Server. Dauerhaft liegen dort Konten und Profile (Expertise, Skills, Erfahrungsschatz, Intelligenz) und, falls verbunden, die Moodle-Schlüssel der Lehrkräfte, verschlüsselt.
- **Keine Nutzungsdaten an uns.** Koreki fragt lediglich bei GitHub nach, ob es eine neue Version gibt.
- Was Schulleitung und Datenschutzbeauftragte vor dem Start klären müssen, mit Vorlage für das Verarbeitungsverzeichnis: [Datenschutz für Schulen](https://koreki.org/security#schulen).

## Wenn etwas hakt {#probleme}

### Koreki erreicht das Ollama auf demselben Server nicht {#ollama-linux}

Unter Linux antwortet ein normal installiertes Ollama ab Werk nur dem Server selbst, nicht den Programmen in Docker. So änderst du das:

1. Öffne die Einstellungen des Dienstes mit `sudo systemctl edit ollama` und trage ein:

   ```ini
   [Service]
   Environment="OLLAMA_HOST=0.0.0.0"
   ```

2. Starte Ollama neu: `sudo systemctl restart ollama`.

Ollama hat keine Anmeldung und ist danach auch aus dem Netz erreichbar. Soll nur Koreki es nutzen, sperre den Anschluss 11434 in der Firewall für das übrige Netz. Gib ihn nie ins Internet frei.

### „502 Bad Gateway“ direkt nach dem Start

Keycloak braucht beim ersten Start ein bis zwei Minuten. Warte kurz und lade neu. Hilft das nicht, zeigt `docker compose logs keycloak` den Grund.

### Fehler bei der Anmeldung („Invalid parameter: redirect_uri“)

Die Adresse im Browser stimmt nicht mit der Adresse überein, die im Assistenten angegeben wurde — etwa `http` statt `https` oder ein anderer Port. Starte den Assistenten mit **(R)econfigure** und gib die Adresse genau so an, wie das Kollegium sie aufruft.

### Niemand hat Administratorrechte

Prüfe in der Benutzerverwaltung unter **Users** → Person → **Role mapping**, ob `koreki-admin` zugewiesen ist. Danach einmal ab- und wieder anmelden.

### Seite lädt ohne Gestaltung

Starte das Gateway neu:

```bash
docker compose -f docker-compose.community-multi-full.yml restart gateway
```

Weitere technische Einzelheiten stehen im [Repository](https://github.com/koreki-org/koreki/blob/main/docs/operations/community-multi-user-setup.md).
