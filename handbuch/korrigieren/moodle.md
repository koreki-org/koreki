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

Unter **Schülerarbeiten** erscheint nach dem Verbinden der Knopf **Aus Moodle holen**. Er zeigt deine Tests mit der Zahl der Abgaben. Das sind die Tests aus Kursen, in denen du als Lehrkraft eingeschrieben bist. Auch wer in Moodle alles verwalten darf, sieht hier nur diese Kurse. Wähl einen Test aus, dann siehst du vorher:

- wie viele **Arbeiten** es gibt. Hat jemand den Test mehrmals geschrieben, holt Koreki nur den letzten Versuch.
- welche Fragen **Koreki korrigiert**: Freitextfragen und Zeichenfragen.
- welche Fragen **Moodle bewertet**, etwa Multiple Choice, Kurzantwort oder Zahlenfragen. Koreki übernimmt ihre Punkte, damit Note und Prozent für den ganzen Test gelten: [Fragen, die Moodle bewertet](#von-moodle).
- was fehlt: Fragen **ohne Erwartungshorizont**, Fragen **mit Bild, das Koreki nicht sieht**, und Fragen, die Koreki nicht lesen kann. Diese bewertest du in Moodle, bevor du den Test holst.

**Musterlösung aus Moodle übernehmen** baut die Musterlösung aus dem Fragetext, den Punkten und dem Feld „Informationen für Bewerter/innen“ jeder Frage. Je Freitext- und Zeichenfrage entsteht eine Aufgabe. Sie trägt die Nummer aus Moodle: Ist Frage 1 eine Multiple-Choice-Frage, heißt die erste Freitextfrage „Aufgabe 2“. Schreib deinen Erwartungshorizont also am besten schon in Moodle in dieses Feld. Wofür es jeden Punkt gibt, gehört auch hier hinein: [Eine gute Musterlösung](/korrigieren/ablauf#musterloesung).

**Teilaufgaben in einer Frage.** Eine Frage darf Teilaufgaben a), b), c) mit einem gemeinsamen Antwortfeld haben. Schreib sie im Fragetext als „a) …“, „b) …“ und gib im Erwartungshorizont an, was jede Teilaufgabe bringt. Koreki macht daraus Teilaufgaben wie „Aufgabe 2a“ und teilt die Antwort beim Holen auf. Prüf in der Prüfansicht, ob jeder Teil an der richtigen Stelle steht.

Hast du lieber deine eigene Musterlösung, lädst du sie zuerst und holst danach die Arbeiten ohne Haken. Koreki ordnet die Antworten dann ihren Aufgaben zu. Schreib in deine Musterlösung nur die Freitext- und Zeichenfragen: Die Punkte der übrigen übernimmt Koreki aus Moodle, sonst zählen sie doppelt. Eintragen in Moodle geht in diesem Fall noch nicht, siehe unten.

**Formeln in Antworten.** Schreiben Schülerinnen und Schüler Formeln mit dem Gleichungseditor von Moodle oder stellen sie Zeichen hoch und tief, zeigt Koreki das als Formel an, etwa 10² oder R₁. Für Hoch- und Tiefstellung braucht das Moodle-Plugin „Koreki“ mindestens Version 0.5, sonst kommt 10² als „102“ an.

Holst du einen Test ein zweites Mal, kommen nur neue Abgaben dazu. Was schon geladen ist, erkennt Koreki.

Die Namen aus Moodle siehst nur du. An die KI gehen die Arbeiten als „Schüler #1“, „Schüler #2“ und so weiter, wie beim Hochladen. Namen, die jemand in eine Antwort geschrieben hat, erfasst das nicht: [Namen auf dem Blatt](/datenschutz/namen).

## Fragen, die Moodle bewertet {#von-moodle}

Multiple Choice, Kurzantwort, Zuordnung und ähnliche Fragen bewertet Moodle selbst. Koreki übernimmt beim Holen die Punkte, die Moodle vergeben hat. Die KI sieht diese Fragen nicht, und sie kosten nichts.

In der Prüfansicht hat jede dieser Fragen einen eigenen Reiter mit dem Hinweis **Von Moodle bewertet**. Dort stehen Frage, Antwort und Punkte, aber kein Punktefeld: Ändern kannst du diese Punkte nur in Moodle. Koreki rechnet mit den Punkten vom Holen. Änderst du sie danach in Moodle, sieht Koreki das nicht.

- **Nicht beantwortet** zählt wie in Moodle: 0 Punkte, die Frage zählt bei der Höchstpunktzahl mit.
- **In Moodle noch nicht bewertet**, etwa eine Frage, die du dort von Hand bewertest: Koreki rät keine Punkte. Die Frage steht mit „In Moodle noch nicht bewertet – zählt nicht mit“ da und zählt weder bei den Punkten noch bei der Höchstpunktzahl. Note und Prozent in Koreki weichen dann von Moodle ab. Bewerte solche Fragen in Moodle, bevor du den Test holst.

