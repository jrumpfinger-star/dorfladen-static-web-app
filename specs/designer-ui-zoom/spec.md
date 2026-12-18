# Designer-Ansichtsmaßstab — Spezifikation

**Status:** F4 ist als isolierter Versuch lokal geprüft und zur separaten
Veröffentlichung auf dev/TEST freigegeben. Die allgemeine Integration F1–F3
bleibt ein nicht freigegebener Entwurf. Keine Änderung des normalen Designers
und kein PROD-Deployment.

## Aktueller Auftrag: getrennte Spielwiese

Der Nutzer möchte den Maßstab an einem **Sammelflyer und einem
Getränkeangebot** ausprobieren, ohne das Original umzubauen. Deshalb gilt
für die aktuelle Umsetzung ausschließlich F4. Die folgenden F1–F3
beschreiben eine mögliche spätere Integration, nicht den jetzigen Umfang.

## Überblick

Auf Smartphones kann eine erhöhte System-Anzeigegröße den verfügbaren
Arbeitsbereich eines Designers stark verkleinern. Der Eigenschaftenbereich
nimmt dann fast den ganzen Bildschirm ein und lässt zu wenig Motivvorschau
sichtbar. Gewünscht ist, die vertraute Anordnung beizubehalten und die
Designeroberfläche bei Bedarf gezielt kleiner darzustellen.

Die browserbasierte Designeroberfläche erhält dafür einen eigenen, manuell
wählbaren Ansichtsmaßstab. Er wirkt nur auf die Arbeitsoberfläche, nicht auf
Motivdaten oder exportierte Ausgabe. Änderungen an Eigenschaften aktualisieren
die Vorschau weiterhin unmittelbar.

## Ziele

- Die bestehende Designer-Anordnung bleibt erhalten; ein ausgewählter
  Maßstab macht auf engem Bildschirm mehr von der Vorschau sichtbar.
- Die Größe lässt sich direkt im Designer einstellen und auf den Standard
  zurücksetzen.
- Vorschau, Auswahl, Eingaben, Speichern und Verlauf behalten ihr bisheriges
  fachliches Verhalten.

## Nicht-Ziele

- Keine Änderung oder Sperre des Browser-, Pinch- oder Systemzooms.
- Keine automatische Erkennung oder automatische Gegenkorrektur der
  Android-Anzeigegröße. Browser können diese Einstellung nicht zuverlässig
  von anderen Viewportänderungen unterscheiden.
- Keine neue mobile Navigation oder Umordnung der Eigenschaften.
- Keine Änderung an Motivabmessungen, Ausgabequalität, Datenmodell oder
  Speicherweg.
- Keine Skalierung anderer Seiten außerhalb der Designeroberflächen.

## Anforderungen

### F1: Manuell einstellbarer Designer-Ansichtsmaßstab

Ein kompakter, sichtbarer Eintrag in der Designer-Werkzeugleiste öffnet die
Ansichtsmaßstäbe **100 %, 90 %, 80 % und 70 %**. Der aktuelle Wert ist
erkennbar. 100 % ist der Standard; eine „Zurücksetzen“-Aktion stellt ihn
wieder her.

Die Wahl wird browserlokal gespeichert und gilt für weitere unterstützte
Designer in demselben Browser. Sie wird nicht in Benutzerkonto, API oder
Angebotsdaten gespeichert. Die Einstellung ist ohne Neuladen und ohne
Verlust von Fokus, Auswahl, geöffnetem Eigenschaftenbereich oder Entwurf
wirksam.

**Abnahme**

- Beim ersten Besuch gilt 100 %.
- Jeder angebotene Maßstab lässt sich mit Touch, Maus und Tastatur wählen.
- Der aktive Wert und der Zurücksetzen-Befehl sind zugänglich beschriftet.
- Eine erneute Designeröffnung im selben Browser stellt den gewählten Wert
  wieder her; ein anderer Browser beginnt unabhängig davon bei 100 %.

**Testfälle**

