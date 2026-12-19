# Umsetzung: Angebote und Getränkeflyer

Spec: [spec.md](./spec.md). Status: zur Implementierung.

## F97: Freigegebener Desktop-Umbau

- Bestehende Controls in benannte, exklusiv geoeffnete Abschnitte umordnen;
  Desktop-Auswahl zuerst, mobile Shell unveraendert.
- Originale Eigenschaftsfelder und Aktionshandler verwenden; nur exakte
  Objekt-Breite/Hoehe entfernen. Gebinde und Stattpreis getrennt zuordnen.
- Gemeinsames Kontextmenue um direkte objektspezifische Controls ergaenzen;
  vorhandene Historie/Schliesswege und Ghost-Semantik erhalten.
- Filigrane SVG-Griffe und globales Fest/Frei fuer beide Vorschaupfade.
- TC-F97 sowie betroffene Auswahl-/Gesten-/Speicherregressionen pruefen.
  Browserabnahme lokal mit isolierten API-Fixtures, keine Produktionswrites.

## F81: Eigenschaften zum ausgewaehlten Angebotselement

- Nativen Vorschau-Klickpfad mit offenem Bildrahmen und einem Preis in der
  zweiten Kachel reproduzieren (TC-F81-06).
- Elementidentitaet vom Pointerdown bis zum Loslassen erhalten; normale
  Klickaktivierung unabhaengig von einem erneuerten Overlay behandeln.
  Click-Doppelverarbeitung, Gruppenbewegung und abgebrochene Gesten vermeiden.
- Vorhandene Eigenschaften-Zuordnung samt Stattpreis-/Rabatt-Untergruppen
  in den direkt abhaengigen nativen Aufrufpfaden gemeinsam nutzen.
- Bestehende Auswahl-, Historie- und Speicherkontrakte mit F81-03/04 und F87-04
  abnehmen; keine API- oder Layoutaenderung.
- Rechtsklick/Langdruck auf markierte native Elemente erhaelt die Auswahl.
  Das gemeinsame Kontextmenue faengt seinen eigenen Verlaufs-Pop vor den
  globalen Dialoghandlern ab, auch bei programmgesteuertem Schliessen.
  Offenes Menue wiederverwenden; ausstehende Pops vor neuem Push abwarten.
  Den gemeinsamen Pop-Dispatcher vor den Dialoghandlern registrieren;
  Capture allein aendert bei window als Ereignisziel nicht die Reihenfolge.
  Eigenschaften erst nach dem Menue-Pop oeffnen, damit ein neu geoeffnetes
  Telefonblatt seinen eigenen Verlaufseintrag behaelt.
  TC-F81-07 prueft Ausrichtungsaktionen, TC-F81-08 alle Menue-Schliesswege
  im nativen und Original-CMS-Editor. TC-F81-06 umfasst echte Touchgesten.

## F81: Nachbesserung der kompakten Vorschau-Auswahl

- Im gemeinsamen Vorschaueditor alle Elementgriffe auf dieselbe additive
  Pointer-Auswahl abbilden; Auswahl beim Loslassen auswerten.
- `mountSelection` bietet Mehrfachauswahl-Schalter, Auswahlanzahl und einen
  Eigenschaften-Zugang vor den Ausrichtungen. Die Elementliste wird als
  kompakte Checkbox-Chipliste mit begrenzter eigener Scrollhoehe dargestellt.
- Bestehende Auswahl-, Ausrichtungs- und Historie-Callbacks weiterverwenden.
  Keine Aenderung der Musterkachel-/Speichersemantik.
- Einzelgriffe im Mehrfachauswahlmodus ausblenden, damit kleine Motive weiter
  direkt waehlbar sind. Offene Eigenschaften ueber den vorhandenen
  `close(false)`-Callback schliessen; Gruppen am Element ziehen.
  Touch am markierten Element nur im eingeschalteten Auswahlmodus als
  Bearbeitungsgeste behandeln; sonst die vorhandene Scrollgeste erhalten.
- TC-F81-05 im echten Getraenke- und Einzelflyerdesigner ergaenzen:
  Klickmodus, langsamer Griff-Umschaltklick, erreichbare Aktionen sowie
  einseitiger Canvas-Text ohne Seitenzahl bei erhaltenem Pflichttext.

## F93: Mobile Huelle nach freigegebenem Mockup

### Vorgehen

- Die bestehende CMS-Vorschau, Auswahl, Zielwechsel, Renderer, Historie und
  Speichern beibehalten; keine Demo-Adapter oder Prototypdaten integrieren.
- Auf Phone-Viewports die vorhandenen Aktionen in eine obere Kopfzeile
  (Zurueck, Titel/Zeitraum, Undo, Redo, Speichern) und eine separate Ziel-/
  Zoom-/Statuszeile umordnen. Keine doppelte Kopf- oder Fussleiste.
- Die bestehende Vorschau flexibel zwischen Zielzeile und kompaktem
  Eigenschaftenblatt ausfuellen lassen. Zoom bleibt in einer eigenen Zeile
  ausserhalb der Vorschau; keine Schnellleiste ueber dem Motiv.
- Das mobile Blatt zeigt bei Elementauswahl die bereits vorhandenen
  Auswahlaktionen zuerst (Auswahlzahl, Ausrichten, Groesse, Eigenschaften).
  Ohne Auswahl zeigt es kurze Designbereichs-Einstiege (Vorlage, Hintergrund,
  Karte, Akzent) und darunter weiterhin alle Originalcontrols/Dialoge.
- Die bestehende Auswahl- und Inhaltslogik bleibt unangetastet. Blattflaechen,
  Typografie, Abstaende, Karten/Chips, Rundungen und aktive Zustaende werden
  anhand des Mockups visuell angeglichen; keine neue vorausgewaehlte Ansicht.
- Desktop-Layout und den vorhandenen Nicht-Phone-Arbeitsansichtsmodus
  unveraendert lassen; CSS/DOM-Anpassungen an `.an-cms-phone` begrenzen.
- Tests auf 320x480, 390x700, Tablet/Desktop verifizieren Struktur, Fokus,
  Ueberlauf, Zielwechsel, Auswahlaktionen, Undo/Redo, Speichern und
  Artikeldaten-/Write-Invarianten.
- Kompakte Objekteigenschaften: `AngeboteDesign.objectProperties` ergaenzt
  SVG-Bereichskacheln Groesse/Schrift/Farbe/Mehr. Die Originalfelder bleiben
  erhalten. Groesse bietet zusaetzlich eine separate Objektskalierung von
  40 bis 180 Prozent, Standard 100 Prozent; sie aendert weder Schriftgroesse
  noch Automatikwerte.
- Waehrend ein Objektblatt offen ist, entfaellt mobil die doppelte
  Auswahlkopfzeile. Herkunft/Ruecksetzen stehen unter Mehr. Nicht passende
  Bereiche sind deaktiviert; Desktop/Tablet ignorieren den mobilen Filter.
- Den pauschalen Markerhinweis in `syncSheetHead` entfernen. Markerfelder
  bleiben im passenden Objektbereich erhalten.
- Zahlenfelder behalten ihren Typ und ihre Modellschluessel. Zusaetzliche
  mobile Regler und Schnellfarben delegieren an die Originalevents. Beim
  Schliessen/Viewportwechsel werden verschobene Felder zurueckgestellt.
- Die Objektskalierung nutzt vorhandene per-Objekt-Skalierungen, wo
  verfuegbar (Wochen-CMS-Overrides und Ziel-Adjustments). Freie Elemente
  muessen einen stabilen, speicherbaren 100-Prozent-Ausgangspunkt erhalten.
  Canvas, Auswahlrahmen, Undo/Redo und gespeicherter Entwurf muessen dieselbe
  effektive Geometrie abbilden. Insbesondere bleibt `nameSize: 0` als
  CMS-Automatikwert unveraendert.
- Ein DOM-Neuaufbau nach Undo/Redo schliesst zuerst das alte Objektblatt und
  oeffnet dessen Gruppe erst nach Aufbau der frischen Vorschau erneut;
  keine veralteten Feld-Nodes in den neuen Editor verschieben.
- Die gemeinsame Eigenschaftenfunktion auf separaten Designseiten mitpruefen:
  mobile Bereichswahl, Marker/Stattpreis unter Mehr und unveraenderter
  Vollzugriff auf beiden Tablets und Desktop.
- Die neue mobile Aktionsliste nicht als Einstellungsgruppe automatisch
  aufklappen. Im offenen allgemeinen Blatt scrollt der Auswahlkopf mit,
  damit er den Markerzugang nicht ueberlagert.

### Betroffene Komponenten

- `static-site/js/angebote-editor.js`: mobile Toolbar-/Zielzeilen und
  Bottom-Sheet-Reihenfolge; Ereignisse an vorhandene Controls delegieren.
- `static-site/css/angebote.css`: Phone-Layout fuer Kopf, Zielzeile,
  Vorschau und Sheet; vorhandene Desktopselektoren nicht aendern.
- `static-site/js/angebote-design.js`: gemeinsame kompakte Objektleiste,
  Klassifikation der vorhandenen Felder und mobile Skalensteuerung.
- `static-site/js/angebote-modell.js` und bei Bedarf
  `static-site/js/wochenangebote-renderer.js`: Objekt-Skalierung und
  effektive Geometrie konsistent auf Vorschau, Auswahlrahmen und Persistenz
  anwenden.
- `tests/cms-angebote-ablauf.spec.js`: TC-F93-01..11 als gezielte
  Struktur-/Funktions-/Viewportabnahme.
- `tests/angebote-paletten.spec.js`: TC-F78-06/08 bedienen auf Telefonen die
  passenden Bereiche; bestehende Desktop-Fokus- und Live-Rendererpruefungen
  bleiben erhalten.
- `specs/getraenke-angebotsflyer/spec.md` und `tasks.md`: Korrektur des
  vorigen falschen Status „visuell bereits mockupgetreu“ und Nachweise.

### Nicht-Ziele / Sicherheitsgrenzen

- Keine Aenderung an Artikeldaten, Preisen, API-Vertrag oder Artikel-/
  Bildpflege. Gespeicherte Objektskalierung ist Gestaltung, nicht Produktinhalt.
- Keine Reduktion der bestehenden Felder/Designprofile auf die im Mockup
  sichtbaren Schnellaktionen; diese sind Einstieg, nicht Funktionsersatz.
- Keine Aenderung der Desktopansicht. Ein kontrollierter Phone-Breakpoint
  schliesst Tablet- und Desktop-Editor aus.

## F94: Nur das geoeffnete Objekt im Einstellungsbereich

- Die bestehende gemeinsame Funktion `AngeboteDesign.objectProperties`
  beibehalten; keine zweite Eigenschaftenoberflaeche aufbauen.
- Im Aktionseditor das aktive Panel auf allen Bildschirmgroessen ausserhalb
  der allgemeinen `.an-task-fields` platzieren. Die bestehende Kommentar-
  Position fuer die Rueckgabe beim Schliessen weiterverwenden; nicht mehr
  beim Wechsel auf Tablet/Desktop ins allgemeine Feldraster zuruecksetzen.
- In `angebote.css` bei aktivem Panel die allgemeinen Aktionsfelder sowie
  die anderen Kinder der Designer-Feldflaeche mit `display:none` ausblenden.
  Keine Hoehenbegrenzung als Ersatz: fremde Felder muessen auch aus Scroll-
  und Fokuspfad verschwinden. Navigations- und Speicherleisten bleiben
  ausserhalb dieser Ausblendung.
- Wechsel der Einstellungsreiter im gemeinsamen Controller schliesst das
  Objektblatt, auch bei Auswahl per Tastatur oder Werkzeug-Auswahlfeld.
  Die vorhandenen Felder, Events, Ruecksetzen-, Undo-/Redo- und
  Mehr-Funktionen des Objekts unveraendert erhalten.
- Bestehende Playwright-Dateien erweitern: Angebotseditor fuer beide
  Aktionsarten, separate Designseiten fuer Wochenangebote und Getraenke.
  Sichtbare/fokussierbare fremde Controls, Scrollen ans Ende, Objektwechsel,
  Schliessen und Wiederherstellung sowie Viewportwechsel pruefen.
- Direkt abhaengige bestehende Tests waehlen ein anderes Objekt nach
  Schliessen des Rahmens oder direkt am weiterhin bedienbaren Motiv.
  Neue Navigation erfordert keinen API-/Modell-/Renderer-Eingriff.

Betroffene Dateien: `static-site/js/angebote-design.js`,
`static-site/css/angebote.css`, `tests/cms-angebote-ablauf.spec.js`,
`tests/angebote-paletten.spec.js` sowie diese drei SDD-Dokumente.
Abnahme: TC-F94-01..03 auf 375x667, 768x1024, 1280x800 und 686x1095;
gezielte bestehende Eigenschaften-/Undo-Regressionen anschliessen.

## F95: Mobiler Angebotsstil 1:1 nach freigegebenem Mockup

- Die letzte freigegebene Referenz ist massgeblich: mobiles Angebotsausgabe-
  und Eigenschaftenblatt mit Motiv im freien Mittelbereich, kompakten und
  fixierten Funktionen unten sowie editierbarem Eigenschafteninhalt oberhalb.
  Vor Implementierung reale Angebots-/Getraenke-/Designseiten und Mockup-
  Screenshots bei denselben Viewports vergleichen.
- Bestehende Fontfamilien, Groessen, Gewichte, Farben, Spacing, Radien,
  SVG/Lucide-Icons und Zustandsfarben aus dem Projekt wiederverwenden. Keine
  externen Schriften oder zweite Stylebibliothek einfuehren. Komponenten-
  varianten sollen aus gemeinsamen Selektoren/Tokens hervorgehen, statt
  eigene divergierende Mobile-Styles fuer Getraenke und Wochenangebote
  anzulegen.
- Die bestehende `.an-output-bar`-Funktionalitaet mit
  Seiten-/Artikelsteuerung, Zoom, Drucken, PNG und Waage beibehalten.
  In Phone-Ausgabeansicht die relevante Aktionsauswahl einmalig und
  schreibgeschuetzt darstellen; Aktionsdaten-Editierleisten, redundante
  Flyer-/Aussehensangabe und die erneute Ausgabeformat-Auswahl ausblenden.
  Primaeres Drucken/PDF und Ueberlaufaktionen in einen Safe-Area-sicheren
  unteren Dock legen. Vorschau
  bleibt als flexibler Bereich frei und wird nicht ueberlagert.
- Die gemeinsame `AngeboteDesign.objectProperties`-Ansicht und ihre
  Originalfelder weiterverwenden. Mobile Eigenschaften als inhaltsabhaengiges
  Blatt mit maximal 50dvh umsetzen: nur Feldinhalt scrollbar, Werkzeugreihe
  unten fix; kurze Inhalte verkleinern das Blatt. Keine `display`-Regeln
  duerfen `[hidden]` oder den aktiven Toolfilter ueberstimmen. Ueberlauf-
  hinweis nur bei tatsaechlichem Scrollinhalt anzeigen.
- Styling im Phone-Breakpoint auf Angebotsausgabe/-gestaltung sowie
  Designvorlagen und separate Wochenangebots-/Getraenkedesigner anwenden.
  In CMS-Erfassung nur die zur Darstellung des gewaehlten Angebots gehoerige
  kompakte Metazeile zeigen; Bearbeitung bleibt im vorherigen Erfassungsschritt.
  Tablet/Desktop-DOM und Layoutverhalten unveraendert lassen.
- Die Flyer-Pill und das Auswahlblatt verwenden dieselben Formatsymbole:
  Raster, Einzelblatt, Getraenkegebinde/-blatt, unterschiedlich proportionierte
  Waagendisplays und Homepagekachel. Die aktive Auswahl erhaelt ein separates
  Haekchen; ihr Formatsymbol bleibt unveraendert. F95-06 prueft beide Aktionsarten.
- Das Eigenschaftenblatt ist ein Flex-Container mit Obergrenze 50 Prozent:
  Panel schrumpft, nur das Feldraster scrollt, die Werkzeugleiste bleibt unten.
  Unter „Mehr" ordnet ein 6-Spalten-Raster Auswahlfelder, Farbfelder und
  Zahlenfelder (3, 3 bzw. 2 Spalten) in Zeilen; Schieberegler und Marker
  nutzen die volle Breite. Das gilt fuer das allgemeine Raster und das
  Preisschild-Panel. Kontrollen mindestens 40 px; Schrift 11/13 px.
- Kopf: Undo/Redo/Weitere Aktionen als SVG-Symbole wie im Mockup, Pill ohne
  Doppelrahmen, Statuszeile nur bei Warnungen. Auswahlblatt wie im Mockup mit
  linksbuendigen Zeilen, Haekchen rechts und Schliessen oberhalb der Ueberschrift.
  Die globale Buttonregel des Aktionseditors ueberschreiben, ohne Desktop-CSS zu aendern.
- Bestehende Controls und Handler erhalten; DOM-Umplatzierung, falls
  erforderlich, mit Kommentarmarkern zur robusten Rueckgabe bei Viewport-,
  Tab- und Ausgabewechseln umsetzen. Safe-Area, Tastaturfokus, Menue-
  Schliessung, Undo/Redo, Druck/PDF, PNG-Downloads und Waage regressions-
  testen.
- `cms-angebote-ablauf.spec.js` fuer F95-01..03/05 ergaenzen; `angebote-
  paletten.spec.js` fuer gemeinsame Objektfelder auf Designerseiten erweitern.
  Bei 375x667 konkrete Grenzen fuer Dock, Blatt (maximal halbe sichtbare
  Viewporthoehe), Scrollcontainer, Ueberlauf und fehlenden horizontalen
  Seitenlauf messen; Screenshots von Ausgabe, Objektwahl, Schrift/Mehr und
  Getraenkedesigner anfertigen. Die vier Constitution-Viewports fuer
  Verhalten und Layoutregression abdecken.