Auf Slips, im Einzel-Feedback und in der Einschätzungsliste stehen diese Fragen ebenfalls, mit dem Feedback „Von Moodle bewertet.“

## Formeln {#formeln}

Formeln schreibst du in Moodle am besten mit dem **Gleichungseditor** (im Texteditor unter **Einfügen**). In einem Moodle mit Standardeinstellungen haben ihn auch Schülerinnen und Schüler im Test, ebenso **Format › Hochgestellt** und **Tiefgestellt**. Deine Moodle-Verwaltung kann beides abschalten. Das gilt für Fragetext und Erwartungshorizont ebenso wie für die Antworten. Koreki übernimmt solche Formeln beim Holen und zeigt sie als Formel. Einfache Rechnungen dürfen auch getippt werden, etwa `I = U / R = 12 V / 80 Ω = 0,15 A`.

Hoch- und Tiefstellen über das Menü **Format** (10², R₁) kommt erst ab Version 0.5 des Koreki-Plugins richtig an. Mit älteren Versionen wird aus 10² „102“. Welche Version euer Moodle hat, weiß die Schul-IT. Bis dahin Hochzahlen und Indizes mit dem Gleichungseditor schreiben.

## Zeichenfragen {#zeichnungen}

Mit einer Zeichenfrage schreiben oder zeichnen Schülerinnen und Schüler ihre Antwort in Moodle von Hand, etwa mit dem Stift auf dem Tablet. Dafür braucht Moodle ein weiteres Plugin, das die Schul-IT einrichtet.

Eine Zeichenfrage hat in Moodle kein Feld „Informationen für Bewerter/innen“. Koreki bekommt dafür also keinen Erwartungshorizont, und das Fenster zeigt sie unter „Ohne Erwartungshorizont“. Trag ihn nach dem Holen selbst ein: unter **Einrichtung** in der Aufgabenstruktur, mit dem Stift (**Inhalt bearbeiten**) an der Aufgabe. Rechnungen und Formeln brauchen keine Zeichenfrage. In einer Freitextfrage bekommt Koreki den Erwartungshorizont aus Moodle, siehe [Formeln](#formeln).

Koreki liest solche Antworten direkt nach dem Holen mit der **Bilderkennung**, wie einen Scan. In der Prüfansicht steht die Zeichnung neben dem gelesenen Text. **Lies den Text gegen**, bevor du korrigieren lässt, und verbessere falsch gelesene Stellen direkt im Text.

Wie gut Koreki Handschrift liest, die mit dem Stift auf einem Bildschirm geschrieben wurde, ist noch nicht gemessen.

## In Moodle eintragen {#eintragen}

Sind die Arbeiten korrigiert, steht im Kopf von **Alle Arbeiten** der Knopf **In Moodle eintragen**. Die Zahl dahinter sagt, wie viele Arbeiten eingetragen würden.

1. Klicke **In Moodle eintragen**. Koreki fragt einmal nach: Die Punkte ersetzen in Moodle die Bewertung dieser Fragen. Hast du nicht jede Arbeit als geprüft markiert, bittet Koreki dich hier wie beim Export um deine Bestätigung.
2. Koreki trägt je Frage die Punkte und das Feedback ein. Moodle rechnet danach Summe und Note selbst neu.
3. In der Liste steht an jeder Arbeit **In Moodle**. Änderst du danach noch etwas, steht dort **Geändert, nicht in Moodle**. Ein weiterer Klick auf **In Moodle eintragen** bringt die Änderung nach Moodle.

Gut zu wissen:

- **Fragen, die Moodle bewertet, bleiben, wie sie sind.** Koreki trägt nur die Fragen ein, die es korrigiert hat.
- **Nur mit der Musterlösung aus Moodle.** Mit eigener Musterlösung weiß Koreki noch nicht, welche Punkte zu welcher Moodle-Frage gehören. Solche Arbeiten lässt Koreki aus und sagt es dir.
- **Teilaufgaben gehen zusammen in ihre Frage.** Koreki zählt ihre Punkte zusammen. Im Kommentar steht das Feedback jeder Teilaufgabe unter ihrem Namen.
- **Punkte werden nicht umgerechnet.** Hat eine Aufgabe in Koreki andere Höchstpunkte als die Frage in Moodle, trägt Koreki diese Arbeit nicht ein und nennt die Aufgabe. Bei Teilaufgaben zählt ihre Summe.
- **Das Feedback** sieht aus wie auf den Slips: ohne die Rechentabelle, mit den Korrekturzeichen [r] und [f] und darunter dem Hinweis „KI-generiert, von der Lehrkraft freigegeben“. Ist das Feedback einer Aufgabe leer, bleibt der bisherige Kommentar in Moodle stehen.
- Jede eingetragene Aufgabe steht im **Protokoll**.
- Klappt es bei einer Arbeit nicht, trägt Koreki die übrigen trotzdem ein und nennt dir die, die fehlt.