- **TC-F1-01:** Ersteintritt, Auswahl und Zurücksetzen aller Maßstäbe ändern
  den sichtbaren Designerfaktor ohne Reload.
- **TC-F1-02:** Browserlokale Persistenz funktioniert; ein isolierter zweiter
  Browser erhält keinen fremden Wert.
- **TC-F1-03:** Tastaturbedienung, Fokus und Auswahlzustand bleiben beim
  Wechsel und Zurücksetzen erhalten.

### F2: Vorschau und Fachzustand bleiben unverändert

Der Maßstab betrifft ausschließlich die dargestellte Designeroberfläche.
Er verändert weder das Angebotsmodell noch Motivgeometrie, Vorschauinhalt,
Speicher-Payload, Undo/Redo oder Export. Die vorhandene Vorschau wird bei
einer Größenänderung neu eingepasst und bleibt live. Eine gerade geöffnete
Gruppe sowie das ausgewählte Objekt bleiben erhalten.

**Abnahme**

- Ein Feld bleibt bei jedem Maßstab direkt mit der Vorschau verbunden.
- Wechseln des Maßstabs erzeugt keinen fachlichen Undo-/Redo-Schritt und
  keinen Speichervorgang.
- Derselbe Testwert erzeugt bei allen Maßstäben dieselben Motivdaten und
  dasselbe Exportbild.

**Testfälle**

- **TC-F2-01:** Eine Eigenschaftsänderung aktualisiert das Motiv bei 100 %,
  90 %, 80 % und 70 % ohne Speichern.
- **TC-F2-02:** Maßstabwechsel allein verändert weder Modell, History,
  Speicher-Payload noch gerenderten Export.
- **TC-F2-03:** Auswahl, geöffnete Gruppe und Eingabefokus überstehen den
  Maßstabwechsel; Vorschau passt sich an den verfügbaren Bereich an.

### F3: Kein horizontaler Seitenüberlauf

Die vertraute Arbeitsoberfläche bleibt in ihrer bisherigen Anordnung.
Bei allen unterstützten Werten bleibt der gesamte Designer innerhalb des
Anwendungsfensters. Kein Seiten- oder Eigenschaftenbereich erzwingt
ungewolltes seitliches Verschieben. Die Vorschau bleibt im
Designer-Arbeitsbereich sichtbar und lässt sich weiterhin bedienen.

**Testfälle**

- **TC-F3-01:** 100 %, 90 %, 80 % und 70 % werden auf Mobile (375×667),
  iPad mini (768×1024), Desktop (1280×800) und Hochformat-Tablet
  (686×1095) auf Überlauf, abgeschnittene Controls und Bedienbarkeit geprüft.
- **TC-F3-02:** Auf Android wird zusätzlich mit normaler und erhöhter
  System-Anzeigegröße sowie sichtbarer Bildschirmtastatur geprüft. Touchziele
  und wichtige Texte bleiben praktisch bedienbar.
- **TC-F3-03:** Browserzoom und Pinchzoom bleiben verfügbar; Änderungen daran
  erzwingen keinen stillen Wechsel des gespeicherten App-Maßstabs.

### F4: Isolierte, tatsächlich bearbeitbare Spielwiese

**Geltung:** aktueller, ausdrücklich beauftragter Versuch. F1–F3 werden noch
nicht in reguläre Designer integriert.

Eine eigene Testseite bietet zwei klar beschriftete Beispiele:
**Sammelflyer** mit sechs Lebensmittel-Beispielartikeln und
**Getränkeangebot** mit vier Getränken einschließlich Gebinde, Pfand und
Literpreis. Die Beispiele verwenden die bestehenden Angebotseditor-,
Auswahl-, Eigenschaften- und Renderkomponenten, keine nachgezeichneten
Scheinkontrollen.