Betroffene Komponenten: `static-site/js/angebote-editor.js`,
`static-site/css/angebote.css`, bei benoetigtem Metakontext
`static-site/js/cms-angebote.js`; Regressionen in
`tests/cms-angebote-ablauf.spec.js` und `tests/angebote-paletten.spec.js`;
Anforderungsnachweis in `spec.md` und `tasks.md`. Kein Modell-, Renderer-,
API-, Artikel- oder Druckinhaltumbau.

## Constitution

### F96: Gemeinsame mobile Gestaltung statt abweichender Designer

- Zuerst ein visuelles Abnahme-Mockup aus dem freigegebenen neuen Layout
  erstellen. Die verbindliche Styleguide-/Komponentenimplementierung beginnt
  erst nach ausdruecklicher Nutzerfreigabe des Mockups.
- Im interaktiven Mockup die kontextbezogenen Bereichs-Chips unten im Eigenschaftenblatt
  fixieren; der Eigenschaftsinhalt waechst nach oben und scrollt innerhalb der
  Hoehengrenze von 50 Prozent. Die Blattgroesse passt sich dynamisch dem
  tatsaechlichen Eigenschafteninhalt an. Keine schwebende Objekt-Aktionsleiste
  ueber der Vorschau; Verschieben, Skalieren und Drehen liegen in den
  passenden Eigenschaften. Transformationsfelder werden in kompakten Spalten
  statt ueber die gesamte Blattbreite verteilt.
- `specs/getraenke-angebotsflyer/ui-styleguide.md` ist die ausschliessliche
  mobile UI-Referenz nach der Freigabe und beschreibt Tokens, Komponenten,
  Anordnung und Abnahme anhand des freigegebenen Angebotsmockups. Alte Layouts
  sind keine Quelle.
- `angebote-ui.js` und `angebote-ui.css`: gemeinsame Mobile-Shell und
  Design-Tokens einmal definieren; Angebot und Designer verwenden dieselben
  Kopf-, Kontext-, Vorschau-, Blatt- und Hauptleisten-Komponenten.
- `angebote-vorschau-editor.js`: Auswahlzustand und Mehrfachschalter gemeinsam
  verwalten; Auswahlanzahl und Modus am Editor bekanntmachen. Bei mehreren
  Elementen Einzel-Eigenschaften schliessen; Shift und Touch gleich behandeln.
- `angebote-editor.js`: Getraenke-/Waagen-Overlay mit demselben Mehrfachmodus
  verbinden. Aus offenen Eigenschaften zum Mehrfachmodus wechseln, ohne
  Aktionsdaten zu veraendern. Wochen-Objekttransformationen im vorhandenen
  Eigenschaftenblatt als Original-Controls anbieten und live synchronisieren.
- `angebote-design.js`: alle mobilen Flyerdesigner durch die vorhandene
  Workspace-Funktion mit Kopf, Flyer-Pill und unterem Blatt ausstatten.
  Originalfelder und Handler umplatzieren und bei Viewportwechsel
  wiederherstellen. Eigenschaftenfilter und Mehrfachschalter teilen.
- `cms.js`: Wochen- und Homepage-Vorschausurfaces ebenfalls mit Mehrfachauswahl
  verbinden; kein Umbau der Speicher- oder Rendererfunktionen.
- `angebote.css`: Fachlayout fuer Angebot und Designer; wiederverwendbare
  Shell-Darstellung liegt ausschliesslich in `angebote-ui.css`.
- Bestehende Playwright-Dateien um TC-F96-01..04 erweitern. Echte
  Zeigerinteraktionen fuer alle Ziele, vier Constitution-Viewports und kurze
  Handys pruefen; Browser-Screenshots direkt mit dem vorhandenen Mockup
  vergleichen. Keine Veroeffentlichung ohne ausdruecklichen Auftrag.

Spec/Testfälle vorhanden, keine offenen Klärungsmarker. Eigener Feature-Worktree,
keine Secrets im Repository, keine fremden Assets. Bestehende Vanilla-JS-,
Azure-Functions- und Playwright-Struktur beibehalten. Vier Viewports testen.

## Gemeinsamer Mockup-Umbau F60–F64

UI möglichst 1:1 nach der jeweils zuletzt freigegebenen Referenz, ohne
Funktionsverlust. Reihenfolge: Spezifikation, dieser Architekturplan,
zugeordnete Aufgaben, dann Anwendungscode. Keine neue parallele Anwendung.

### Übernahme- und Besitzmatrix

| Bestand | Weiterer Besitzer / Integration | Erhaltener Vertrag / Abnahme |
| --- | --- | --- |
| `AngeboteDesign.definitions`: Vorlage/Dichte, Schrift/Farben, Größen/Drehung | Vorhandene Controls in sechs Designerbereichen; Einzelwerte direkt | Jeder Datenkey bleibt erreichbar; TC-F60-01 |
| Preisschild: Form/Preset, Preis-/Stattpreis-/Kontur-/Strichfarben, Radius/Neigung/Größe/Offsets, Stattpreisschrift/-größe/-strich | Ein transaktionaler Dialog; ursprüngliche Nodes samt Handler zurückstellen | Übernehmen als ein Schritt, Abbruch erhält Zustand; TC-F60-02 |
| Dekoration: Blatt/Tasche/Textur, Rahmen/Kartenrahmen und Farben | Weitere Gestaltung, vorhandene Settings | Kein pauschales Ausblenden anderer Eigenschaften; TC-F60-01 |
| Hintergründe: Seite/Bild, Verläufe/Zweitfarben/Richtung/Stopp/Bildbreite/Offsets | Bestehende Farbcontrols plus Palette als ausdrückliche Sammeländerung | Exakte Bestandswerte und Vererbung; TC-F61-01/04 |
| Template-Registry und freie Layouts | Familien-/Variantenadapter auf bestehende IDs; keine Lade-Migration | 6/10 Familien, 7 Wochenplanlayouts, XL/eckige Kacheln erhalten; TC-F61-01/02 |
| CMS `tplColors`, `wpTplColors`, Zieloverrides | Derselbe Lade-/Speicherpfad, Farbrollenadapter | Keine heimliche Geometrieänderung oder fremdes Ziel überschreiben; TC-F61-03/04 |
| Artikelstamm/Suche/manuelle Erfassung, Preise/Volumen/Gebinde/Pfand | `cms-angebote.js` / `cms-angebote-form.js`; bestehende Row-Nodes | Cent/Milliliter, kein Stamm-VK-Write; TC-F62-01 |
| Bilder: Suche/Datei/Paste/Entfernen/Pending/Wiederholen | Bestehende Bildzustände und SharePoint-/Dataverseadapter | Keine verlorenen Uploads oder falscher Erfolg; TC-F62-01 |
| Aktionsübersicht/Filter/Duplizieren/Löschen und Feature-Altbestand | Bestehender CMS-Einstieg; neue Hülle und Aktionsnavigation | Bestandsaktionen und Bestätigungen erhalten; TC-F62-02/03 |
| Save/Reload/Revisionskonflikte/Verlassen | Vorhandene tatsächliche API-Aufrufe und Dirty-Zustände | Keine neue Persistenz und kein Save bei Tabwechsel; TC-F62-01/02 |
| Vier Ausgabeziele, bedingte Marker, Element/Artikel/Vorlage/Ansicht/Ausgabe | Bestehende Editor-/Rendereradapter | Ziel-/Artikelisolierung, Historie; TC-F62-02, TC-F64-01 |
| Vorschau: Auswahl/Verschieben/Skalieren/Drehen/Ghost/Duplikat/Bilder/Reset/Transfer | Vorhandener Vorschaueditor, Inspector und Overlay-Handler | Keine statische Ersatzvorschau; TC-F64-02 |
| Eigene Vorlagen, Splitter, Zoom, Vollbild, Qualitätsprüfung, Export/Print/Teilen/Waage | Bestehende Tools hinter neuer Navigation | Originalpfade, echte Bestätigungen/Qualitätsfehler; TC-F60-01, TC-F64-02/03 |

Vor-/Nachher-Abnahme über vollständige Datenkey-/Handlerinventur und vorhandene
fachliche Tests ergänzen; diese gruppierte Matrix erlaubt keine Auslassungen.

#### Feld- und Handlernachweis: gemeinsame Aktion

Die folgende Zuordnung konkretisiert die Bestandsmatrix. Desktopzeile und
mobile Einzelartikelansicht verwenden dieselben Nodes und `rowItem()`;
es gibt keinen zweiten mobilen Datenadapter.

| Bestandsfeld / Datenkey | Erreichbarer Zielpfad / unveränderter Besitzer | Funktionaler Nachweis |
| --- | --- | --- |
| `title`, `valid_from`, `valid_to` | Artikel/Bilder → Aktionsdaten; `capture`/`collect`, bestehendes `Dataverse.save` | TC-F42-01, TC-F55-01 |
| `name` (`data-f=produkt`) | Produktfeld, Suchtreffer oder manuell; `rowItem` | TC-F42-01, TC-F18-01/05 |
| `description` (`details`) | Details / Beschreibung; dieselbe Erfassungszeile | TC-F42-01, TC-F58-01 |
| `price_cents` (`preis`) | Angebot €; `M.cents`, kein Stamm-VK-Write | TC-F42-01, TC-F58-01 |
| `old_price_cents` (`statt_preis`) | Statt €; `M.cents`, leer bleibt leer | TC-F42-01, TC-F58-01 |
| `barcode` (`artikelnummer`) | Strichcode; manuell oder Suchtreffer | TC-F42-01, TC-F18-01/03 |
| `article_number`, `retail_price_cents` | Unveränderter Artikelstamm-Trefferadapter; getrennt vom Angebotspreis | TC-F18-01/05, TC-F58-01 |
| `units` | Anzahl, Zahleneingabe; `rowItem` | TC-F42-01, TC-F63-02 |
| `volume_ml` | Liter je Einheit; `M.millilitres`, ganzzahlige Speicherung | TC-F42-01, TC-F58-01 |
| `packaging` | Gebindeauswahl; `rowItem` | TC-F42-01, TC-F63-02 |
| `deposit_free` (`deposit_mode`) | Pfand / Pfandfrei, bestehende Validierung | TC-F42-01, TC-F58-01 |
| `deposit_cents` | Gesamtpfand €; `M.cents`, bei pfandfrei explizit null Cent | TC-F42-01, TC-F63-02 |
| `image_id`, `werbebild_id`, Pending-Datei | Bildmenü Suche/Datei/Paste/Entfernen; vorhandene Requesttokens/Uploadwarteschlange | TC-F42-02/03, TC-F18-01/03, TC-F62-01/02 |
| `id`, `layout_key`, Reihenfolge | Bestehende Row-States; Entfernen, Drag/Tastatur, Vorheriger/Nächster | TC-F42-01, TC-F63-01, TC-F57-01 |
| `layout.density` | Aktionsdaten → Kacheln je Seite; vorhandene Rasteranpassung | TC-F18-02/03 |
| Aktions-/Artikelrevisionen | Vorhandene Original-IDs und Revisionsprüfung beim Speichern/Löschen | TC-F18-10, TC-F55-02, TC-F62-02 |
| `x`, `y`, `w`, `h`, `rotation`, `opacity` | Gestaltung → Element; Zahlen/Regler und echte Vorschauanfasser, bestehendes `edit()` | TC-F19-01/04/06, TC-F61-05 |
| `fill`, `font`, `align`, `bold`, `hidden` | Element → Detailgestaltung; vorhandene Rootdelegation | TC-F19-03, TC-F27-02 |
| `text`, `shape`, Ebenenreihenfolge | Element → Detailgestaltung / Ebenenaktionen; nur passende Elementtypen | TC-F27-02 |
| Original-CMS-Overrides pro Artikel/Ziel | Gestaltung → Artikel; vorhandene Originalrenderer-Controls | TC-F18-04, TC-F19-04, TC-F31-02 |
| `layout.template`, `target_styles`, `cms.targets` | Vorlage/Familie/Variante, Zielselect delegiert an bisherige Zielhandler | TC-F23-01..03, TC-F61-03/05 |
| Effektive Farbrollen | Vorlage → Palette bzw. Original-CMS-Farben; ein `edit`, keine Geometrieneuerstellung | TC-F61-03/05 |
| Undo/Redo, Dirty, Pending-Bilder | Gemeinsamer Capture-/Vorschaustate; Footer und Tastatur | TC-F62-01/02, TC-F58-01 |
| Ghost, Duplikat, eigenes Bild, Reset, Transfer | Bestehende Element-/Objektwerkzeuge und Dialogtransaktionen | TC-F27-01/02, TC-F53-01, TC-F54-01 |
| Download, Druck/PDF, Einzelflyer, Waage, Qualitätsbefunde | Ausgabe → echte bestehende Handler/Qualitätsgates; kein Speichern durch Navigation | TC-F60-03/TC-F62-02, TC-F58-01 |
| Wochenfilter, Artikelliste, Bearbeiten/Vorschau/Teilen | Übersicht, bestehende Rootdelegation und aufklappbare Aktionsliste | TC-F18-07/09, TC-F45-01/02 |
| Duplizieren, Löschen, Waage | Übersicht → natives Mehrmenü; ursprüngliche Bestätigungs-/Versandpfade | TC-F57-01, TC-F15-01/02 |

#### Reproduzierbare Feldinventur: globale Designer

`GF102` in `tests/angebote-paletten.spec.js` vergleicht jeden ursprünglichen
Kontrollkey mit der integrierten Oberfläche und prüft dessen erreichbaren
Reiter-/Objektdialogbesitzer. Der Test erzeugt `GF102-feldinventur.json`
im jeweiligen Playwright-Ausgabeordner: mit Quelle, Datenpfad, Beschriftung,
Typ, ursprünglichem und neuem Besitzer sowie Speicherhandler.

Ausführen: `node tools/test-lauf.js schnell angebote-paletten.spec.js --grep GF102`.
Der lokale Nachweis enthält keine fehlenden ursprünglichen Keys:

| Designer | Ursprüngliche eindeutige Keys | Fehlende Keys | Erhaltener Speicherweg |
| --- | ---: | ---: | --- |
| Plakat | 55 | 0 | `savePlakatCfg` → `design_config` |
| Einzelflyer | 62 | 0 | `savePlakatCfg` → `design_config` |
| Getränkeflyer | 91 | 0 | `data-design-save` → Angebotsdesign |
| Wochenplan Web | 18 | 0 | `saveHPCfg` → `hp_design_config` |
| Wochenplan Druck | 17 | 0 | `saveHPCfg` → `hp_design_config` |
| HP-Sonderangebote | 17 | 0 | `hpangSave` → Angebotsdesign |

Zusätzliche Adapterkontrollen erhöhen die Kontrollanzahl, ersetzen aber keine
Bestandskeys. Inventur ersetzt weder visuelle Abnahme noch Speicher-/Render-
und Dialogtransaktionstests.

### Architektur und Dateien

Nach der visuellen Bestandsaufnahme werden die vorhandenen F60-F64 ohne
neuen Funktionsumfang konkretisiert: aktive Aktionspanels erhalten expliziten
Sichtbarkeitsbesitz statt konkurrierender CSS-Selektoren. Hauptnavigation und
Zielselect delegieren an die vorhandenen Change-/Clickhandler; weder
Bereichswechsel noch Darstellungsadapter speichern Daten. Die Aktionskarten
behalten die aufklappbare Artikelliste und verschieben sekundäre Befehle in
ein natives Mehrmenü. Ihre Typgrafik benötigt keine zusätzlichen Bildabrufe.
Globale und freie Farbfelder sowie Dialoge werden in derselben Sichtabnahme
geprüft; Farbpaletten verwenden weiterhin die bestehenden Zieladapter.

- `angebote-design.js`: gemeinsame Controls, Feldbesitz und restaurierte
  Sichtbarkeit; Stil-/Palettenadapter; moderne Bereichsauswahl und sechs Tabs.
  Keine Feldkopien mit divergierenden Handlern.
- `angebote-modell.js` / `wochenangebote-renderer.js`: bestehende IDs und
  Originalrenderer erhalten; explizite Farbrollen für Palette und Zusatzfarben.
  Beim Laden nichts schreiben. Stil/Palette/Variante getrennt behandeln.
- `cms.js` / `cms-klassisch.html`: zielbezogene Markerkeys mit generischem
  Read/Write abstimmen, Ereignis-/Vererbungs- und Previewpfade erhalten;
  Wochenplanpalette je Homepage/Druck. Nur direkt erforderliche Änderungen.
- `cms-angebote.js`, `cms-angebote-form.js`, `angebote-editor.js`: gemeinsame
  Aktionsnavigation und Draftübergabe ohne Daten-/Pendingbildverlust.
  Mobile Listen-/Einzelartikelansicht nutzt dieselben Formularnodes.
- `angebote.css`: gemeinsame Dichte/Raster/Dialoge, Höhe und Bedienart
  berücksichtigen; eine mobile Kopfzeile. Hohes Ladentablet gesondert.
- CMS aus `tools/build-cms-neu.js` generieren, Funktionserhaltung mit
  `tools/pruef-cms-abgleich.js`, zweiter Generatorlauf unverändert.
- Bestehende Playwrightdateien erweitern, Testzuordnung aktuell halten;
  echte UI-/Pixel-/Roundtripabnahme auf vier Pflichtansichten plus kleinen
  und kurzen Fenstern. Keine abgeschwächten fachlichen Tests.

### Stil-/Palettenadapter und Aktionsintegration (F61)

`AngeboteModel.styleFamilies` ordnet alte IDs nur lesend sechs globalen bzw.
zehn freien Familien zu. `modern-mag-xl` bleibt echte Bildgeometrie,
`land`/`classic` bleiben getrennt. Das Preisbild ist ein separates
Preisschildpreset. Die acht freigegebenen Paletten besitzen nur Farbwerte;
Markerpalette, Form, Dichte, Bildmaße, Schrift und Verlaufsgeometrie werden
nicht durch die Sammeländerung ersetzt.

