# Mit Moodle arbeiten

Schreibt deine Klasse einen Test in Moodle, holt Koreki die abgegebenen Antworten direkt von dort, ohne Export-Datei. Nach dem Prüfen trägt Koreki Punkte und Feedback je Frage zurück in Moodle ein.

Das geht in **Koreki Desktop** und in der **Community**-Version auf einem Schulserver. Dein Moodle braucht dafür das Plugin „Koreki“, und du brauchst dort die Rolle „Koreki“. Beides richtet die IT deiner Schule ein: [Moodle anbinden](/schule/#moodle).

::: tip Ohne Plugin
Einen Export aus Moodle (XLSX oder CSV) kann Koreki weiterhin lesen: [Schülerarbeiten hinzufügen](/korrigieren/ablauf#schuelerarbeiten). Zurück nach Moodle geht dann nichts.
:::

## Moodle verbinden {#verbinden}

1. Erzeuge in Moodle deinen Schlüssel: **Profil › Einstellungen › Sicherheitsschlüssel**, Dienst „Koreki“.
2. Öffne in Koreki die Einstellungen (Zahnrad unten in der Seitenleiste) und geh zu **Moodle verbinden**.
3. Trag die **Adresse** deines Moodle ein, etwa `https://moodle.deine-schule.de`, und den **Schlüssel**. Arbeiten mehrere Lehrkräfte auf einem Koreki-Server, hat die Schul-IT die Adresse schon festgelegt.
4. Klicke **Verbinden**. Klappt es, steht dort „Verbunden mit …“ und dein Name in Moodle.

Der Schlüssel handelt in Moodle als du: Koreki sieht nur die Kurse und Tests, die du auch selbst siehst und bewerten darfst. In Koreki Desktop liegt der Schlüssel im Tresor deines Rechners, auf einem Koreki-Server verschlüsselt und nur für deine Anmeldung. **Trennen** löscht ihn.

## Einen Test holen {#holen}

Unter **Schülerarbeiten** erscheint nach dem Verbinden der Knopf **Aus Moodle holen**. Er zeigt deine Tests mit der Zahl der Abgaben. Wähl einen Test aus, dann siehst du vorher:

- wie viele **Arbeiten** es gibt. Hat jemand den Test mehrmals geschrieben, holt Koreki nur den letzten Versuch.
- welche Fragen **Koreki korrigiert**: Freitextfragen und Zeichenfragen. Alle anderen, etwa Multiple Choice oder Zahlenfragen, bewertet Moodle selbst. Koreki lässt sie aus.
- was fehlt: Fragen **ohne Erwartungshorizont**, Fragen **mit Bild, das Koreki nicht sieht**, und Fragen, die Koreki nicht lesen kann. Diese bewertest du in Moodle.

**Musterlösung aus Moodle übernehmen** baut die Musterlösung aus dem Fragetext, den Punkten und dem Feld „Informationen für Bewerter/innen“ jeder Frage. Je Frage entsteht eine Aufgabe. Schreib deinen Erwartungshorizont also am besten schon in Moodle in dieses Feld. Wofür es jeden Punkt gibt, gehört auch hier hinein: [Eine gute Musterlösung](/korrigieren/ablauf#musterloesung).

**Teilaufgaben in einer Frage.** Eine Frage darf Teilaufgaben a), b), c) mit einem gemeinsamen Antwortfeld haben. Schreib sie im Fragetext als „a) …“, „b) …“ und gib im Erwartungshorizont an, was jede Teilaufgabe bringt. Koreki macht daraus Teilaufgaben wie „Aufgabe 1a“ und teilt die Antwort beim Holen auf. Prüf in der Prüfansicht, ob jeder Teil an der richtigen Stelle steht.

Hast du lieber deine eigene Musterlösung, lädst du sie zuerst und holst danach die Arbeiten ohne Haken. Koreki ordnet die Antworten dann ihren Aufgaben zu. Eintragen in Moodle geht in diesem Fall noch nicht, siehe unten.

Holst du einen Test ein zweites Mal, kommen nur neue Abgaben dazu. Was schon geladen ist, erkennt Koreki.

Die Namen aus Moodle siehst nur du. An die KI gehen die Arbeiten als „Schüler #1“, „Schüler #2“ und so weiter, wie beim Hochladen. Namen, die jemand in eine Antwort geschrieben hat, erfasst das nicht: [Namen auf dem Blatt](/datenschutz/namen).

## Zeichenfragen {#zeichnungen}

Mit einer Zeichenfrage schreiben oder zeichnen Schülerinnen und Schüler ihre Antwort in Moodle von Hand, etwa mit dem Stift auf dem Tablet. Dafür braucht Moodle ein weiteres Plugin, das die Schul-IT einrichtet.

Koreki liest solche Antworten direkt nach dem Holen mit der **Bilderkennung**, wie einen Scan. In der Prüfansicht steht die Zeichnung neben dem gelesenen Text. **Lies den Text gegen**, bevor du korrigieren lässt, und verbessere falsch gelesene Stellen direkt im Text.

Wie gut Koreki Handschrift liest, die mit dem Stift auf einem Bildschirm geschrieben wurde, ist noch nicht gemessen.

## In Moodle eintragen {#eintragen}

Sind die Arbeiten korrigiert, steht im Kopf von **Alle Arbeiten** der Knopf **In Moodle eintragen**. Die Zahl dahinter sagt, wie viele Arbeiten eingetragen würden.

1. Klicke **In Moodle eintragen**. Koreki fragt einmal nach: Die Punkte ersetzen in Moodle die Bewertung dieser Fragen. Hast du nicht jede Arbeit als geprüft markiert, bittet Koreki dich hier wie beim Export um deine Bestätigung.
2. Koreki trägt je Frage die Punkte und das Feedback ein. Moodle rechnet danach Summe und Note selbst neu.
3. In der Liste steht an jeder Arbeit **In Moodle**. Änderst du danach noch etwas, steht dort **Geändert, nicht in Moodle**. Ein weiterer Klick auf **In Moodle eintragen** bringt die Änderung nach Moodle.

Gut zu wissen:

- **Nur mit der Musterlösung aus Moodle.** Mit eigener Musterlösung weiß Koreki noch nicht, welche Punkte zu welcher Moodle-Frage gehören. Solche Arbeiten lässt Koreki aus und sagt es dir.
- **Teilaufgaben gehen zusammen in ihre Frage.** Koreki zählt ihre Punkte zusammen. Im Kommentar steht das Feedback jeder Teilaufgabe unter ihrem Namen.
- **Punkte werden nicht umgerechnet.** Hat eine Aufgabe in Koreki andere Höchstpunkte als die Frage in Moodle, trägt Koreki diese Arbeit nicht ein und nennt die Aufgabe. Bei Teilaufgaben zählt ihre Summe.
- **Das Feedback** sieht aus wie auf den Slips: ohne die Rechentabelle, mit den Korrekturzeichen [r] und [f] und darunter dem Hinweis „KI-generiert, von der Lehrkraft freigegeben“. Ist das Feedback einer Aufgabe leer, bleibt der bisherige Kommentar in Moodle stehen.
- Jede eingetragene Aufgabe steht im **Protokoll**.
- Klappt es bei einer Arbeit nicht, trägt Koreki die übrigen trotzdem ein und nennt dir die, die fehlt.