- Die Seite ist als „Spielwiese · nur Beispieldaten“ gekennzeichnet.
- Die regulären Designerquellen und Einstiege bleiben unverändert.
- Der eigene UI-Maßstab bietet **nur auf Smartphones unter 600 CSS-Pixeln
  äußerer Fensterbreite** 100/90/80/70 %. Er skaliert den isolierten Editor,
  nicht den äußeren Testschalter. Dieser bleibt auch bei 70 % vollständig
  bedienbar und setzt jederzeit auf 100 % zurück. Auf Desktop und Tablets
  ab 600 CSS-Pixeln gilt unverändert 100 %; Maßstabsauswahl und Reset sind
  ausgeblendet. Maßgeblich ist das äußere Fenster, nicht die durch den
  UI-Faktor vergrößerte virtuelle Framebreite.
- Beim Wechsel auf mindestens 600 CSS-Pixel wird ein gewählter kleinerer
  Maßstab auf 100 % zurückgesetzt. Eine Rückkehr zur Smartphonebreite startet
  ebenfalls bei 100 %; Entwurf, Auswahl und History bleiben erhalten.
- Der isolierte Editor erhält bei kleinerem Maßstab eine entsprechend größere
  virtuelle Arbeitsfläche. Seine bestehenden responsiven Regeln bleiben aktiv;
  diese können an ihren vorhandenen Breitenwechseln umschalten. Es werden
  keine neuen Eigenschaftsanordnungen eingebaut. Dies ist ein praktischer
  Versuch, keine Zusicherung einer automatischen Kompensation des Systemzooms.
- Ein Beispielwechsel erhält die Entwürfe während der geöffneten Seite.
  Neuladen beginnt wieder mit den Beispieldaten bei 100 %; keine Speicherung
  von Entwürfen oder Maßstab im regulären Browserspeicher.
- „Speichern“ im echten Editor übernimmt ausschließlich den jeweiligen
  Beispieldatensatz in den Arbeitsspeicher der Spielwiese. Ein sichtbarer
  Hinweis nennt diesen Unterschied; weder Server noch Live-Daten werden
  verändert.
- API-Zugriffe werden durch einen ausschließlich auf dieser Testseite
  geladenen Adapter lokal beantwortet oder mit verständlichem Fehler
  zurückgewiesen. Nicht verfügbare Live-Funktionen werden nicht
  erfolgreich simuliert. Ein zusätzlicher Browser-Schutz blockiert
  Netzwerkzugriffe auf APIs und fremde Origins aus dem Testeditor.
- Vorlagen und Bildbeispiele stammen nur aus mitgelieferten Werten und lokal
  erzeugten Produktillustrationen; keine Live-Angebote, Authentifizierung,
  Zugangsdaten oder externen Bilddienste.
- Auswahl, Eigenschaften, Live-Vorschau und Undo/Redo bleiben wirksam.
  Maßstabwechsel allein verändern weder Entwurf noch Verlauf oder Motivpixel.
- Die separate Spielwiese ist nach lokaler Abnahme ausdrücklich für
  dev/TEST freigegeben. Originaldesigner und PROD bleiben unverändert.
  Echte erhöhte Android-Anzeigegröße bleibt anschließend durch den Nutzer
  zu erproben und darf nicht aus einer Viewportsimulation abgeleitet werden.

**Testfälle**

- **TC-F4-01:** Beide Beispiele lassen sich ohne Anmeldung öffnen und
  wechseln; erwartete Artikel und Getränkedaten erscheinen im echten Canvas.
  Entwürfe überstehen Hin-/Herwechsel.
- **TC-F4-02:** In beiden Beispielen eine echte Objekteigenschaft bei
  100/90/80/70 % verändern. Canvas-Pixel und Objektwerte ändern sich live;
  Undo/Redo stellt den jeweiligen Stand wieder her.
- **TC-F4-03:** Maßstabwechsel erhält Canvas-Pixel, Auswahl, geöffnete
  Eigenschaften und History. Zurücksetzen stellt 100 % wieder her.
  Ein Fensterwechsel über die 600-Pixel-Grenze setzt nur den UI-Maßstab
  zurück und erhält den bearbeiteten Entwurf; ab 600 Pixeln sind beide
  Maßstabsbedienelemente ausgeblendet.