Öffentliche Integrations-API in `AngeboteDesign` (kein zusätzliches Skript):

- `controls(layout)` enthält `paletteControls(layout)` mit Buttons
  `[data-offer-palette]` (Wert = Paletten-ID).
- `await applyPalette(layout, id)` bestätigt eigene Farben über `M.dialog`,
  mutiert ausschließlich das übergebene Layout und liefert bei Abbruch
  `false`, sonst `true`. Kein Speichern und kein eigener Historieneintrag.
- Der RootEditor-Clickhandler muss den **aktuellen State `data`** verwenden:
  zunächst `draft = M.clone(M.styleOf(data.layout, target))`, dann
  `await applyPalette(draft, id)`. Nur bei `true`
  `M.applyPaletteColors(data, target, M.effectiveColors(draft))` innerhalb
  genau eines vorhandenen Historieneintrags ausführen und Controls/Vorschau
  aktualisieren. Der Modelladapter aktualisiert Zielhintergründe und gebundene
  Elementfarben an bestehenden Nodes; kein `applyTemplate` oder
  `applyTargetStyleToAll`, weil dies freie Geometrie ersetzen würde.
  Vor einer globalen Sammelflyer-Farbänderung werden nur bislang vererbte
  fremde Zielstile mit ihren bisherigen effektiven Werten fixiert.
  Beim Abbruch darf kein `target_styles` angelegt werden. Eine Referenz auf
  einen früheren State ist nicht gültig.
- `change(layout, input)` verarbeitet `data-style="family"` und `"variant"`
  zusätzlich zu den unveränderten bisherigen Feldern; Stilwechsel benutzt
  `M.useStyle`, nicht das farbersetzende Original-Reset `M.useTemplate`.
- `previewChoices(host, layout, kind)` synchronisiert Familie, Variante,
  Bestands-/Eigene-Farbenanzeige und Palette nach Undo/Redo/Zielwechsel.
- `palettePicker(host, {read, map, defaults, write, changed})` bindet die
  globalen CMS-/Wochenplan-/Homepagefelder an dieselbe Palettenauswahl.
  `write` darf nur bestehende Farbfelder ändern, `changed` verwendet die
  jeweilige bestehende Historie/Vorschau. Keine zweite Persistenz.

Zusätzliche optionale Farbrollen in CMS-`tplColors` laufen über
`getOfferTheme` bzw. die bestehenden Preisfelder; ohne diese Rollen bleiben
alle Legacy-Pixel unverändert. Freie Layouts speichern entsprechende
`decoration`-Farben mit derselben API-Validierung wie bestehende Farben.
`M.registerImage(id, dataUrl)` bleibt unverändert öffentlich.

Die Qualitätsprüfung der Originalvorlagen verwendet die tatsächlich
gezeichneten Namens-/Zusatztext- und Preisgeometrien. Text außerhalb der Ausgabe
oder eine gemessene Überlagerung des ungedrehten Preises durch die ungedrehte
Namensgruppe ist ein blockierender Fehler mit Ziel/Artikel/Element.
Nicht sicher messbare Überdeckungen und Kontrast bleiben ausdrücklich
ungeprüft; daraus wird kein bestandener Prüfpunkt abgeleitet.

### Integrierter Preisschilddialog

Neu bestätigte Griffdarstellung (TC-F19-06 / TC-F60-04): Der Vorschaueditor berechnet
sichtbare Dreh-/Skaliergriffe relativ zur gerenderten Kachel. Sichtbare
Markierung und transparente Trefferfläche bleiben getrennt; Touchziele
mindestens 44 px sowie sämtliche Zahlen-/Tastaturalternativen bleiben erhalten.
Die gemeinsame Griff-API wird vom vorhandenen Originalrenderer-Overlay und
vom Aktionseditor verwendet, nicht durch eine zweite Demoauswahl ersetzt.

Die drei Mockupbereiche „Vorlage & Form“, „Farben“ (Preis/Schild und
Stattpreis) sowie „Größe & Ausrichtung“ nehmen alle tatsächlichen Felder
auf, auch zusätzliche Schriften, Größen und Positionsregler des Bestands.
Die ursprünglichen Feldnodes und Listener bleiben erhalten; temporäre
Hexanzeigen werden beim Schließen entfernt. Transaktionen und
Herkunftsrücksetzen verwenden unverändert die vorhandenen Besitzer.
Der Vorschauausschnitt stammt auch auf Desktop aus dem echten Canvas,
nicht aus dem SVG-Demopreisschild des Mockups.

Notwendige responsive Abweichung: Touchziele bleiben mindestens 44 px
statt der teils kleineren Mockup-Farbfelder. Auf kleinen/kurzen Fenstern
scrollt deshalb nur der Eigenschaftsbereich; Kopf, echte Vorschau und
Abbrechen/Übernehmen bleiben sichtbar. Kein Weglassen zusätzlicher
Eigenschaften zugunsten einer künstlichen Ein-Bildschirm-Abnahme.

### Rolloutgate

SDD und alle zugeordneten TC-Fälle müssen vor Fertigmeldung nachgewiesen sein.
GF100/GF101 bleiben bis zu ihren tatsächlichen Abnahmen offen. Nach grünem
Gesamtstand normal committen/pushen und PR #15 aktualisieren. Nur die zugehörige
Feature-Preview schreibfrei prüfen, niemals main/Produktion oder echte
Dataverse-/SharePoint-/Waagen-Schreibtests in der Preview.

## Entscheidungen

## Produktverbesserungen F52–F59

### Constitution Check

Spezifikation ohne offene Klärungsmarker, bestehende Vanilla-JS-/Python-
Architektur, keine neuen Dienste/Secrets/Dataverse-Tabellen. Vier Zielansichten,
isolierte Schreibtests und ausschließlich PR-Preview. Benutzer hat den Erhalt
der Sichtbarkeitslogik sowie die kompakte Anwendungsübernahme bestätigt.

### Technical Approach und Architektur

Gemeinsame Komponenten in `angebote-design.js` statt parallelem UI-System:
Ansichtswahl/Splitter, kompakte Objekt-Zusammenfassungen und native modale
Eigenschaften. Vorhandene Controls samt IDs und Listenern verschieben statt
kopieren. Dialoge bleiben im zuständigen Root und damit im Vollbildcontainer.
Während einer Transaktion bestehende Preview-Ereignisse weiterreichen, aber
Historien-/Dirty-Änderungen bis zur Bestätigung puffern; bei Abbruch den
gesamten vorherigen fachlichen und Historienstand restaurieren.

Die erneute Layoutkorrektur fasst die vorhandene Bereichsnavigation über
native Auswahlen zusammen, behält die ursprünglichen Handler und sämtliche
Ziele bei und stellt mobil die Eingaben ohne Miniatur-Split in den Vordergrund.
Die Aktionsleiste bleibt erreichbar; die separate Motivansicht bietet immer
einen Rückweg. Werkzeugauswahl orientiert sich an der tatsächlichen Spaltenbreite.
Für präzise Mausbedienung ab 600 CSS-px erhalten einzeilige Arbeitsaktionen
und kompakte Auswahlzeilen eine tatsächliche Höhe von 32 px; gemeinsame
CSS-Dichtetokens steuern auch ihre Zeilen. Telefone und Grobzeiger behalten
44 px Trefferhöhe. Native Radios ersetzen die großen 4/6-Kacheln, während
die Auswahlsemantik und Bedienung vollständig erhalten bleiben.
Abnahme: TC-F52-04/05, einschließlich tatsächlicher Rechtecke statt
einer bloß kleineren Buttonfüllung.

Das Modell kapselt eingefrorene Herkunftsbasen, gezielte Objektübertragung,
Duplizieren mit neuer ID-Zuordnung und Qualitätsbefunde. Herkunftsbasis enthält
nur Gestaltung, keine zweite Kopie von Produktbildern oder Artikeldaten.
Bestehende Layouts ohne Basis werden explizit als gespeicherte Gestaltung
bezeichnet. Aktuelle Vorgaben nur auf ausdrückliche Anforderung laden.

Dataverse behält seine bestehenden atomaren Changesets und If-Matchs.
Zusätzlicher Revisionsvergleich zwischen gelesenem und aktuellem Stand
schließt die bisherige Lücke vor dem Changeset: gleiche Artikel-IDs allein
erkennen zwischenzeitliche Inhaltsänderungen nicht. Verglichen werden alle
Artikel und der zugehörige Layoutstand. Kein automatischer Konflikt-Retry.
TC-F55-03 prüft Standardladen im Einzelflyer, wiederholtes Speichern mit dem
jeweils bestätigten Stand und einen echten externen Revisionskonflikt.
Vorlagenladen bleibt eine lokale Gestaltung und verändert keine Revision.

### Key Decisions

| Entscheidung | Wahl und Grund |
| --- | --- |
| Speicher-/Publikationslogik | Bestehende Dataverse-/Feature-Verträge getrennt erhalten; keine zusätzliche Freigabe erfinden |
| Vorschau | Echte vorhandene Canvas-Ausgabe plus Kachelausschnitt, kein zweiter vereinfachter Renderer |
| Modalität | Native Dialoge mit transaktionalen Historienadaptern und festen Footeraktionen |
| Vorlagen | Eingefrorene Gestaltungsbasis; Altbestand ohne fingierte Vererbung |
| Mehrfachübertragung | Explizite Eigenschaften und Zielartikel, ein Undo-Schritt; keine Preise oder Bildzuordnungen |
| Qualitätscheck | Bestehende Pflichtdaten-/Rendererfehler wiederverwenden, optionale Bild-/Kontrasthinweise getrennt |

### File-Level Change Map

| Pfad | Änderung | Zweck |
| --- | --- | --- |
| `static-site/js/angebote-design.js` | ergänzen | Gemeinsame kompakte Hülle, Sichtbarkeit/Ansichten, Objektfenster, Transaktionen |
| `static-site/css/angebote.css` | ergänzen | Systemtypografie, dichte Felder, responsive Raster und Dialoge nach gemeinsamem Schema |
| `static-site/js/angebote-modell.js` | ergänzen | Quellenbasis, Übertragung/Duplizierung, gezielte Qualitätsbefunde und gleiche Ausgabe |
| `static-site/js/angebote-dataverse.js` | ergänzen | Revisionsstand und korrekter gespeicherter Status; keine geänderte Sichtbarkeitslogik |
| `static-site/js/cms-angebote.js` | ergänzen | Duplizieren ohne Write, Erfassungsstatus, Verlassensschutz und Fehlerfokus |
| `static-site/js/angebote-editor.js` | ergänzen | Kontext, Herkunft, Dialogadapter, Mehrfachübertragung, Qualitätsprüfung, Speicherstatus |
| `static-site/cms.js` | ergänzen | Getrennte Standarddesigner-Adapter, Dirty-/Historienrestaurierung |
| `api/angebote/__init__.py` | ergänzen | Geladenen Revisionsstand liefern und vor atomaren Änderungen vergleichen |
| `api/shared/angebote.py` | ergänzen | Begrenzter rückwärtskompatibler Herkunftsvertrag |
| `tests/cms-angebote-ablauf.spec.js` | ergänzen | Isolierter Roundtrip, Kopien, Zustände, Konflikte |
| `tests/angebote-flyer.spec.js` | ergänzen | Echte Renderer-/Fenster-/Ziel-/Historienparität |
| `tests/test_angebote_dataverse_actions.py` | ergänzen | Same-ID-Inhaltskonflikte ohne echten Datenzugriff |
| `tests/test_angebote.py` | ergänzen | Herkunftsvalidierung und Roundtrip |
| `docs/ui-designstandard.md` und vorhandene Anwenderhilfe | nachführen | Freigegebene Bedienung und korrekte Speichersemantik |
| CMS-Generatorquellen/-ausgaben | bei nötiger Markupänderung generieren | Keine manuellen Abweichungen zwischen CMS-Varianten |

### Vorher-/Nachher-Übernahmematrix

| Vorhandene Funktion/Eigenschaften | Erhaltener Zielort | Prüfung |
| --- | --- | --- |
| Name, Zusatz, Preise, Menge/Gebinde/Pfand, Kennungen | Direkte Artikelzeilen/Erfassung | F42, TC-F58-01 |
| Artikelsuche, Stamm-VK, EAN, Bildsuche/Datei/Paste/Entfernen | Erfassung und bestehendes Bildmenü | F42, TC-F57-01, TC-F58-01 |
| Gesamtvorlagen, Dichte, eigene Vorlagen, Hintergründe/Dekoration | Vorlagen-/Weitere-Gestaltung-Reiter | F35/F38, TC-F52-01 |
| Schriftart/-größe/-farbe, Namen/Zusatz, Textausrichtung | Objektfenster Schrift; übrige Textwerte erhalten | F48/F50, TC-F52-01 |
| Preisschildvorgaben inkl. Rot/Gelb, alle Farben/Form/Rundung/Neigung/Größe | Objektfenster Preisschild | F49, TC-F52-01 |
| Bildposition/Skalierung/Drehung, Ghost, Duplikat/Kopien, eigenes Bild und Reset | Bildobjektfenster und vorhandene Direktwerkzeuge | F27/F44, TC-F52-01 |
| Freie Texte/Flächen/Logo, Ebenen, Sichtbarkeit, Transparenz, genaue Positionen | Vorhandene Element-/Weitere-Gestaltung-Werkzeuge | F3/F27, TC-F58-01 |
| Erste echte Musterkachel, Ziehen/Skalieren/Drehen, Tastatur-/Touchäquivalente | Tatsächliche Motivfläche plus Eigenschaften | F44/F50, TC-F58-01 |
| Vier getrennte Zielgestaltungen, native Waage | Zielwahl, jeweilige echte Vorschau/Export | F23/F47, TC-F58-01 |
| Undo/Redo, Speichern, Verwerfen, Standards übernehmen | Gemeinsame feste Aktionen; Objektübernahme ersetzt Speichern nicht | F39/F55, TC-F52-01 |
| Einpassen/Zoom/Splitter/Vollbild | Ansichtssteuerung, sichtbarer Vollbildknopf | F43/F51, TC-F52-02 |
| Druck/Teilen/Waage, Ausgabeprofile, Fehlerrückmeldung | Bestehender Ausgabereiter plus Qualitätsprüfung | F6/F56, TC-F58-01 |
| Alte Feature-Entwürfe/Freigaben, Dataverse-Aktionen, Kundenansicht | Bestehende getrennte Datenwege | F4/F18/F55, TC-F58-01 |

### Test Strategy

- Unit: Vorhandenes `unittest` für Angebots- und Dataverse-Verträge; Ausgangsbasis
  76 Tests erfolgreich. Kein zusätzliches pytest erforderlich.
- Integration: Vorhandene Playwright-Specs mit vollständig abgefangenen
  API-Schreibwegen und lokalem Static-Server; alle vier Viewports.
- TC-F52-01/02 und TC-F54-01: tatsächliche Dialog-/Feld-/Canvas-Geometrie,
  Tastatur/Fokus, Live-Pixel, Cancel/Apply/Undo/Redo und Vollbild.
- TC-F53-01/02: Quellenbasis, Altbestand, getrennte Ziele und Wiederöffnung.
- TC-F55-01/02: tatsächliche Statusübergänge und zwei geladene Revisionen;
  API-Prüfung vor Changeset und UI-Erhalt nach 409.
- TC-F56-01: konkrete Daten-/Renderfehler sowie getrennte Hinweise/Fehlerfokus.
- TC-F57-01/02: Kopie ohne Write, ID-/Layoutzuordnung und selektive Übertragung.
- TC-F58-01: vollständiger Erfassungs-/Gestaltungs-/Speicher-/Ausgaberoundtrip
  plus Regression der offenen F46–F51 und Übernahmematrix.
- TC-F59-01: normale Branchveröffentlichung, Workflowerfolg und schreibfreie
  Previewprüfung des tatsächlichen Commitstands.

### Risks & Mitigations

| Risiko | Gegenmaßnahme |
| --- | --- |
| Preview teilt produktives Dataverse | Tests lokal mit Mocks; live ausschließlich lesen |
| Verschobene Controls verlieren Listener | Vorhandene Nodes und Rootdelegation erhalten; Matrix-/Ereignistests |
| Popup-Abbruch beschädigt Redo/Dirty | Ganze Transaktion sichern und exakt restaurieren |
| Vorlagenherkunft im Altbestand unbekannt | Ehrlicher Zustand ohne erfundene Basis oder automatische Migration |
| Neue Revisionsprüfung vs. alte Clients | Vertrag und alle abhängigen Aufrufer/isolierten Testdoubles gemeinsam ändern |

### Rollout

SDD zuerst, danach geordnete Umsetzung und gezielte Prüfungen. Keine
Veröffentlichung eines nur teilweise grünen Stands. Vorhandene Änderungen
F46–F51 erhalten und mitprüfen. Normaler Commit/Push auf bestehenden
Featurebranch, PR-Preview abwarten; keine Produktion und kein main-Merge.

F50: Bezeichnung/Zusatz in einem Originalrenderer-Helfer zeichnen und
echte Gruppenmetadaten liefern. Namensschrift, -größe, -farbe und direkte
Namens-Overrides in bestehende Konfigurations-/Snapshot-Verträge aufnehmen.
Native Zeigerbedienung der ersten Plakatkachel ausdrücklich prüfen.

F51: Vollbildschaltfläche außerhalb der scrollenden Werkzeugfelder
anbringen; vorhandene Fullscreen-API und explizite Fehleranzeige verwenden.
Gemeinsame Designhülle und Angebotswerkzeugleiste behalten ihre Zustände.

F49: Zentralen TAG_PRESETS-Vertrag wiederverwenden. Eigenständige,
validierte Preisschildwahl im Zielstil speichern; Altentwürfe mit
Gesamtvorlage `price-image` weiter lesen, explizite Vorgaben haben Vorrang.
Preisbild-Darstellung von der Gesamtvorlagenkennung entkoppeln;
keine neue Gesamtvorlage ergänzen. Backend-Vertrag und Roundtrip testen.

