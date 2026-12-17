<template>
  <GuideArticle
    language="de"
    eyebrow="Anleitung"
    heading="Alle Dateien aus einem Moodle-Kurs herunterladen"
    title="Alle Dateien aus einem Moodle-Kurs herunterladen"
    description="So lädst du einen ganzen Moodle-Kurs auf einmal herunter: mit der kostenlosen Browser-Erweiterung Moodle Buddy oder mit der Download-Funktion von Moodle."
  >
    <p class="text-xl leading-relaxed">
      Am schnellsten und unabhängig von den Einstellungen deiner Uni geht es mit einer
      Browser-Erweiterung:
      <strong>Moodle Buddy</strong>
      für Chrome und Firefox findet alle Dateien eines Kurses und lädt sie mit einem Klick herunter.
      Manche Unis schalten außerdem die Download-Funktion von Moodle selbst frei.
    </p>

    <h2>Einen Kurs mit Moodle Buddy herunterladen</h2>
    <ol>
      <li>
        Füge Moodle Buddy über den
        <a :href="CHROME_STORE_URL" class="text-link">Chrome Web Store</a>
        oder
        <a :href="FIREFOX_STORE_URL" class="text-link">Firefox Add-ons</a>
        hinzu. Es ist kostenlos.
      </li>
      <li>Melde dich in deinem Moodle an und öffne den Kurs.</li>
      <li>Klicke auf das Symbol von Moodle Buddy in der Erweiterungsleiste deines Browsers.</li>
      <!-- prettier-ignore -->
      <li>
        Klicke auf
        <strong>Download</strong>.
      </li>
    </ol>
    <p>
      Die Dateien landen im Download-Ordner deines Browsers, in einem Ordner mit dem Namen des
      Kurses. In den Optionen kannst du sie auch nach Abschnitten sortieren und nummerieren lassen.
      Die Oberfläche von Moodle Buddy ist auf Englisch.
    </p>

    <h2>Die Download-Funktion von Moodle nutzen</h2>
    <p>
      Moodle kann einen Kurs als ZIP-Datei bereitstellen. Wenn die Funktion verfügbar ist, findest
      du
      <strong>Kursinhalt herunterladen</strong>
      im Menü
      <strong>Mehr</strong>
      des Kurses, in älteren Versionen oben rechts auf der Kursseite.
    </p>
    <ul>
      <li>
        Sie erscheint nur, wenn die Administration deines Moodles sie erlaubt und deine Lehrperson
        sie im Kurs aktiviert hat.
      </li>
      <li>Enthalten sind Dateien, Verzeichnisse, Textseiten und Textfelder.</li>
      <li>Die Administration kann die Größe der enthaltenen Dateien begrenzen.</li>
    </ul>
    <!-- prettier-ignore -->
    <p>
      Mehr dazu steht in der
      <a href="https://docs.moodle.org/de/Kursinhalt_herunterladen" class="text-link">Moodle-Dokumentation</a>.
    </p>

    <h2>Nur die neuen Dateien herunterladen</h2>
    <p>
      Moodle Buddy merkt sich, was bei deinem letzten Besuch im Kurs war. Beim nächsten Mal siehst
      du, was dazugekommen ist, und kannst nur die neuen Dateien herunterladen. Auf deinem
      Moodle-Dashboard siehst du die Neuigkeiten aller Kurse auf einmal.
    </p>

    <h2>Wenn etwas nicht klappt</h2>
    <ul>
      <li>
        <strong>Eine Datei endet auf .php:</strong>
        Der Eintrag in Moodle ist meistens ein Link auf eine Website und keine Datei. Öffne ihn
        stattdessen im Browser.
      </li>
      <li>
        <strong>Ein Verzeichnis kommt als ZIP-Datei an:</strong>
        Moodle packt Verzeichnisse so. In den Optionen von Moodle Buddy kannst du das abschalten.
      </li>
      <li>
        <strong>Ein Kurs oder Abschnitt hat den falschen Namen:</strong>
        Manche Unis passen das Design von Moodle stark an. In den Optionen kannst du die Erkennung
        der Namen korrigieren.
      </li>
    </ul>
    <p>
      Kursmaterial ist meistens urheberrechtlich geschützt. Nutze die Dateien für dein eigenes
      Studium und prüfe die Regeln deiner Uni, bevor du sie weitergibst.
    </p>
  </GuideArticle>
</template>

<script setup lang="ts">
import { CHROME_STORE_URL, FIREFOX_STORE_URL } from "~~/constants"
</script>