- **TC-F4-04:** Reguläres Speichern bleibt innerhalb des lokalen Testadapters.
  Keine API-Netzwerkanfrage und kein Auth-/Angebots-Speichereintrag; externe
  und unbekannte Netzwerkziele sind gesperrt. Neuladen startet unverändert.
- **TC-F4-05:** Beide Beispiele auf 375×667 und zusätzlich 300×534 bei allen
  Maßstäben prüfen. Auf 768×1024, 1280×800 und 686×1095 bleiben beide
  Beispiele bei 100 % ohne Maßstabsbedienelemente. Die Grenze zusätzlich
  bei 599 und 600 Pixeln prüfen. Äußere Steuerung bleibt erreichbar;
  keine abgeschnittenen Editorrahmen, kein horizontaler Dokumentüberlauf.
  Tatsächliche Vorschaufläche messen, ohne eine Systemzoomprüfung zu
  behaupten.

## Daten und Verträge

- Persistenzschlüssel: browserlokaler, versionierter Designer-UI-Wert; der
  endgültige Schlüssel wird bei der Implementierung festgelegt.
- Gültige Werte: 1.00, 0.90, 0.80, 0.70. Unbekannte oder ungültige Werte
  werden explizit auf 1.00 zurückgesetzt.
- Kein API-, Dataverse-, Export- oder Angebotsdatenvertrag.

## Barrierefreiheit und Abweichung vom UI-Standard

Der [UI-Designstandard](../../docs/ui-designstandard.md) verlangt, Zoom und
vergrößerte Systemeinstellungen zu respektieren und die gesamte Anwendung
nicht automatisch zu verkleinern. Diese Anforderung schlägt stattdessen eine
bewusste, nur lokal wirksame Ausnahme vor: Nutzende können im Designer selbst
einen kleineren Maßstab auswählen, um eine vergrößerte Anzeige auszugleichen.
Die Auswahl ist niemals automatisch.

Ein kleinerer Maßstab reduziert CSS-Schrift- und Trefferflächen. Eine
Implementierung darf daher erst nach Abnahme des Mockups und der
Testbedingungen erfolgen. Insbesondere muss die Prüfung mit realer erhöhter
Android-Anzeigegröße zeigen, dass Touchziele praktisch bedienbar bleiben.
Die App darf Browser- oder Systemzoom nicht blockieren.

## Vorher-/Nachher-Mapping

| Vorher | Vorgeschlagen nachher | Erhalt |
| --- | --- | --- |
| Feste Designer-UI bei allen Anzeigegrößen | Gleiche Anordnung; manuell wählbarer UI-Maßstab | Arbeitsbereiche, Eigenschaften und Aktionen |
| Vorschau im mobilen Eigenschaftenblatt teilweise verdeckt | UI-Maßstab kann die sichtbare Vorschaufläche vergrößern | Motivinhalt, live aktualisierte Vorschau, Vorschauzoom |
| Kein UI-Maßstab | 100/90/80/70 %, browserlokal | Ausgabe- und Angebotsdaten bleiben unverändert |
| Keine Erkennung des Systemzooms | Keine automatische Erkennung oder Gegenkorrektur | Browser- und Systemzoom bleiben verfügbar |

## Grenzen der Freigabe

Die getrennte Spielwiese F4 und ihre Veröffentlichung auf dev/TEST sind
beauftragt. Für eine allgemeine Integration F1–F3 oder ein PROD-Deployment
ist weiterhin eine gesonderte Freigabe erforderlich. Die Spielwiese
entscheidet nicht vorab über die dauerhafte Abweichung vom UI-Standard.

## Rückverfolgbarkeit

| Anforderung | Testfälle | Planabschnitt | Aufgabe |
| --- | --- | --- | --- |
| F1 | TC-F1-01..03 | Technischer Ansatz | T002, T004 |
| F2 | TC-F2-01..03 | Technischer Ansatz | T003, T004 |
| F3 | TC-F3-01..03 | Teststrategie/Risiken | T001, T004 |
| F4 | TC-F4-01..05 | Isolierter Versuch | P001–P003 |