F48: Bezeichnung und Zusatztext gemeinsam im Namensbereich rendern,
normale Detailgröße mit Gewicht 600. Ein bisher separat gespeichertes
Beschreibungselement liefert nur die Detailtypografie, nicht eine
unabhängige Position. Renderer und Editor verwenden dieselbe Gruppen-
Geometrie; ursprüngliche Artikeldaten und Ausgabeziele erhalten.
Originalrenderer und kompakte Ausgaben entsprechend abgleichen.

F47: CMS-Originalrendering bleibt für Sammelflyer/Karte/Einzelflyer erhalten.
Das Waagenziel verwendet stattdessen den vorhandenen nativen Zielrenderer
und seine getrennten Elemente/Stile. Editor-Auswahl, Inspector und
Stiländerungen unterscheiden echte CMS-Ziele vom freien Waagenziel.
Bearbeitungsgruppen einmalig pro DOM-Knoten öffnen; Auswahl-/Aktionsmenüs
ausnehmen. Pixelvergleich gegen native Zielgestaltung und UI-Roundtrip prüfen.

F46: Gemeinsame, ansichtsbezogene Splitter-/Aktionsleistenhelfer in
`angebote-design.js` verwenden; keine zusätzliche Bibliothek oder
Persistenz. Bestehende DOM-Controls verschieben, IDs/Ereignisse erhalten.
Standarddesigner zeigen allgemeine Werkzeuge in einem eigenen Reiter,
nicht vor jedem aktiven Feldpanel. Speichern/Undo/Redo plus Aktionsmenü
ersetzen mehrzeilige Fußleisten. Der Hilfekonverter erfasst auch statische
`div.an-note`, lässt Status-/Fehler-/interaktive Inhalte intakt.
Vorschaudialog und freier Ersteller erhalten denselben zweispaltigen
Arbeitsrahmen; der wöchentliche Vorschaueditor trennt Bildhost und Tools
über den bestehenden `toolsHost`-Vertrag. ResizeObserver passt Motive
an verfügbare Fläche und verstellte Breite an. Messbare Mindestflächen
und Kontraste prüfen, statt nur DOM-Sichtbarkeit als UX-Nachweis zu nehmen.

F45: Die bestehenden CSS-Raster des Aktionsvorschaudialogs spiegeln:
bei freier Gestaltung Element-/Artikelbereich und Gestaltung links,
Motiv rechts; bei Original-Wochenvorlagen zusätzlich das innere
Inspektorraster spiegeln. Explizite Spaltenzuordnungen für Desktop und
schmale Tablets konsistent ändern, mobile Vertikalanordnung beibehalten.
DOM, Vorschaucontroller, Renderer und Speicherwege bleiben unverändert.
Bestehende Geometrieverträge auf die rechte Bildspalte aktualisieren;
echte Motiv-/Werkzeugrechtecke über alle Ausgabeziele und Einstiege messen.

F44: Plakat-/Einzelflyervorschau erhält den vorhandenen Vorschaueditor mit
echten `_elMeta`-Geometrien des Originalrenderers statt eines statischen
PNG-Bildes. Ausgabeweite Inline-Anpassungen werden als zwei getrennte
Objekte im bestehenden `design_config` gespeichert und vom gemeinsamen
Renderer vor vorhandenen Artikel-Overrides angewendet. CMS-UI-Lesen,
Anwenden, bestehende getrennte Historien und Snapshotvalidierung nehmen
die Objekte auf; weder neue Dataverse-Spalten noch Artikel-Override-Writes.
Vorschau-Rendertickets verhindern Überholen bei Gesten und Reiterwechseln.
Bestehende Bildnachlade-/Fehlerwege bleiben erhalten. Tests prüfen echte
Rendergeometrien, persistierte und verworfene Zustände sowie Altbestand.

F43: Gemeinsame `workspace()`-Hülle erhält links einen scrollbaren
Werkzeugkörper und einen separaten Aktionsbereich, rechts einen reinen
Bildviewport mit skalierbarem Inhalt. Bestehende Controls werden verschoben,
nicht kopiert; der Vorschaueditor bindet seine Werkzeugereignisse direkt
am Werkzeugknoten statt am gemeinsamen Bildhost. Geteilte CMS-Vorschauen
werden beim Reiterwechsel samt Werkzeugen und aktuellem Viewportadapter
in den passenden Designer übernommen. ResizeObserver passt Bildrahmen bei
Inhalts-, Fenster- und Reitergrößenänderungen ein; Zoom ist rein visuell
und verändert weder Design noch Undo. Vollbild verwendet die Workspace-Hülle
mit erreichbaren Werkzeugen und behandelt Fehler sichtbar.

Die gemeinsame CMS-Laufzeithülle gruppiert die vorhandene Designnavigation
in einer eigenen Kopfzeile, ohne Generatorquelle oder Feldkennungen zu ändern;
alle Haupt-/Unterreiter bekommen begrenzte Inhaltsbereiche mit korrektem
`min-height:0`. Statische Hilfen werden über einen gemeinsamen Helfer in
native, fensterbegrenzte Info-Popover umgewandelt; dynamische Status-/Fehler-
und Retryelemente bleiben links sichtbar. Wochenplan und gemeinsame
Einstellungen behalten ihre vorhandenen DOM-/Speicherwege, erhalten aber
ebenfalls bildreine rechte Vorschauflächen. CSS verwendet den tatsächlich
verfügbaren Bereich statt pauschal 220px abzuziehen. Mobile Anordnung mit
sichtbarer oberer Vorschau und darunter scrollbareren Werkzeugen.
Gezielte F43-Geometrie-, Tooltip- und Bedienregressionen sowie angepasste
F38/F40-Layoutverträge auf allen vier Ansichten; Generator-/Paritätsprüfung
und direkt zugehörige Bedienhilfe aktualisieren.

F42: Der gemeinsame Capture-Controller verschiebt die bestehenden Eingaben
und Bildaktionsknöpfe aus `CMSAngeboteForm.row()` in beschriftete Zeilen und
ein natives Popover am Vorschaubild; der klassische Formularrenderer bleibt
unverändert. Beschreibung und Getränkeangaben bilden eine dauerhaft sichtbare
zweite Zeile. Kachelwahl zieht in die Metadatenzeile. Gemeinsames CSS mit
Containerumbruch erhält breite Desktopspalten und schmale Touchbedienung.
Artikeltreffer und Bildmenü verwenden die native Popover-Top-Layer innerhalb
des modalen Dialogs, mit gemeinsamer fensterbegrenzter Positionierung am
Auslöser, Aufwärtsöffnung und Neupositionierung bei Scroll/Resize. Vorhandene
Zeilenbezüge und delegierte Bildaktionen bleiben erhalten; keine neuen APIs.
Neue Fälle in `cms-angebote-ablauf.spec.js` decken Feldgeometrie, echte
Such-/Upload-/Paste-Verträge und am unteren Dialogrand anklickbare Treffer
auf vier Viewports ab. Bestehende Bildtests öffnen zuvor das neue Menü.
Bedienhilfe aktualisieren, anschließend sämtliche offenen Designeränderungen
gezielt abnehmen und zusammen ausschließlich auf PR #15 veröffentlichen.

F41: Der Standarddesigner lädt höchstens sechs vorhandene Getränkeartikel
über `AngeboteDataverse.load()` und die vorhandenen Bildhelfer rein lesend.
Die Daten bleiben separat vom `design`-Objekt und seinem Undo-Verlauf.
`sample()` akzeptiert optionale Vorschauartikel, vergibt für wiederholte
Kacheln aber weiterhin eigene IDs. Eine sichtbare Hinweiszeile neben der
Vorschau benennt Quelle, Leerzustand oder Bildfehler und bietet bei Fehlern
erneutes Laden. Asynchrone Vorschaugeneration bleibt über vorhandene Tickets
gegen Überholen geschützt. Keine neuen Speicherfelder oder Uploads.

F40: `workspace()` akzeptiert optionale Reiternamen und richtet seine
Tastaturnavigation nach deren Anzahl aus. Ein kleiner HP-Adapter verschiebt
die vorhandenen vier Kartenkörper in die drei passenden Werkzeugreiter,
ohne Eingabefelder zu duplizieren. Er verwendet dieselbe Vorschau-, Speicher-
und Verlaufskomponente. `AngeboteKunden` stellt die aktuelle Wochenauswahl
als Vorschauartikel und seinen bestehenden Bildpainter bereit. Der Painter
kann zusätzlich vorhandene Artikelnummern über `AngeboteDataverse.findImage()`
auflösen; das ist eine lesende Suche, kein Upload. Der CMS-Controller lädt die
Vorschauartikel einmal mit sichtbarem Lade-/Fehler-/Leerzustand und rendert
Farbänderungen weiter synchron mit `homepageCard()`. Keine fiktiven Bildlinks,
keine zusätzlichen Datenmodelle oder neuen API-Verträge.
Der zusätzliche `drop-shadow` der alten Produktbildklasse entfällt in
`style.css`; die Homepage kapselt ihre Bilder zusätzlich mit `filter:none`.
Canvas-Produktbilder bleiben schattenfrei, vorhandene Karten-/Tag-Schatten
und ausdrücklich angelegte Bildkopien werden nicht verändert.

F39: Ein gemeinsamer lokaler Snapshot-Verlauf in `AngeboteDesign` bindet
Undo-/Redo-Buttons und zielgebundene Tastenkürzel. Er speichert maximal 30
Schritte und gruppiert Vorschaugesten über optionale begin/end-Hooks des
bestehenden Vorschaueditors. Im Getränkedesigner werden Designdaten ohne
Serverversion erfasst und über bestehende Feld-/Vorschauhelfer restauriert.
Der CMS-Adapter liest nur die betroffene Ausgabe aus `cfgReadUI()` und
restauriert sie über `cfgApplyUI()`, unter Erhalt der anderen Ausgabe und
deren Vorlagenfarben. Ereignisse werden nach bestehender Delegation erfasst;
reine Navigationsaktionen ändern keinen Snapshot. Der Aktionseditor behält
seinen vorhandenen Verlauf; Toolbar-Redo, Statusnachführung und scoped
Tastenkürzel schließen die Erreichbarkeitslücke. Keine Serverhistorie.

F38: `AngeboteDesign.workspace()` baut die gemeinsame Arbeitsfläche für alle
Designer. Das Rot/Gelb-Preisbild erhält die unveränderte OFL-Schrift Anton
als lokale Fontdatei mit Lizenz; ein gemeinsamer Promise-basierter Fontloader
wartet in allen asynchronen Render-Einstiegen vor dem Zeichnen auf die Datei.
Nur die großen Preisziffern wechseln die Schrift, die Cent rücken über den
Dezimalpunkt. Die bisherige Schrift der übrigen Inhalte bleibt erhalten.
Die Arbeitsfläche hat fünf Werkzeugreiter, Vorschau und Speicherleiste.
Bild-/Preisanker werden als zusammengehörige Gruppen mit einem automatisch
an der Containerbreite umbrechenden Raster angeordnet; bei genügend Platz
stehen sie nebeneinander statt untereinander. Die Bildbreite nutzt beide Spalten.
Der Getränkedesigner übergibt seine bestehenden Kontrollgruppen; der
CMS-Adapter verschiebt die Original-Eingabeknoten von Plakat/Einzelflyer in
dieselben Gruppen (keine Kopien oder neuen Datenmodelle). Die bisherige
Kartenstruktur wird dabei entfernt. Die Original-IDs, Delegationsaktionen,
Speicherwege und Renderer bleiben erhalten. Gemeinsame CSS-Regeln bestimmen
Desktop-/Tabletspalten und mobile Reihenfolge. Der Generator markiert nur
die moderne CMS-Fassung für diese Integration. `cfgSwitchSection()` aktiviert
den jeweiligen Adapter und die passende Live-Vorschau. Bildnachladen der
Einzelflyervorschauen verwendet einen gemeinsamen Helfer.
Rot/Gelb wird zusätzlich als `tagPreset`/`tagShape` im Originalrenderer
angeboten, nicht als Ersatz der neun Blattvorlagen. Fünf neue
ausgabegetrennte Farben werden über die bestehenden PERSEC-Mechanismen
gelesen/gespeichert und im Wochenaktions-Snapshot zugelassen.
Die eigentliche Preisbild-Zeichenfunktion wird vom Getränkemodell in den
gemeinsamen Wochenrenderer verlagert und von beiden Wegen wiederverwendet.
Alle vier Original-/Magazin-Zeichenzweige berücksichtigen die neue Preisform.
Der Vorlagenbereich erhält zusätzlich ein initial geschlossenes `details`
mit „Eigene Designvorlagen“ als Summary, gemeinsam für alle drei Designer.
Vorschau und Desktop-/Tabletwerkzeuge bekommen begrenzte Höhen,
`overflow-y: scroll`, `scrollbar-gutter: stable` und
`overscroll-behavior: contain`. Auf dem Handy begrenzt der Vorschaucontainer
statt der Zeichenfläche die Höhe; das Motiv behält sein Seitenverhältnis.
Ein echter Wheel-Test prüft Scrollpositionen von Vorschau und Dokument.
Gezielte F38-Layoutfälle auf vier Ansichten, Speicher-/Bildregression am
Desktop, Generatorabgleich und idempotente Erzeugung; ausschließlich
Feature-Preview veröffentlichen und read-only nachprüfen.

F31/F32: `cmsPreviewTools()` hängt `#an-design-options` direkt als Seitenpanel ein
(kein `details`). `D.controls()` kennzeichnet Bereiche mit `data-side-panel`
(`design`, `marker`); der Editor ergänzt Element/Artikel. Breite des CMS-Dialogs
steuert die Klasse `an-cms-cols` (≥ 1000 px, drei Spalten) bzw. `an-cms-tabs`
(Reiter Element · Artikel · Vorlage · Marker), die Reiterwahl bleibt im Editor-
Zustand. F32 ändert nur Markup-Titel/Reihenfolge in `cms-klassisch.html` und die
Darstellung in `cms-neu.css`; IDs und `data-action` bleiben (Wächter
`tools/pruef-cms-abgleich.js`), Generator `tools/build-cms-neu.js` erzeugt
`cms.html`/`cms-neu.html`. Keine API-Änderung.

F30: `an-defaults` im Editor ruft für Nicht-Sammelziele `applyTargetStyleToAll`
statt `applyTargetTemplate` (nur gewählter Artikel) auf und übernimmt nur die
Feinverschiebungen des gewählten Ziels aus den Designstandards; Verschiebungen
anderer Ziele bleiben. Dialogtext angepasst, Hinweis in `angebote-design.js`.
Keine API-Änderung. Betroffen: `angebote-editor.js`, `angebote-design.js`,
Editor-Tests, Anwenderhilfe.

F29: Der gemeinsame Kundenadapter fügt die Flyer-Werkzeuge in die vorhandene
`.ang-week-nav` ein; Kundenansichten ohne Wochenleiste behalten den bisherigen
Werkzeugcontainer. Die mobile Zeitraumanzeige zieht in dieselbe Leiste um.
Gezielte Regeln in `angebote.css` richten die Aktion rechts aus und wechseln
bei schmaler Breite auf ein kompaktes Zweispaltenraster. Mehrfachauswahl,
Wochenfilter und Original-Viewer werden wiederverwendet. Keine API-Änderung.
Betroffen: `angebote-kunden.js`, `index.html`, `angebote.css`, Kundenansicht-
Tests und Anwenderhilfe.

F21: `paintCards` rendert mit der Option „halbfett“. `fitted`/`renderElements`
wählen dann Gewicht 600 mit Systemschriftstapel; der Original-Wochenrenderer
erhält `opts.semibold` und ersetzt dafür Schriftsetzungen (bold/600–900) am
Zeichenkontext. Ohne Option bleibt alles unverändert.

F20: Neue Stilkennungen `half-red`, `half-green`, `half-blue` (Flag `half`) sowie `tag-red`, `tag-green`,
`tag-blue` (Flag `tag`, Aufteilung der Originalkachel mit gedrehtem Preisschild)
in `templateStyles`. Sammelflyer-Kacheln und die Zielgestaltungen
(Kachel, Einzelflyer, Waage) erhalten je einen eigenen Zweig mit festen
Koordinaten: bei `half` Bildbreite = halbe Flächenbreite, rechte Textspalte, volles
Preisband; bei `tag` Bildfläche über die volle Breite mit überlappendem Preisschild. Die Originalvorlagenauswahl der CMS-Wochenangebote filtert `half`
heraus, weil deren Renderer nur die Originalvorlagen kennt. Die Serverliste
`TEMPLATES` wird um die drei Kennungen erweitert. Keine Datenmigration.
F18-Korrektur Speichern/Meldungen: Neue Artikel werden mit der vom Client
vergebenen GUID als Dataverse-Primärschlüssel angelegt, sodass Zeilen-,
Layout- und Bildbezüge stabil bleiben und `original_ids` nach dem Speichern
übereinstimmen. Der Client übernimmt die in der Antwort gelieferten
gespeicherten Kennungen. Fehler der Aktions-API werden nach Status in
verständliches Deutsch übersetzt. Globale Seitenresets dürfen den automatischen
Dialogrand nicht entfernen: `.an-dialog`/`.an-viewer` erhalten `margin:auto`.

F19: Nur die Aktionsvorschau erhält einen höhenbegrenzten Arbeitsbereich
mit unabhängig scrollbar bedienbarer Seitenleiste und eingepasstem Motiv.
Bestehende Artikel- und Gestaltungseingaben wiederverwenden. Der gemeinsame
Wochen-Vorschaubearbeiter kann seine Werkzeuge in dieselbe Seitenleiste
einsetzen; seine Original-Zeichenfunktionen bleiben unverändert.
Aufklappende Werkzeuge im Pointer-Pfad entfernen: sie verschieben bisher
die Zeichenfläche beim Auswählen. Auswahl unmittelbar aktualisieren und
Drehgriffe für native sowie originale Wochen-Elemente ergänzen.
Transformationen verwenden bestehende Layout-/Override-Daten und Historie.
Gezielte Playwright-Tests messen echte Pointer-Bewegungen, unveränderte
Canvas-Position beim Werkzeugscrollen und Speicherung auf vier Viewports.
Betroffen: Angebote-Editor, gemeinsamer Vorschau-Editor, Angebote-CSS,
bestehende UI-Tests und Anwenderhilfe. Keine API-/Schemaänderung.

F18-Korrektur: Listenadaption bleibt ohne Vorlagen-/Bildnetzwerkzugriffe.
Originale Wochenvorlagen erst beim Öffnen laden. Fehlende Artikelbilder im
Erfassungsdialog asynchron nachladen; abgelaufene CMS-Downloadlinks über die
bestehende Werbebildsuche erneuern. Ursprüngliches CMS-Markup und kompakte
Darstellung wiederverwenden, einschließlich aufklappbarer Aktionsartikel.
Betroffen: gemeinsames Formular, Dataverse-Adapter, Modell-Bildauflösung,
Erfassungscontroller, Vorschau, gezielte Tests und Anwenderhilfe.

F18 ersetzt den separaten Schritt-Editor und die Blob-Aktionsablage für neue
Aktionen. Bestehende Dataverse-Angebote erhalten typisierte Getränke-/Artfelder;
aktionsbezogene Layouts verwenden vorhandene Seitenkonfiguration. Ein
transaktionaler Action-Save übernimmt Artikel und Layout zusammen. Schema und
Testumgebung werden vor realen Schreibzugriffen geprüft. Die acht optionalen
Schemaergänzungen und ein Preview-Rollout mit gemeinsamem produktivem Bestand
benötigen ausdrückliche Freigabe; keine Migration bestehender Datensätze.
Schreibtests bleiben auf isolierte Testdaten beschränkt.

Ein gemeinsamer CMS-Erfassungscontroller stellt kompakte Zeilen mit direkter
Autovervollständigung und Bildwerkzeugen für CMS, Kiosk und Angebotsseite bereit.
Die bestehende Vorschau-/Elementgestaltung wird wiederverwendet, aber aus der
Vorschau geöffnet statt als Pflichtschritt. Speichern statt Entwurf/Freigabe.
Bestehende Feature-Blob-Aktionen bleiben über einen gekennzeichneten Bestandsweg
erreichbar. Sie werden weder migriert noch in Dataverse doppelt geschrieben.

Die 4/6-Auswahl sitzt bereits im Getränkedialog und speichert `layout.density`.
Vorhandene `templates` teilen nach dieser Dichte in vollständige Folgeseiten auf.
Ein Wechsel erhält Artikel, Bilder, Pfand und Reihenfolge, erzeugt neue
Sammelraster nur nach dem vorhandenen Bestätigungsmechanismus für freie Layouts.
Einzelziele bleiben dabei unangetastet. Sonderaktionen behalten ihre
Originalrenderer und deren bestehende Raster.

Betroffene Komponenten: bestehende Angebote-API und gezielte Validierung,
gemeinsamer Erfassungscontroller, Angebotseditor als Vorschauwerkzeug,
CMS/Kiosk-Einstiege, Kundenadapter, direkt betroffene Tests und Hilfe.
F18 hat Vorrang vor den folgenden historischen Architekturentscheidungen.

F16: Eine kleine gemeinsame Vorschau-Bearbeitungsfläche verbindet die
vorhandenen Elementdaten bzw. Original-Override-Metadaten mit Pointer-,
Tastatur-, Dreh- und Skalierwerkzeugen. Der Originalrenderer liefert zusätzlich
Trefferflächen für Plakat-Bilder und Preise; seine bestehende Zeichenlogik und
Overrides bleiben maßgeblich. Getränkestandards speichern artikelunabhängige
relative Elementanpassungen im Layout. Neue Vorlagen instanziieren diese für
die jeweiligen Artikel-IDs. Der bestehende `drawSavingsBurst` rendert die
konfigurierbaren Ersparnismarker auch für Getränke; Beispieldaten haben
Stattpreise. Der Validator erlaubt nur bekannte Markeroptionen und begrenzte
Gestaltungsanpassungen.
Ein bestätigter Reset setzt nur die Vorschau des gewählten Getränkestandards
auf `blank` plus eingebaute Vorlagenwerte zurück. Ein separater Speicherklick
bleibt erforderlich; die Oberfläche erklärt Standard und Vorlagenbibliothek.

F15: Die Übersicht verwendet eine schmale Werkzeugleiste, Wochenfilter und
kompakte Aktionszeilen mit allen Direktaktionen. Vorschau und Teilen rendern
den Entwurf ohne Schreibzugriff; Waage verwendet den bestehenden Versanddialog.
`POST ?action=delete` entfernt nach Versions- und ETag-Prüfung nur den
Aktionskopf. Unveränderliche Revisionen/Bilder werden nicht rekursiv gelöscht
und sind ohne aktive Freigabe nicht öffentlich erreichbar.

F14: Plakat-/Einzelflyer-Zeichenfunktionen und ihre reinen Helfer werden
mechanisch aus `cms.js` in `js/wochenangebote-renderer.js` ausgelagert.
Das CMS ruft dieselben Funktionen mit seinen bestehenden Konfigurations- und
Override-Gettern auf. Ein Adapter im Angebotsmodell bildet Centwerte und
authentifiziert geladene Bilder auf die ursprüngliche Artikelform ab.
`layout.cms` speichert ausschließlich die benötigten Designwerte und die
Overrides der Aktionsartikel. Der API-Validator erhält den begrenzten,
JSON-validierten Snapshot auch in der öffentlichen Revision.
Neue Wochenaktionen verwenden sechs Artikel je Originalplakat; bestehende
freie Dokumente wechseln nur nach ausdrücklicher Bestätigung.
Originaleinstellungen ersetzen in diesem Modus die unpassenden freien
Elementwerkzeuge. Getränkemodell und Altbestandsdaten bleiben unverändert.

Der Kiosk erhält einen normalen `panel-angebote` mit dem gemeinsamen
`an-root` und denselben Skripten wie die eigenständige Seite. Der Reiter ruft
`K.switchTab('angebote')` auf; kein Seitenwechsel und kein iframe.

Eigene Produktdateien und Zwischenablagebilder mit Strichcode werden beim
Übernehmen im Artikeldialog zuerst über den bestehenden authentifizierten
`POST /api/werbebilder` unter dem Strichcode gespeichert, danach als privater
Angebots-Snapshot. Fehler brechen die Übernahme ab. Ohne Strichcode bleibt
das Bild privat und ein Hinweis erklärt dies. Suchtreffer und freie
Gestaltungsbilder bleiben reine Snapshots.
Private Vorschaubilder werden über den bestehenden authentifizierten
Modell-Bildloader geladen und als kleine Canvas-Vorschau dargestellt;
direkte, nicht authentifizierbare img-API-URLs entfallen im Editor.

Die gemeinsame Kundenansicht filtert ausschließlich nach Zeitraum, nicht
nach interner Angebotsart. Kategorieknöpfe und Kategorienzustand entfallen
in `angebote-kunden.js`; Flyerauswahl und Wochenumschaltung bleiben erhalten.
Der öffentliche Snapshot-/Gültigkeitsvertrag bleibt unverändert. Tests
prüfen gemischte Wochen-/Getränkeaktionen und Altangebote schon beim Öffnen.

Artikelkernfelder werden über die vorhandenen `data-prop`-Änderungshandler
direkt in der Liste bearbeitet. Zusatzfelder bleiben inline aufklappbar, der
vorhandene Dialog optional für Bilder/Details. Feldänderungen aktualisieren
Zusammenfassung, Rabatt, Literpreis und Vorschau ohne Austausch der Eingaben.
Die bisherige starre Vier-Zeilen-Höhenprüfung wird zugunsten lesbarer
Direkteingaben durch Feldgrößen-, Fokus- und Überlaufprüfungen ersetzt.

Der vorhandene Elementinspektor zieht direkt in die Vorschau. Häufige
Werkzeuge sind immer sichtbar, weitere Felder aufklappbar; die explizite
Gestaltungsansicht öffnet sie weiterhin. Bestehende Upload-, Element- und
Undo-Wege werden wiederverwendet. Elementauswahl wechselt nicht mehr den
Bearbeitungsschritt. Ein echter 44-Pixel-Größenanfasser erweitert die vorhandenen
Pointer-Handler für Maus und Touch; Bilder werden proportional skaliert.
Tests bedienen die sichtbaren Werkzeuge statt nur gespeicherte Layoutdaten.

Literfelder in Liste und Artikeldialog verwenden Textfelder mit
`inputmode="decimal"` statt browserabhängig lokalisierter Number-Felder.
Gemeinsame Modellhelfer formatieren Milliliter als deutsche Literwerte und
lesen Komma oder Punkt mit höchstens drei Nachkommastellen ein. Anzeige,
Dialogübernahme und Inlineänderungen verwenden dieselben Helfer; gespeicherte
Milliliter und der API-Vertrag bleiben unverändert. Ungültige Eingaben erhalten
eine verständliche Feldmeldung. Vier-Viewport-Tests prüfen beide Eingabewege,
die Normalisierung, Speichern/Öffnen und unveränderte Veröffentlichungen.

Die Bildsuche verwendet als Korrelationsschlüssel eine nichtleere Artikelnummer
oder den Strichcode; die tatsächliche EDEKA-Nummer bleibt separat. Damit kann
die bestehende SharePoint-Batch-API EAN-only-Treffer wieder zuordnen. Fehlende
Bilder bestehender Entwürfe werden beim Öffnen nachgeladen und ausschließlich
über die private Angebotsbild-API übernommen. Keine Änderung der alten API.

Die gemeinsame Vorlagenauswahl in `angebote-design.js` erhält delegierte
Doppelklick-/Vergrößern-Aktionen für beide Editoren. Ein modaler Dialog nutzt
die vorhandenen Viewer-CSS-Klassen und rendert eine isolierte Kopie der
Vorlagen-Beispieldaten mit doppelter Auflösung. Zoom verändert nur die
Darstellung; ResizeObserver, Dialogschließen und Fokus werden aufgeräumt.
Es gibt keine neuen API- oder Speicherformate.

| Thema | Entscheidung |
|---|---|
| Gemeinsamer Einstieg | Eine echte Editorseite aus Kiosk und CMS, keine kopierten Editoren und kein CMS-iframe |
| Altbestand | Unverändert im bisherigen Editor lassen, aus gemeinsamer Übersicht verlinken; keine riskante automatische Migration |
| Neue Daten | Privater Azure-Blob-Container über vorhandenes `STORAGE_CONN`, Namespace als verbindliches App-Setting |
| Warum nicht CMS-Key/Value | Dataverse `dl_seiteninhalt` existiert, wird aber über `cms-config` öffentlich gelesen. Private Blobs vermeiden Entwurfslecks und Schemaänderungen |
| Atomare Freigabe | Unveränderlichen Revisionsblob anlegen, danach Aktionskopf mit ETag-Bedingung umschalten |
| Bilder | Authentifizierter Upload, Pillow-Prüfung/Optimierung, unveränderliche Bild-ID. Öffentlich nur Bilder einer aktuell freigegebenen Fassung |
| Preise | Ganze Cent, Inhalt als Milliliter und ganze Anzahl, Grundpreis aus denselben Werten ableiten |
| Freie Gestaltung | Gemeinsames Canvas-Modell für Vorschau, Druck, Originalansicht und Export; semantisch gebundene Preis-/Pfandfelder |
| Waage | Vorhandenen `KWerbebilder`-Dialog erweitern, aktionsbezogener Dateipräfix, Gültigkeit im Server-Sollzustand |
| Preview | PR gegen main, keine Zusammenführung; eigener Namespace und abgeschalteter echter Waagenversand |

Die frühere Entscheidung gegen eine Renderer-Extraktion wird durch F14 ersetzt:
Die Original-Zeichenfunktionen werden gemeinsam genutzt statt nachgebildet.
Der bisherige Editor bleibt für Altaktionen erhalten.

## Datenvertrag

Container `angebote`, private Zugriffsart. Namespace zwingend aus
`ANGEBOTE_NAMESPACE` (`preview-<PR>`); kein clientseitig wählbarer Namespace.

- `<namespace>/actions/<id>.json`: `{id, version, draft, published_revision,
  published_summary, updated_at}`.
- `<namespace>/revisions/<action>/<revision>.json`: unveränderlicher Snapshot.
- `<namespace>/images/<id>`: optimiertes eigenes Bild.
- `<namespace>/design/defaults.json`: getrennte Wochen-/Getränkestandards
  mit Versions-/ETag-Schutz, ohne Auswirkung auf existierende Aktionskopien.

Aktionsdaten: Art `weekly|drinks`, Titel, ISO-Datumsgrenzen, Artikel, Layout.
Artikel besitzen stabile IDs, Namen, Beschreibung/Artikelnummer, Preise in Cent,
Gebinde/Inhalt/Pfand und Bild-ID. Layout enthält optionale Vorlagen sowie freie
Seiten mit positionierten, typisierten Elementen. Öffentliche Projektion ist
eine explizite Positivliste; unbekannte Katalog-/Einkaufsfelder werden verworfen.
Speicherung erhält unvollständige Entwürfe; Freigabe/Export prüft Vollständigkeit.

## Endpunkte

- `angebote-verwaltung/{id?}`: strikt authentifizierte Liste/Create/Save/Publish/
  Duplicate, numerische Version plus Storage-ETag für Konflikte.
  `?view=design` liest/speichert die Designstandards im selben geschützten Vertrag.
- `angebote-flyer`: ausschließlich öffentliche aktuelle Snapshots, keine Verwaltungskonfiguration.
- `angebote-bilder/{id?}`: authentifizierter Upload und privates Lesen; öffentliches
  Lesen nur bei Bezug zu einem aktuell veröffentlichten Snapshot.
- Bestehendes `angebote` bleibt der Legacy-Vertrag, ohne neue Schreibwege.

Fehler mit passenden Statuscodes und freundlichem deutschem Text, technische
Ursachen ausschließlich im Serverlog. Keine leeren Ersatzdaten bei Speicherfehlern.
Verwaltungsantworten und freigabeabhängige Antworten `no-store`.

## Darstellung

`angebote-modell.js` teilt Formatierung, Vorlagen und Canvas-Rendering.
`angebote-editor.js` verwaltet Entwurf/Version, Artikel, Elemente und Ausgabe.
`angebote-design.js` ergänzt den bestehenden CMS-Designeditor um
Getränkeflyer-Einstellungen mit A4-/Karten-/Waagenvorschau. Gemeinsame
Standard-/Typografie-Einstellungen stammen aus demselben Modell wie der
Aktionseditor; alte Plakat-/Einzelflyer-Einstellungen bleiben unverändert.
Geschützte Designabrufe warten auf eine noch laufende serverseitige
CMS-Anmeldung; Fehler bleiben sichtbar und lassen einen neuen Versuch zu.
`angebote-kunden.js` lädt Alt-/Neuangebote einmal und rendert Desktop/mobile
Karten sowie einen skalierbaren Original-Flyer. Vorhandene Wochenumschaltung
für Altbestand bleibt erhalten; neue Angebote sind strikt aktuell gültig.
Dateinamen der Waagenausgabe enthalten Scope-/Aktions-/Revisionskennung und
Start/Ende. Die Brücke erhält nur gültige Dateien; keine Dataverse-Abfrage
pro Poll erforderlich. Unzugeordnete Dateien verhalten sich unverändert.

## F17: Kompakte Artikelerfassung

`angebote-editor.js` markiert den Artikelschritt am bestehenden Layoutcontainer,
damit die Arbeitsfläche volle Breite erhält und die Vorschau darunter steht.
Der doppelte Zeilenkopf wird nur für Screenreader beibehalten; Kernfelder und
Strichcode erscheinen direkt in einem responsiven Raster. Bestehende
Ereignisdelegation, Bilddialoge, Zusatzfelder und Datenverträge bleiben erhalten.
`angebote.css` definiert kompakte Zeilen und semantische Aktionsfarben.

Die Artikelstammauswahl speichert den Katalogindex einmal beim Filtern und
ändert bei Auswahl nur den betroffenen Knopf und Zähler. Die gemeinsame
Übernahme sammelt Artikel zunächst und aktualisiert Layout und Oberfläche
anschließend einmal statt pro Artikel. Bestehende Bild-/Fehlerpfade bleiben.
Playwright ergänzt TC-F17 mit messbarer Zeilenhöhe, vier Viewports, stabilen
Trefferknoten/Fokus und Auswahl über mehrere Suchen. Anwenderhilfe nachführen.

## Dateiänderungen

### F9: Eine gemeinsame CMS-Anmeldung

`cms-auth` erhält einen rein lesenden GET zur Prüfung des vorhandenen Tokens.
Er verwendet denselben serverseitigen Vergleich wie geschützte Angebotszugriffe,
liefert kein Token aus und wird nicht gecacht. `admin-auth.js` verwendet den
ursprünglichen Fetch für Anmelde-/Sitzungsanfragen, damit ein abgelehntes
Passwort nicht den allgemeinen 401-Passwortdialog rekursiv öffnet.

Das CMS wartet am vorhandenen Anmeldebildschirm auf die erfolgreiche
Serveranmeldung. Ein gültiges gespeichertes Token wird vor dem Einstieg geprüft
und wiederverwendet; ein lokaler Hash-Merker allein öffnet das CMS nicht.
Fehler erscheinen am selben Anmeldebildschirm mit erneut bedienbarem Knopf.
Die bestehende nachgelagerte Anmeldung in eigenständigen Verwaltungsseiten
bleibt als Rückweg für tatsächlich abgelaufene/fehlende Sitzungen erhalten.
F9-Tests decken Erstlogin, Wiederaufnahme ohne lokalen Merker, ungültiges Token,
falsches Passwort und Serverfehler ab. Server-Tests prüfen die GET-Antworten.

### F13: Originalvorlagen und Logo

`angebote-modell.js` verwaltet eine gemeinsame Vorlagenliste mit IDs, Namen und
den Originalfarbwerten aus `cms.js`. Die bisherigen IDs `land`/`classic` bleiben
gültig. Klassische Vorlagen und Magazinvorlagen erzeugen frei bearbeitbare
Elemente; Mag XL vergrößert die Bildzone. Die API-Positivliste akzeptiert dieselben
IDs. Kein Import des großen Legacy-CMS-Renderers und kein Rasterbild als Ersatz
für bearbeitbare Vorlagenelemente.
Seiten und Ziellayouts erhalten optional ihre eigene Hintergrundfarbe; bei
alten Dokumenten bleibt der globale Hintergrund der kompatible Rückweg.
Vor einem expliziten Stilwechsel werden fehlende Hintergrundwerte mit dem
aktuellen Wert fixiert, damit andere Ziele optisch unverändert bleiben.
Ein gebundenes Rabattfeld verwendet dieselbe Rundungsformel wie das Original.

Ein eigener Elementtyp `logo` rendert die bereits vorhandene hochauflösende
Datei `images/dorfladen-logo.png` proportional. Neue Sammel-/Einzelflyervorlagen
reservieren Platz im Kopf. Die gemeinsame Renderfunktion erwartet ein vollständig
geladenes Logo vor jeder Ausgabe; der Bildcache erlaubt nach Fehlern einen neuen
Versuch. Vorhandene freie Seiten ohne Logo bleiben unverändert.

`angebote-design.js` verwendet dieselbe Liste für Vorschaukacheln und Startwerte.
Der Aktionseditor zeigt die Auswahl offen, Detailgrößen bleiben einklappbar.
Bestätigtes Neuanwenden betrifft nur das aktuelle Ziel, nie andere Ziellayouts.
API- und Playwright-Tests prüfen alle Stile, beide Angebotsarten, beide Dichten,
Logo-Pixel/Proportionen, gespeicherte Elemente und reale PDF-/JPEG-Ausgaben.

### F10: Layoutauswahl und Bedienbarkeit

`angebote-design.js` liefert gemeinsame native Radio-Kacheln, getrennte
Aufteilungswahl, gruppierte Basis-/Detailfelder und Vorschau-Umschalter.
Miniaturen verwenden Beispieldaten und denselben Canvas-Renderer wie die
Ausgabe. Radio-Gruppen erhalten eindeutige Namen, asynchrone Vorschauen
verwerfen veraltete Render-Ergebnisse. Beide bestehenden Editoren verwenden
dieselben Hilfen. A4 bleibt im Aktionseditor der interaktive Canvas;
Handy-/Waagenansichten stehen in einem getrennten, nicht bearbeitbaren Host.
Vorschauzustand wird nicht im Entwurf gespeichert. CSS unterscheidet aktiv,
Hover und Tastaturfokus; Playwright prüft F10 auf allen vier Projekten.
Anwenderhilfe und bestehende Selektoren werden der neuen Bedienung angepasst.

| Bereich | Dateien |
|---|---|
| API-Kern | `api/shared/angebote.py`, `api/shared/angebote_store.py`, neue Routen |
| Abhängigkeit | `api/requirements.txt`: offizielles `azure-storage-blob` für private Dokumente/Bilder und ETag-Schreibschutz |
| Editor | `static-site/angebote.html`, `js/angebote-modell.js`, `js/angebote-editor.js`, `js/angebote-design.js`, `css/angebote.css` |
| Integration | `kiosk.html`, `cms.html`, kleiner Legacy-Sprung in `cms.js` |
| Kunden | `js/angebote-kunden.js`, `index.html`, `js/app.js`, `js/mobile.js` |
| Waage | `api/shared/waage.py`, `api/waage-werbebilder/`, `js/kiosk-werbebilder.js` |
| Offline-Assets | `static-site/sw.js`, falls vorhandene Cache-Regeln neue Dateien benötigen |
| Qualität | `tests/test_angebote.py`, `tests/angebote-flyer.spec.js`, Waagenregression |
| Betrieb | PR-Workflow-Settings und Feature-Anwenderhilfe unter `docs/` |

## Tests

Python: erlaubte Felder, Cent/Inhalt/Pfand, Entwurf/Freigabe, ETag-Konflikt,
Publikationsfehler, öffentliche/private Bilder, Namespace-Isolation,
Zeitzonen-/Ablaufgrenzen und Brücken-Reconnect.
Playwright: echter Editor mit gemockter API, beide Kategorien, Artikel-/
Layoutpersistenz, eigene Bilder, Druck, Exportauflösung, mobile Originalansicht,
Fehlermeldungen, Kiosk-/CMS-Einstieg und Legacy-Verträglichkeit.
Alle vier Viewports, keine echten Sendungen in Tests.

## Rollout

Gezielt testen, dokumentieren, ausschließlich Feature-Branch committen/pushen.
PR-Vorschau durch vorhandenen Azure-Workflow; Namespace `preview-<PR>` und
`ANGEBOTE_WAAGE_SEND_ENABLED=false` explizit setzen. Benötigte vorhandene
Storage-/CMS-Konfiguration auf Preview prüfen, keine Secrets ausgeben.
Deployment und öffentliche/geschützte Routen an der Preview-URL verifizieren.
Kein Merge, kein Produktivdeploy. Live-Waage bleibt eine gesonderte Abnahme.

## F11: Mockup-getreue Artikelerfassung und gestaltbare Kacheln

Die fachliche Korrektur nutzt nur die vorhandenen Stamm-Schnittstellen:

- Artikel über `/api/preisliste?all=1` laden und Bezeichnung, Artikelnummer,
  Strichcode/EAN, VK, Menge und Stattpreis/UVP explizit mappen. Keine Aufrufe
  des Getränkekatalog-Endpunkts. VK bleibt Referenzpreis; eine separate Wahl
  steuert, ob er in den Angebotspreis übernommen wird.
- Stamm-/EAN-Bilder über den lesenden `/api/werbebilder?sharepoint=1`-Lookup
  suchen. Gefundene Daten-URIs werden als Blob in den bestehenden privaten
  `/api/angebote-bilder`-Namespace kopiert. Manuelle und geänderte Bilder
  durchlaufen denselben privaten Upload; eigene Produktbilder mit Strichcode
  werden zusätzlich über den bestehenden Werbebilder-Schreibvertrag gespeichert.
- Kompakten Kopf, Schrittleiste, zweigeteiltes Arbeits-/Vorschaupanel,
  kurze Artikelliste und Artikeldialog nach dem V2-Mockup umsetzen. Vorhandene
  Editoraktionen und zugängliche 44-px-Bedienflächen bleiben erhalten;
  Metadaten, Zusatzfelder und erweiterte Bildaktionen klappen auf.
- Pro Artikel eigenständige Gestaltungen in `layout.targets.card`,
  `.single` und `.scale` speichern. Sie nutzen dieselben typisierten
  Gestaltungselemente, stabile Artikel-IDs und private Bild-IDs wie A4-Seiten,
  aber eigene 420×480-, 800×1130- bzw. 800×462-Koordinaten. Der API-
  Normalisierer prüft alle Zielgruppen und Bildreferenzen. Veröffentlichungen
  ohne Ziellayouts bleiben kompatibel und verwenden die bisherigen automatischen
  Kunden-/Einzel-/Waagenausgaben; neue Ausgaben verwenden die gespeicherten Ziele.

Änderungsorte: `static-site/js/angebote-editor.js`,
`static-site/js/angebote-modell.js`, `static-site/js/angebote-kunden.js`,
`static-site/css/angebote.css`, `api/shared/angebote.py`,
`tests/angebote-flyer.spec.js`, `tests/test_angebote.py` und
`docs/getraenke-angebotsflyer.md`. Der alte CMS-Editor bleibt unverändert.

Abnahme mit gemocktem Stamm-/Bilddienst und den bestehenden vier Playwright-
Viewports. Zusätzlich Negativassertions für den Kratzer-Endpunkt und alle
mutierenden Artikelstamm-Endpunkte. Werbebilder-Schreibzugriffe sind nur bei
eigenen Produktbildern mit Strichcode erlaubt; private Bild-Uploads bleiben im
Preview-Namespace. Kein Merge oder Produktivdeployment.

### F33: Einheitliche Musterkachel im Designstandard-Designer

- `static-site/js/angebote-design.js`: Die vorhandenen Anpassungsschlüssel
  bleiben API-kompatibel. Vor jeder Vorschau und Speicherung werden je
  Ausgabeziel die Anpassungen von Kachel 0 auf sämtliche Rasterplätze kopiert;
  abweichende Anpassungen anderer Plätze werden entfernt. Seitenweite
  Anpassungen bleiben erhalten. Nur die erste Artikel-ID wird dem gemeinsamen
  Vorschauwerkzeug als bearbeitbar übergeben.
- Die Synchronisation bleibt auf Designstandards beschränkt. Modell,
  Renderer, API und individuelle Aktionseditoren ändern sich nicht.
- `tests/angebote-flyer.spec.js`: Auswahlbeschränkung, direkte Änderungen,
  Bestandsnormalisierung, Dichtewechsel, Speicherung und tatsächliche
  Elementgeometrie neuer mehrseitiger Aktionen prüfen.
- `docs/getraenke-angebotsflyer.md`: Musterkachel und Geltungsbereich erklären.
  Gezielte F33-/F16-Regression auf den vier vorhandenen Viewports.

### F34: Preisbild mit durchgestrichenem Stattpreis

- Additive Vorlage `price-image` in Modell und API-Freigabe; keine neue
  Bilddatei und keine Änderung bestehender Vorlagen. Bestehende Preisfarbe
  und Preis-Hintergrund für Rot und Gelb wiederverwenden; zusätzliche
  Themenfarben `price_outline_color`, `old_price_color`, `price_strike_color`
  für Kontur, Stattpreis und Strich aufnehmen und validieren. Sie nutzt die
  vorhandene Preisschild-Aufteilung mit angepasstem
  Platz für das kombinierte Preisbild.
- Gemeinsame Canvas-Zeichenfunktion im Angebotsmodell: dynamische Euro-/Cent-
  Typografie, weiße Kontur, gelber Vergleichspreisstreifen mit rotem Strich.
  Sie passt das gesamte Motiv proportional in das Preisfeld. Separate
  Preishintergründe und Stattpreisfelder der neuen Vorlage bleiben ausgeblendet.
- Dieselbe Zeichenfunktion für Papier, Kacheln, Einzelflyer und Waage nutzen.
  Vorhandene Auswahl, Standardspeicherung und Zielstile wiederverwenden.
- Bestehende Playwright-Datei um Auswahl-/Speicherprüfung und tatsächliche
  Canvas-Text-/Pixelprüfungen einschließlich Preisrandfällen ergänzen;
  Python-Vertragstest für Standard, Veröffentlichung und Zielstil ergänzen.
  Dokumentierte Vorlagenzahl und Hilfe aktualisieren.

### F35: Zusätzliche Gestaltungsoptionen und eigene Vorlagen

- Optionale, sparsame `layout.decoration` für bisher fehlende Einstellungen
  einführen, ebenfalls in Zielstilen. Fehlende Eigenschaften behalten exakt
  den bisherigen Zeichenpfad. API validiert die erlaubten Eigenschaften.
- Formen und Verläufe aus dem bestehenden Wochenrenderer wiederverwenden.
  Blatt-, Taschen- und Papierdekoration als gemeinsame Zeichenfunktion für
  alle Getränkeausgaben, einschließlich eigener Farben und Rahmen.
  Gemeinsame numerische Bild-/Preisposition vor bestehenden
  Feinverschiebungen anwenden, damit F33 erhalten bleibt.
- Zusätzliche Felder kompakt unter „Weitere Gestaltung“ in denselben
  Controls für Standards und Aktionen ergänzen. Gemeinsame
  Preisschild-Farbvorlagen statt neuer Kopien der vorhandenen Vorgaben nutzen.
- Optionale Liste benannter `presets` im versionierten Design-Dokument;
  Layouts ohne Artikel-/Seiten-/Zielinhalte speichern. Expliziter Hinweis auf
  persistierende Standardspeicherung, zugängliche Eingabe und Löschbestätigung.
- Gezielte Playwright- und API-Vertragstests für Darstellung, Wiederladen,
  Vorlagenverwaltung und nicht gesetzte Optionen; Hilfe aktualisieren.

### F36: Zentrale kompakte Homepage

- Optionale `homepage`-Eigenschaft im bestehenden versionierten
  `design/defaults.json`; bekannte Farben, Booleans und numerische Grenzen
  validieren. Fehlende Eigenschaft älterer Clients erhält den gespeicherten Wert.
- Geschützte Design-API für CMS, öffentliche Projektion über
  `angebote-flyer?view=homepage` ohne Entwürfe oder private Vorlagen.
- Gemeinsame HTML-Karten und CSS-Variablen für CMS-Vorschau und Homepage im
  Kundenmodul. Bestehende Modell-Bildauflösung nutzen, keine neuen öffentlichen
  Bildspeicher. Homepage-Kontext explizit von Kiosk/Originalausgaben trennen.
- Vorhandene HP-Controls laden/speichern mit Version und verständlichen Fehlern.
  Keine Speicherung in produktionsgeteiltem Dataverse-CMS-Config.
- Containerabhängiges 3/2/1-Raster, Homepage-Typografie, kompakte Desktop-
  und mindestens 44 px hohe mobile Buttons; Getränkepflichtangaben erhalten.
- Funktionales CMS-Markup in Quelle pflegen, neue Darstellung über vorhandenen
  Generator/CSS ableiten; Abgleich und wiederholbarer Generatorlauf.

### F37: Gezielte Tests

- Explizite Dateimarkierung und `@ohne-layout` für reine Verträge statt
  Inhaltsheuristik; unbekannte UI-Tests bleiben auf allen Viewports.
- Änderungszuordnung mit sichtbaren Fehlern und konservativer Eskalation.
  Asynchroner Playwright-Prozess, ansprechbarer lokaler Node-Server mit
  Readiness und sicherem Cleanup. Windows-kompatible Selektoren.
- Kleine zusammenhängende Läufe; abschließend betroffene UI auf vier Viewports,
  API/Renderer ohne Viewportbezug einmal, keine pauschale Gesamtsuite.
- Erst nach Abnahme committen und bestehenden PR #15 aktualisieren; isolierte
  Feature-Preview und ausgelieferte Dateien read-only verifizieren.
# Folgeauftrag F65-F69: Designkontext und eindeutige Ausgabe

Quelle bleibt der gemeinsame Aktionsentwurf. Die bestehende Artikelauswahl
erhaelt zentrale Wechsel-/Zaehlerlogik, statt einen zweiten Zustand
einzufuehren. Ein gemeinsamer Exportauftrag friert Entwurf, Ausgabeziel
und Artikel-IDs/Seitenumfang beim Klick ein; bestehende Renderer bleiben.
Ausgabe suspendiert echte Direktbearbeitung, nicht nur deren sichtbare Griffe.
Die CMS-Aussenhuelle darf keinen zweiten leeren Split neben dem inneren
Workspace erzeugen. Druck verwendet proportionale, unteilbare A4-Seitenboxen.

Dateikarte:

- `static-site/js/angebote-design.js`, `static-site/cms.js`: gemeinsame
  Herkunftsanzeige, Bereichsstandard-Adapter und globale Vorlagenpfade.
- `static-site/js/angebote-modell.js`, `api/shared/angebote.py`: optionale
  versionierte Herkunft pro Bereich/Ziel, bestehendes `design_origin`
  unveraendert. Guards, Snapshot und historischer Name statt Listenindex.
- `static-site/js/angebote-editor.js`: Artikelpfeile, reiner Ausgabemodus,
  gemeinsame Exportaufloesung, Mehrfachauswahl und Druckcleanup.
- `static-site/js/cms-angebote.js`: Produktsuche-Fokus/Scrolllebenszyklus
  und Herkunft bei Aktionserstellung.
- `static-site/css/angebote.css`: Auswahltext-Innenhoehe, Workspacebreite,
  kompakte Ausgabe-/Artikelsteuerung, gezielte Druckregeln.
- Existierende Playwright-/Pythondateien und Bedienhilfe: TC-F65 bis F69
  einschliesslich echter PDF-Seiten und aller vier Pflichtansichten.

Standardquellen: Sonderaktionen kopieren CMS `design_config`; Getraenke
`design.drinks`; Wochenplan Web/Druck nutzen `hp_design_config`, Homepage
ihre eigene Gestaltung. Bestehende Aktionen behalten ihren Snapshot.
Globale Standardrueckkehr ist ein bestaetigter Entwurfsschritt des aktiven
Bereichs, keine alte sofort persistierende Gesamtresetfunktion.
Keine echten Schreibtests, kein Produktionsdeploy, kein main-Merge.

---

# Ergaenzung: Live-Eingaben (TC-F66-03)

Kontinuierliche Farb-, Range- und Zahlfelder rendern bereits auf `input`.
Die bestehende Aenderungslogik bleibt gemeinsam; pro Eingabeserie entsteht
nur ein Undo-Schritt. Kein Neuaufbau des aktiven Feldes/Farbwaehlers.
Globale Designer und einzelne Aktionen verwenden dieselbe Zusage.

## Ergaenzung: Relevante Produktsuche (TC-F66-04)

`cms-angebote.js` sortiert passende Artikel stabil: exakter Artikel-/Strichcode,
exakter Name, Codepraefix, Namenspraefix, Wortanfang, sonstiger Teiltreffer.
Die bestehende sichtbare Trefferbegrenzung auf zwoelf bleibt, wird aber erst
nach der Relevanzsortierung angewandt.

## F73: Gestaltung am Telefon ohne Reiterleiste

Nur Telefon (`an-cms-phone`, Gestaltung): `cmsTabs()` setzt dort `data-an-tab="phone"`.
Die ausdrueckliche Nachfreigabe ersetzt das verkleinernde Layout: Vorschau
plus Hauptleiste bilden zwei Gridzeilen; `.an-cms-side` liegt absolut und
durchscheinend darueber. `#an-cms-article` und der doppelte Aktionsfooter
sind im geteilten Telefonlayout unsichtbar. Der Gestaltungskontext wird mit
seinen bestehenden Nodes in das Blatt verschoben und bei anderen Ansichten
an seinen urspruenglichen Platz zurueckgesetzt.
Aufklappzustaende fuer Stil und Marker liegen als Klassen `an-g-*` am
Workspace. `data-sheet-rest=peek|expanded` steuert ausschliesslich das Blatt;
`phoneSheetOpen` bleibt als „Rast ungleich Peek" erhalten (Zurueck-Ebene
`sheet`, keine schwebende Werkzeugleiste). Der gemeinsame Kopf
`.an-ui-sheet-head` verwendet eine dynamische Inhaltsgroesse bis maximal
50dvh; Titel, Umschalter und Bereichs-Chips bleiben erreichbar. Schrift,
Preisschild und Bild delegieren an `root._objectProperties.open`, ohne
neue Datenadapter oder verlorene Transaktionen. Kein neues Ziel-Menue.
Die Zoomleiste liegt platzneutral ueber der Vorschau; Bestandszoom und
Einpassen bleiben erhalten. Die Reiterleiste (`motivTabs`) entfaellt.
Auswahltests klicken echte Motivflaechen und pruefen Auswahlname, nicht
bloss ein verstecktes Select. Layouttests vergleichen Canvas und Vorschau
vor/nach Blattwechsel; Android-Zurueck behandelt zuerst den innersten Dialog.
Dateien: `static-site/js/angebote-editor.js`, `static-site/css/angebote.css`,
`tests/cms-angebote-ablauf.spec.js`.

## F74: Mobile Aktionsnavigation nach freigegebenem Mockup

1. `cms-angebote-form.js`: gemeinsame kleine Lucide-SVG-Hilfe für Karten,
   Kopf und Mehr-Knopf; Kartenhandlerattribute unverändert, sichtbare Texte
   in eigene Spans und vollständige zugängliche Namen auf die Knöpfe.
2. `cms-angebote.js`: ausschließlich den Erfassungskopf dekorieren.
   Bestehende Bereichsbuttons, Select und Handler bleiben dieselben Nodes.
   Metadaten und Schließen in eine rechte Werkzeuggruppe verschieben;
   Kalender/X ersetzen Textdarstellung. Gestaltungskopf nicht neu entwerfen.
3. `angebote.css`: Kartenbreite per Container Query für Texte/Symbole;
   sechs Aktionen ohne Umbruch und ohne kleinere Touchziele. Erfassung
   wie Mockup: aktive Beschriftung, rechte Werkzeuggruppe, 56-px-Telefonkopf.
   `.an-phone-design .an-action-context` blendet ausschließlich die redundante
   mobile Zielwahl aus; bestehender Zielzustand und Ausgabehandler bleiben.
   Der Vorlagenkontext verwendet mobil eine flexible Auswahlspalte plus
   96-px-Standardknopf. Die Herkunft erhält bei sichtbarem Select eine
   eigene Zeile; zugänglicher Langname und Ladehandler bleiben erhalten.
   `angebote.html` lädt auch im Standalone-Einstieg das gemeinsame
   `dl-design.css`, damit dieselben Tokens wie im Mockup verfügbar sind.
   Kleinere vertikale Feldabstände kompensieren den 56-px-Kopf, ohne
   die mobilen 44-px-Eingabeflächen zu verkleinern.
4. `cms-angebote-ablauf.spec.js`: TC-F74-01..04 ergänzen und Kopfmaß in
   TC-F63-01 aktualisieren. Vier Pflichtansichten einschließlich Touch,
   bestehende Roundtrips und Android-Zurück testen, schreibfreier Live-Nachweis.

Vorher/Nachher: alle fünf primären Kartenhandler unverändert; Mehr/Duplizieren
bleibt Details-Menü; drei Bereichswechsel bleiben Select-Change-Delegation;
Aktionsdaten bleiben `metaToggle.onclick`, Schließen bleibt `cancel()`.
Nur die doppelte mobile Zielauswahl entfällt auf ausdrücklichen Nutzerwunsch.

## F76: Verständlicher Angebotsablauf und Produktivkonfiguration

1. Workflow: einen Main-Push-Job nach erfolgreichem Deploy ergänzen. Er liest
   die vorhandenen Produktions-App-Einstellungen, prüft notwendige Werte,
   maskiert sie und setzt ausschließlich `ANGEBOTE_NAMESPACE=production`. Der
   bestehende PR-Job und sein `preview-<PR>`-Namespace bleiben unverändert.
2. CMS-Ablauf: Bei einer nicht gespeicherten neuen Aktion Gestaltung und
   Ausgabe in der Navigation deaktivieren. Nach erfolgreichem `persist()`
   innerhalb der bestehenden Erfassungssitzung zur Gestaltung wechseln, damit
   „Artikel / Bilder“ als Rückweg erhalten bleibt; Fehler behalten den
   vollständigen Entwurf und die Sperre. Vom Editor gibt es einen getrennten
   direkten Rückweg zur Angebotsübersicht. Bei direktem Verlassen werden
   Entwurfänderungen bestätigt. Beim Rückweg aus dem eingebetteten CMS oder Kiosk wird
   der Capture-Dialog nötigenfalls erneut modal geöffnet, damit die
   Bearbeitung nicht auf der bloßen Angebotsübersicht endet.
3. Übersicht: Produkte und Preise nur im aufgeklappten Detailbereich zeigen.
   Die separate Produkt-/Preisvorschau aus Kartenmarkup und Mockup entfernen,
   zugehörige CSS-Regeln und Umschaltlogik entfernen. Artikeldetails im Mockup
   und in der Anwendung auf breiten Karten maximal 360 px breit zweispaltig
   und auf schmalen Karten einspaltig anordnen. Der bestehende Detailbereich
   bleibt standardmäßig geschlossen und übernimmt die Anzeige.
   Die Aktionsknöpfe bei unveränderten Labels/Funktionen
   nach `mockups/angebote-uebersicht-redesign-mockup.html` kompakt gruppieren;
   „Bearbeiten“ und „Vorschau/Ausgabe“ als Hauptaktionen, Teilen/Waage und
   Löschen/Mehr als Nebenaktionen, 44-px-Touchziele erhalten. Den alten Einstieg
   zum Feature-Bestand aus der Übersicht entfernen, Artikeldetails zunächst
   geschlossen und aufklappbar darstellen, aber Daten und Backendkompatibilität
   unangetastet lassen.
4. Verifikation: fokussierte Playwright-Fälle für Save-first, Rücknavigation
   aus einer gespeicherten Aktion auf Angebotsseite, im CMS und Kiosk,
   erst nach Aufklappen sichtbare Produkte/Preise, kompaktes Raster und alle
   vier Viewports; Python-/API- und Workflow-YAML-Prüfung. Die Veröffentlichung ist ausdrücklich
   freigegeben; Produktion wird nach dem Deployment schreibfrei geprüft.

Betroffene Dateien: `.github/workflows/azure-static-web-apps-kind-pebble-072605b03.yml`,
`static-site/js/cms-angebote.js`, `static-site/js/cms-angebote-form.js`,
`static-site/js/angebote-editor.js`, `static-site/css/angebote.css`,
`mockups/angebote-uebersicht-redesign-mockup.html`,
`tests/cms-angebote-ablauf.spec.js` sowie die zugehörigen F76-SDD-Dokumente.

Die Korrektur der Artikelanzeige verändert Kartenmarkup, Umschaltlogik, CSS,
Mockup, fokussierte Tests und Dokumentation. Die Abnahme läuft seriell mit
einem Worker.

## F75: Einheitliche Live-Vorschau und Touch-Scrollen

1. `angebote-design.js`: Die bestehenden Objektfenster nur im Telefoneditor
   nichtmodal innerhalb des äußeren Editordialogs öffnen. Über der Vorschau
   positionieren; Hintergrundbearbeitung während der bestehenden Transaktion
   einschließlich globaler Undo-/Redo-Kürzel sperren, Scrollen und Zoom
   freilassen. Escape wie Abbrechen behandeln.
   Öffnen/Schließen meldet die geänderte Überlagerung an die Vorschau.
2. `angebote-editor.js`: Scrollreserve und sichtbare Auswahl an allen
   überlagernden Blättern ausrichten. Ganze Artikelkachel statt nur Griff
   berücksichtigen; bei Auswahl/Öffnen nachführen, nicht bei Nutzer-Scrollen
   oder bloßem Canvas-Neuzeichnen. Preisschild-Presetfelder im offenen
   Objektfenster synchronisieren, statt ihre Herkunftscontainer zu ersetzen.
   Nach asynchronem Laden der Vorschauauswahl den bestehenden Renderauftrag
   erneut prüfen; nach Schließen oder neuerer Vorschau keinen alten Editor
   mehr auswerten.
3. `angebote-vorschau-editor.js`: Artikelzuordnung der Auswahlflächen
   verfügbar machen; Elementauswahl im Select an die bestehende
   Artikelsynchronisierung melden. Native Touchgesten weiter durchlassen.
4. `angebote.css`: Telefon-Objektfenster als bestehendes transparentes
   Halbhöhen-Overlay anordnen; unverkleinertes Motiv, interne Feldscrollfläche
   und feste Abschlussaktionen erhalten. Keine neue visuelle Sprache.
5. `cms-angebote-ablauf.spec.js`: echte CDP-Touchgesten und Pixelvergleiche
   ergänzen, nicht nur synthetische PointerEvents oder CSS-Eigenschaften.
   Beide Aktionsarten, letzte Kachel, offene Gruppen, Transaktionsabbruch,
   Undo/Redo und vier Ansichten abnehmen.

Funktionsmapping: Alle bestehenden Objektfelder und Handler bleiben
dieselben Nodes. Übernehmen/Abbrechen bleiben Transaktionen; Android-Zurück
nutzt weiter die bestehende verschachtelte Dialogerkennung. Nur die modale
Telefonsperre wird durch gezielte Hintergrundsperren ersetzt.

## F77: Kalenderwoche im vorbelegten Angebotstitel

1. In `static-site/js/cms-angebote.js` ausschließlich den Titel neuer
   Aktionen ohne initialen Kopierentwurf ergänzen. Nach der bestehenden
   Zeitraumvorbelegung aus „Gültig von“ ISO-Woche und Wochenjahr mit
   UTC-Donnerstagsberechnung bestimmen, wie in `kiosk-getraenke.js`.
   Die dortige Funktion ist an dessen Modul gebunden; keine neue globale
   Abhängigkeit zwischen den Kiosk-Modulen einführen.
2. Titelbearbeitung, Datumseingaben, Laden, Duplizieren und API-Speicherung
   unverändert lassen; kein automatisches Umschreiben oder Datenmigration.
3. In `tests/cms-angebote-ablauf.spec.js` beide Aktionsarten auf allen drei
   Oberflächen, Jahresgrenzen, Speicherung und eigene Titel abnehmen.
   Bestehenden Kopierfall TC-F57-01 als Regression mitprüfen.
4. Anwenderdokumentation um Beispiele und das maßgebliche Datum ergänzen.
   Alle vier Pflichtansichten mit einem Worker prüfen. Kein Deployment
   ohne gesonderten Auftrag.

## F78: Textfeldbreite unabhängig von der Schriftgröße

F81: Remote-Wiederherstellung des freigegebenen Designers.
Mehrfachauswahl beim Ziehstart erhalten und Positionsdelta auf alle
markierten Elemente anwenden. Maus-Langdruck deaktivieren; Touch/Stift
und Rechtsklick unveraendert halten. Vorlagenanpassungen nur einmal
anwenden, damit Vorschau und Ausrichtungsgeometrie uebereinstimmen.
F84: Seitentext in nativen Renderpfaden nur bei mehrseitigen Sammelflyern
zeichnen; Druckhinweise und editorseitige Navigation bleiben erhalten.
Die Wiederherstellung verwendet den gezielten inversen Frontend-/Testdiff
von `b6271eee`, nicht einen Branch-Reset. Gemeinsame Designer-, Vorschau-
und Aktionseditorbausteine sowie die dazugehoerigen Bildgroessenvertraege
werden zusammen uebernommen. Neuere Erfassung, Datum und Flyergeometrie
bleiben durch Drei-Wege-Integration erhalten. Fuer die vierreitrigen
Designvorgaben und gemeinsamen objektbasierten Angebotsworkspaces gilt wieder
die freigegebene 60/40-Aufteilung; die weiteren Plakat-Motivansichten
behalten ihre Haelftenregel. Die vorlaeufige
Symptomkorrektur wird durch den freigegebenen Designerstand ersetzt.
Die gemeinsame Mehrfachauswahl bleibt im Getraenkedesigner und im
Aktionseditor erhalten. Checkboxen und Ausrichten stehen in
den vorhandenen Werkzeugen ausserhalb des Motiv-/Zoomcontainers bereit.
Der gemeinsame Mount verwendet seine `an-direct-tools`; der freie
Aktionseditor haengt den bestehenden Auswahlbereich bei Inspector-Neuaufbau
wieder in die Werkzeuge ein, ohne dessen offenen Zustand zu verlieren.
Die alten Motiv-Knoepfe entfallen wieder; Elementliste, Kontextmenue und
Zoomleisten-Zugang verwenden die freigegebenen Eigenschaften-Callbacks.
Gedrehte Rahmen werden als achsenparallele
sichtbare Grenzen berechnet. Bestehende change/begin/end-Callbacks und
Vorlagenanpassungen erhalten Positionen und transaktionale Historie.
Keine neue API oder neues Speicherformat erforderlich.
Aktionseditor: gemeinsame Auswahlleiste und Geometrieberechnung auch an
die freie Gestaltung anschliessen; Original-CMS-Surface aktivieren.
Vorhandene Entwurfs-Historie und Elementpositionen fuer TC-F81-03 verwenden.

F82: Der gemeinsame Split beginnt bei gleicher Aufteilung und begrenzt
die Werkzeugbreite auf die Haelfte abzüglich Trennlinie. Mobile Split-Regeln
reservieren mindestens 50dvh fuer die Vorschau, ohne den Workspace zu
vergroessern. Der eigenstaendige Aktionseditor fasst Titel und Rueckweg in
einer Leiste zusammen und verlegt Kontext, Zielauswahl und Navigation in
die vorhandene scrollende Werkzeugflaeche. Historie und Speichern bleiben
ausserhalb des Scrollers. Keine Aenderung an Renderern, Daten oder Exporten.
Am Telefon verwendet der eigenstaendige Aktionseditor die bestehende
`phoneMotifBar` mit Dock, Eigenschaften-Blatt und Hauptleiste des
Plakat-/CMS-Editors; deren Aktionen bleiben an den vorhandenen Controls
angebunden. Ein Resize-Observer wechselt beim Bereichs-/Groessenwechsel
zwischen diesem Rahmen und dem bisherigen seitlichen Editor.

Dateien: `angebote-design.js` (Split-Grenzen), `angebote-editor.js`
(Arbeitsrahmen), `angebote.css` (mobile Aufteilung), bestehende
Playwright-Dateien (F82-Geometrie und direkt betroffene Split-Vertraege),
Anwenderhilfe. Abnahme auf allen vier Pflichtansichten, mit exakten
Halbflaechen-Grenzen statt allein sichtbaren Zoomknopfen.

Nachpruefung TC-F78-05: Getraenkedesigner und A4-Einzelflyer durch denselben
Vorschaueditor pruefen. Vorlagenanpassungen fuer Textbreite durch Modell und
API als optionalen Faktor `width` (0.2 bis 2) erhalten. Alle Elemente erhalten
eine unabhaengige Rahmenbreite, Bildinhalt bleibt unverzerrt. Echte Griffbewegungen,
Vorschaugeometrie, Historie und Speicherruecklauf in angebote-paletten.spec.js.
TC-F78-06: Eigenschaftenknopf im Motiv mit dem bestehenden transaktionalen
Objektdialog verbinden; keine zweite Implementierung der Schrifteinstellungen.

1. `wochenangebote-renderer.js`: optionales `nameWidth` (20–200 Prozent,
   Standard 100) vor dem Zeilenumbruch im gemeinsamen `drawNameGroup`
   anwenden. Trefferfläche und automatische Höhe aus derselben Geometrie
   ableiten. Im klassischen Einzelflyer die Artikelanpassung bereits vor
   dem Zeichnen des Namens auflösen; bisher erfolgt das erst danach.
2. `angebote-vorschau-editor.js`: Textgruppen am Größen-Griff horizontal
   entlang ihrer lokalen Drehung verbreitern statt proportional skalieren.
   Numerische Breite bei ausgewählter Textgruppe ergänzen; bestehende
   Skalierknöpfe und Nicht-Text-Griffe unverändert lassen.
3. `cms.js` und `angebote-modell.js`: Breitenänderung in vorhandenen
   `*_inline`-/Artikelanpassungen speichern. Bestehende Bereichstrennung,
   Historie und Vorlagevererbung nutzen. `angebote-editor.js` setzt auch
   die Breite beim Elementreset auf den aktuellen Vorlagenwert zurück.
4. `api/shared/angebote.py`: ausschließlich den neuen begrenzten
   Standardanpassungswert erlauben und denselben Wertebereich bei
   Artikelanpassungen prüfen. Kein neues Datenformat oder Endpunkt.
5. In vorhandenen Playwright-Dateien den echten Griff, Textpixel,
   Zeilenumbruch, gedrehte Bedienung, numerische Eingabe,
   Historie/Speicherrücklauf und Artikel-/Zieltrennung prüfen.
   API-Roundtrip und Grenzen in `test_angebote.py` ergänzen.
   Anwenderhilfe aktualisieren; gezielte Tests mit einem Worker auf vier
   Pflichtansichten, kein Gesamt- oder Produktivtest.

## F79: Sichtbaren Produktbildinhalt rendern

1. `wochenangebote-renderer.js`: Nur für die bestehenden Produktbilder vor
   Skalierung, Positionierung und Rotationsmetadaten die Bildfläche prüfen.
   Eine auf höchstens 300 Pixel verkleinerte Analyse findet per
   Rand-Flutfüllung nur verbundene transparente oder nahezu weiße
   Hintergrundbereiche. Bei Transparenz am Außenrand gilt ausschließlich
   Alpha als Hintergrund, damit deckend weiße Motive erhalten bleiben.
2. Den ermittelten Ausschnitt mit einem kleinen Sicherheitsrand aus dem
   unveränderten Quellbild rendern. Ist kein Inhalt sicher erkennbar oder
   schlägt die Pixeldatenanalyse wegen Canvas-Sicherheit fehl, Originalmaße
   verwenden und den Analysefehler protokollieren. Kein geändertes Upload-,
   Speicher- oder Artikeldatenformat.
3. Gemeinsamen Pfad `_freistellCanvas` nur für Produktbilder erweitern;
   bestehende frei platzierte eigene Bildelemente, Logos und andere Ebenen
   behalten ihre bisherigen Maße und Verhaltensweisen. Alle Kopien,
   Skalierungen, Rotationen und Vorschau-/Exportwege nutzen denselben Crop.
4. In `tests/angebote-flyer.spec.js` transparente, nahezu weiße, weiße
   Produkte auf Transparenz, randfüllende und inhaltsleere Quellen direkt
   durch Plakat und Einzelflyer in Original- und Magazinvorlage zeichnen.
   Quellrechteck, Bildgeometrie und unveränderte Bildzuordnung prüfen; die
   gezielten UI-/Rendererfälle auf vier Pflichtansichten abnehmen.
5. Diese Spec/Plan/Tasks und `docs/getraenke-angebotsflyer.md` gemeinsam
   aktualisieren. Bilddaten bleiben lokal und unverändert.

## F80: Getränke-Einzelflyer-Designer

### Entscheidungen und Bestandsvertrag

- Eigener Unterbereich unter CMS → Design → Plakate & Flyer. Der bestehende
  Getränkeflyer-Designer und der Sonderangebots-Einzelflyer bleiben unverändert.
- `design.drinks_single` ist ein optionaler Angebotsdesign-Standard. Fehlt er,
  wird ausschließlich im Client ein Klon von `design.drinks` als effektiver
  bisheriger Einzelflyer-Standard angezeigt. Öffnen erzeugt keinen API-Write.
- `design.drinks_single_presets` hält eigene benannte Einzelvorlagen getrennt
  von der bisherigen `design.presets`-Liste. Beide Schlüssel sind optional.
  Die API erhält vorhandene Werte, wenn ein älterer Client sie beim Speichern
  nicht mitsendet; Konkurrenz bleibt über die bestehende Gesamtversion ein
  expliziter 409-Konflikt.
- Die eigene Vorlage speichert Stil und `single:`-Feinabstimmungen für den
  vorhandenen generischen Zielrenderer. Artikel-/Positionsdaten kommen nie in
  das gespeicherte Designstandardobjekt.
- Neue Getränkeaktionen starten mit `design.drinks` wie bisher; der optionale
  Einzelflyerstandard wird anschließend ausschließlich als Zielstil und
  `single:`-Anpassungen auf `layout.targets.single` angewendet. Andere Ziele
  bleiben vom globalen Getränkestandard abgeleitet.
- Die bestehende explizite Aktion „Designstandards übernehmen“ wählt bei
  Getränken und Ziel `single` den neuen Standard, sonst den bisherigen
  Standard. Nur der bestehende Zielreset und Aktionsspeicher schreiben.
- `AngeboteDesign` und der bestehende `targetTemplate`-Renderer bleiben die
  einzige UI-/Ausgabeimplementierung. Keine Kopie des Plakatdesigners und
  kein neuer Renderer.

### Umsetzung

1. `api/shared/angebote.py`: optionale `drinks_single`-Layoutvalidierung
   mit `_layout`, leeren Artikelzielen und Template-Modus ergänzen.
   `drinks_single_presets` nach dem vorhandenen Presetvertrag validieren.
   Beim Lesen fehlerhafte neue Schlüssel klar ablehnen; beim Schreiben beide
   Schlüssel erhalten, wenn ein älterer Client sie auslässt.
2. `cms-klassisch.html` um Menüpunkt und Designer-Root ergänzen; danach
   `cms.html` und `cms-neu.html` mit `tools/build-cms-neu.js` generieren.
   `cms.js` verwendet denselben Authentifizierungs-/Mountpfad sowie einen
   optionalen `flyer=drinks-single`-Direkteinstieg.
3. `AngeboteDesign.mount()` mit `drinks_single` und A4-`single`-Modus
   erweitern. Ein fehlender Einzelstandard wird zur Anzeige aus `drinks`
   geklont, aber `stored` bleibt false, bis ausdrücklich gespeichert wird.
   Eigene Presets verwenden `drinks_single_presets`.
4. Das echte Einzelmotiv des Mustergetränks mit belegten vorhandenen
   Artikeldaten erzeugen. Falls erforderlich die vorhandene native
   `targetTemplate`-Funktion so ergänzen, dass `description` auch ohne
   Beispieldaten editierbar und sowohl in Magazin- als auch Standardstil
   verfügbar ist. `pack`, `deposit`, `base`, `old_price`, `discount`, `name`,
   `image` und `price` sind echte Canvas-Elemente, keine Overlay-Mockups.
5. Modell/Erfassung: Zielstil und nur die Schlüssel mit Präfix `single:`
   aus dem Einzelstandard übernehmen. Beim expliziten Übernehmen bestehende
   Anpassungen des Einzelziels ersetzen, andere Ziele und deren Historie
   beibehalten. Die übrigen Artikeldaten, Bilder und Preise nicht kopieren.
6. API, Aktionseditor, CMS-Menü, Vorschau/PNG/Drucktests und
   `docs/getraenke-angebotsflyer.md` aktualisieren.

### Dateiänderungskarte

| Bereich | Datei(en) |
| --- | --- |
| Spezifikation / Architektur / Arbeitspakete | `specs/getraenke-angebotsflyer/spec.md`, `plan.md`, `tasks.md` |
| Standard-/Preset-API | `api/shared/angebote.py`, `tests/test_angebote.py` |
| Designer/Motivvorschau/Presetbereich | `static-site/js/angebote-design.js`, `tests/angebote-paletten.spec.js` |
| native Zielfelder/Rendering/Standardübernahme | `static-site/js/angebote-modell.js`, `static-site/js/cms-angebote.js`, `static-site/js/angebote-editor.js` |
| CMS-Einstieg und generierte Fassung | `static-site/cms-klassisch.html`, `static-site/cms.js`, generiert `static-site/cms.html`, `static-site/cms-neu.html` |
| Aktions-/Renderroundtrip | `tests/cms-angebote-ablauf.spec.js`, `tests/angebote-flyer.spec.js` |
| Bedienhilfe | `docs/getraenke-angebotsflyer.md` |

### Verifikation und Abgrenzung

API-Tests prüfen optionale Rückwärtskompatibilität, Invalid-Input und Version-
konflikte. Playwright prüft Menü/Auth, keine Writes beim Öffnen, visuelle
Fallbackparität, ausgewählte Elementgriffe und Eigenschaften, isolierte
Preset-/Standard-Roundtrips sowie explizite Zielübernahme in einer neuen und
bereits gespeicherten Getränkeaktion. Ausgabe-Canvas wird gegen PNG und
Druckpfad abgeglichen. Die relevanten UI-Verträge laufen auf Mobile, iPad
mini, Desktop und Ladentablet. CMS-Funktionsabgleich, Generator-Idempotenz,
JavaScript-Syntax und `git diff --check` sind Gate.

Nur Feature-Branch, kein Commit/Push oder Deployment ohne gesonderten Auftrag.
Vorhandene Bildrandänderungen sind nicht Bestandteil von F80 und werden weder
in diesen Worktree übernommen noch dadurch verändert.

## F83: Preisschild als gemeinsamer Inline-Bereich

1. `angebote-design.js`: vorhandene Feld-Nodes und Handler einmalig in einen
   gemeinsamen Preisschildbereich bewegen. Standarddesigner verwenden
   Bereich 3, Aktionseditor den vorhandenen Stilbereich. Eigenschaften-
   Einstiege navigieren dorthin statt einen Dialog zu erzeugen.
   Stattpreis-/Feineinstellungen als `details`, kontextabhaengige Sichtbarkeit.
   Keine neue Datenablage oder Renderer-Kopie.
2. Farbaenderungen synchronisieren Schildflaeche/Preisleistenflaeche und
   Kontur/Preisleistenkontur; Legacy-Aliasse bleiben im Modell, nicht als
   doppelte UI. Presets aktualisieren die abhaengigen Werte.
3. `angebote-modell.js`: Stattpreis-Schrift/Groesse und Durchstreichstil
   im nativen Renderer auswerten. Zielstil-Schluessel erhalten diese Werte.
   Vorhandene Rot/Gelb-Implementierung und CMS-Renderer wiederverwenden.
4. `angebote-editor.js`: Preisschildeinstieg zeigt Stilgruppe/Telefonblatt;
   Live-Historie und Reset bleiben explizit. Preset-Synchronisierung darf
   das aktive Eingabefeld nicht ersetzen.
5. `angebote.css`: kompakte bestehende Feldlayouts fuer den Inline-Bereich;
   keine absolute Overlay-Flaeche, Splitvertrag F82 bleibt bestehen.
6. Vorhandene Dialogtests fuer Preis auf den neuen Vertrag umstellen,
   echte Pixelwirkung und alle vier Ansichten pruefen, Schrift/Bild-
   Transaktionen als Regression belassen. Hilfe und statisches Mockup.

Deployment ist durch den aktuellen Nutzerauftrag freigegeben, aber erst
nach abgeschlossener lokaler Abnahme und erfolgreicher Live-Pruefung.

## F84: Gemeinsame verbindliche Druckfusszeile

1. `wochenangebote-renderer.js`: ein gemeinsamer Zeichenhelfer mit festem Text,
   formatabhaengiger Hoehe, Breitenanpassung und lesbarem Kontrast. Alte
   bedingte Footertexte ersetzen; Aufruf erst nach Bildern und Rahmen,
   vor Canvas-/Blob-Rueckgabe in beiden CMS-Renderpfaden.
2. `angebote-modell.js`: normale Footerobjekte nicht doppelt zeichnen;
   verbindlichen Hinweis nach allen Elementen und Rahmen rendern, auch
   in alten freien Layouts. Beim CMS-Kartenbeschnitt erneut auf der
   finalen Karte zeichnen. Keine Migration oder neue gespeicherte Felder.
3. `angebote-flyer.spec.js`: native Vorlagen-/Zielmatrix, gespeicherte
   Layouts und CMS-Originale/Adapter pruefen. Zeichenaufrufe und echte
   PNG-Pixel/Abmessungen pruefen; Farbkontrast und vollstaendige Textbox.
4. Bedienhilfe aktualisieren; vier Ansichten und direkt betroffene
   Renderer-/Originalgleichheitsregression ausfuehren.

## F85-F87: Telefonkarte, Aktionsdaten, Getraenke-Vierer

1. `angebote.css`/`cms-angebote-form.js`: Container-Query bis 560 px mit
   Zwei-Reihen-Raster; "/Ausgabe" nur auf breiten Karten sichtbar.
2. `cms-angebote.js`: Menuepunkt "Aktionsdaten aendern" und Erfassung mit
   offenen Aktionsdaten; Zeile mit Titel/Zeitraum am Telefon.
3. `angebote-editor.js`: Leiste `metaStrip()` unter der Werkzeugzeile mit
   Titel, Zeitraum, Kacheldichte; nutzt Checkpoint/Undo und `changed()`;
   funktioniert auch im Ausgabebereich, in dem `edit()` gesperrt ist.
4. `angebote-modell.js`: Geometrie `roomy` fuer Getraenke/4 Kacheln im
   klassischen Stil; Dekorationsflagge `tile_separation` (Standard fuer
   Getraenke in `applyTemplate`), Kopfbalken-Shape je Kachel und Schatten/
   Rahmen nur beim Sammelflyer. `api/shared/angebote.py` erlaubt die Flagge.
5. Tests in `angebote-flyer.spec.js` und `cms-angebote-ablauf.spec.js`
   sowie API-Vertrag; vier Ansichten.
6. F88: `js/de-datum.js` ersetzt die Anzeige aller Datumsfelder durch
   TT.MM.JJJJ (Wert bleibt ISO; Wertsetter-Hook, MutationObserver) und ist in
   allen Seiten mit Datumsfeldern eingebunden. F89: "Kiste" in den drei
   Gebindelisten und in der Stammerkennung.
7. Bestandskorrektur F87: `ensureTargets` und der gemeinsame Sammelflyer-
   Renderpfad aktualisieren gespeicherte native Vorlagen ohne Abgrenzungsflagge
   einmalig. Freie Anordnungen und explizite Flaggen bleiben erhalten.
   Die Vierer-Geometrie misst Name, Zusatz und Gebinde mit den bestehenden
   Texthelfern statt leere Beschreibungsboxen als Inhalt zu behandeln.
   Tests laden ein Altlayout ueber die Dataverse-Anbindung und messen echte
   Zeichenpositionen, Wiederholbarkeit und unveraenderte Zielgestaltungen.
   Mockup-Korrektur: mindestens 160 Pixel Bildhoehe im Vierer; das Preisband
   folgt dem groesseren Bild-/Textrand. Weisses Standard-Preisband mit einem
   zarten Akzentton zeichnen. Bestehende Tests messen Bildflaeche, Abstand und
   reale Farb-Pixel; keine neuen Datenfelder oder Aenderungen anderer Ziele.
8. Lesbarkeitskorrektur F85: Die schmale Aktionskarte verteilt die
   Sekundaeraktionen auf zwei Zweierspalten-Reihen statt Textbuttons zwischen
   zwei feste Iconspalten zu quetschen. Keine Ellipsen; umbruchfaehige Labels,
   mindestens 8 px gemessener Abstand und 44 px Touchziele. Der bestehende
   Test prueft die Labels selbst und vergroesserte Schrift.
9. F88-Typografie: Der Datumswrapper erbt die Feldtypografie statt die
   kleinere Beschriftungsschrift fuer Label-Spans. Tests vergleichen Datum,
   Titel und Anzeige sowie eine nachtraeglich vergroesserte Feldschrift.

## F90: Freigegebenes Dialogmockup

1. `cms-angebote.js`: Bestehende Knoten/Handler in Titelzeile, Artikelkopf,
   Bildspalte, Inhaltsraster und Kartenfuss umordnen. Auf/Ab auf denselben
   Zeilen mit `mark`/`renumber`; Bildaktion nutzt das vorhandene Menue.
2. `angebote.css`: Einheitliche Schrift und zwei ausgerichtete Kopfzeilen,
   32-px-Nummer, 112x128-px-Bildflaeche, Produkt/Preis-Raster und vier
   Getraenkespalten; unter 640 px gestapelte Bildzeile und Zweierspalten.
3. Bestehende mobile Artikelliste beibehalten, F63-Tests auf die freigegebene
   groessere scrollende Darstellung umstellen. Neue TC-F90-01/02 pruefen
   beide Arten, Zeichen-/Elementgeometrie, Auf/Ab und vorhandene Funktionen.
4. Direkt betroffene Tests auf vier Ansichten, Screenshots visuell pruefen;
   Bedienhilfe aktualisieren. Kein pauschaler Vollsuite-Lauf.

## F91: Kompakte Artikeldaten

1. Vorhandenen Meta-Toggle standardmaessig schliessen, kompakte Meta-Zeile
   in beiden Layouts sichtbar machen; `openMeta` bleibt ausdruecklich wirksam.
2. Beschreibung/Strichcode in einen schaltbaren Artikelbereich verschieben.
   Gesamtpfand in die Gebindezeile, Entfernen in den Kopf, Bildbeschriftung
   in den vorhandenen Bildtrigger. Keine neuen Speicher-/Bildpfade.
3. Mobile Bild-/Hauptdatenzeile mit voller Breite fuer Getraenkefelder;
   Tests messen die freigegebenen Hoehen und erhaltene Werte beim Zuklappen.
   Ab 340 px Bereichsbreite nutzt das schmale Getraenkeraster drei plus zwei
   Felder statt drei Zweierspaltenzeilen; bei kleinerer Breite weitere Umbrueche.
   Zahlenfelder werden schmal dimensioniert; ein umbruchfaehiges Flexraster
   unter 520 px verhindert gestreckte Eingaben und erhaelt die DOM-/Tabreihenfolge.

## F92: Mockup-Abgleich
Kein Austausch des Editors: Der Prototyp-Kern hat nachgebildete Geometrie und
laesst produktive Formate aus. Umgesetzt (auf Wunsch): Flyer-Auswahl im Kopf
(ersetzt die reine Zielanzeige, F74-Zielwechsel unter Ausgabe bleibt), Zoomleiste
in eigener Zeile statt schwebend, Schnellleiste in der Blattkopfzeile (Peek-Hoehe
152 px statt 100 px). Dateien: `angebote-editor.js`, `angebote.css`, Test
TC-F92-01.
Bei der Funktionsabnahme: vorhandene Griffabstaende in
`angebote-vorschau-editor.js` auch fuer `resizeWidth`-Texte anwenden;
TC-F78-05 prueft Seiten- und Eckgriffe ohne erzwungene Klicks.
