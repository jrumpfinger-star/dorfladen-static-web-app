# Spec: Designer-Angleichung (CMS-Designer ↔ Angebotsgestaltung)

## Korrektur: eindeutige Artikel- und Seitennavigation

Beim Einzelflyer, Homepage-/Kioskmotiv und Waagenmotiv gibt es bei mehreren
Artikeln genau eine sichtbare Artikel-Navigation mit numerischem Zähler.
Artikelname und Beschreibung bekommen keine zusätzlichen Pfeile.
Beim Sammelflyer entfallen Artikelpfeile; Seitenpfeile erscheinen nur bei
mehreren Seiten. Ein einzelner Artikel bzw. eine einzelne Seite benötigt
keine Navigationspfeile. Auf dem Telefon liegt die kompakte Leiste an der
Vorschau, auf größeren Ansichten bleibt die vorhandene Hauptleiste zuständig.
Lucide-Pfeile, zugängliche Namen und korrekt deaktivierte Randpositionen
verwenden den gemeinsamen Buttonstandard. Zielwechsel synchronisieren den
Zähler und die Sichtbarkeit sofort, ohne Speichern oder Änderung der Gestaltung.

Vorher/nachher: doppelte Artikelpfeile → eine Artikel-Navigation; Pfeile neben
Artikelname → numerischer Zähler; Sammelflyer-Artikelpfeile → direkte
Objektauswahl und vorhandene Artikelauswahl unter Vorschauformat; Seitenpfeile
→ nur bei mehreren Seiten. Artikel-/Seitenwechsel, direkte Auswahl,
Ausgabeziele, Historie und Speicherwege bleiben erhalten.

TC-H19: Einseitiger Sammelflyer ohne Pfeile; Wechsel zum Einzelflyer zeigt
genau ein Pfeilpaar, dessen Klick den richtigen Artikel und Zähler wechselt.
Rückwechsel entfernt die Artikelpfeile. Ein einzelner Artikel ohne Pfeile.
TC-H20: Mehrseitiger Sammelflyer zeigt genau ein Seitenpfeilpaar, keine
Artikelpfeile; Seitenwechsel und deaktivierte Randpositionen stimmen.
Beide Fälle auf 375×667, 768×1024, 1280×800 und 686×1095 ohne Überlauf,
Doppelungen oder zusätzliche Writes.

## Handy-Nachtrag: eingeklapptes Eigenschaftenblatt

Im eingeklappten Handy-Blatt stehen Titel und Aufklappen, nicht das
Bereichsmenü. Im geöffneten Seiten-Modus bleiben alle Bereichsreiter
erreichbar; sie haben ihre natürliche Textbreite und scrollen horizontal,
statt zu überlappen. Bei Objektauswahl bleibt der Objekt/Seite-Schalter
zuständig. Das Blatt bleibt auf höchstens 50 % der Fensterhöhe begrenzt.
Es darf diesen Platz nach Bedarf nutzen; keine zusätzliche Höhenkürzung
zugunsten einer ebenfalls halben Vorschau. Felder werden nicht weiter
verkleinert. Erst wenn der Inhalt nicht in dieses Budget passt, scrollt
der Feldbereich; Kopf und Speicheraktionen bleiben erreichbar.

Prüfung: 320, 375 und 500 CSS-px ohne überlappende Reiter oder abgeschnittene
Reitertexte; im eingeklappten Zustand keine Reiter und ein sichtbarer Titel.
Die Desktop-Navigation bei 1280 CSS-px bleibt unverändert.

## Handy-Nachtrag: Vorschau und kompakter Look

Die vergrößerte Vorschau ist mit einem Finger horizontal und vertikal
scrollbar. Das Eigenschaftenblatt begrenzt den sichtbaren Vorschau-Viewport,
nicht dessen Scrollinhalt: auch der untere und rechte Motivrand bleiben
erreichbar. Bei „Einpassen“ entsteht kein zusätzlicher Pan-Leerraum.
Objektauswahl, Transformationsgriffe, Fachwerte und Historie bleiben erhalten.
Die beiden Optionen für 4/6 Artikel stehen auf dem Telefon nebeneinander;
Beschriftungen, native Radios und vorhandene Änderungshandler bleiben erhalten.

TC-H01: echte Touchgesten bei 100 % verändern nur die Vorschauposition,
beide Motivränder sind bei geöffnetem Blatt erreichbar, Einpassen beseitigt
den Überlauf. Prüfung auf den vier Zielansichten.
TC-H02: 4/6 stehen bei 320 und 375 CSS-px in einer Zeile ohne Textüberlauf;
der Wechsel wirkt weiterhin auf die Vorschau.

TC-H03: Auch die CMS-Angebotsbearbeitung verwendet den gemeinsamen
Objekt/Seite-Schalter; Objektaktionen stehen als kompakte Zeilen statt
gestreckter Kachelspalten. Alle Ghost-, Duplikat- und Rücksetzaktionen bleiben
erhalten, ebenso die Seitenreiter und der gesamte Flyer-Look.
TC-H04: Die Angebotsübersicht nutzt auf dem Telefon die Fensterbreite mit
höchstens 10 px Rand je Seite. Ihre sechs direkten Aktionen passen in zwei
Zeilen mit mindestens 44 px Trefferhöhe. Eine normale eingeklappte Karte
bleibt unter 230 px; Details und weitere Aktionen bleiben erreichbar.
TC-H05: Alle Objektgruppen (Preis, Stattpreis, Marker, Text, Bild) verwenden
einheitliche 12-px-Beschriftungen und Werte; keine geerbten 16-px-Handy-
Ausreißer und keine abgeschnittenen Feldlabels. Farbmuster messen in beiden
Editoren 24×24 px; ihr Label ist eine normale Kachel (mindestens 36 px).
Die kompakten Felder und ihre Handler bleiben.
TC-H06: Der Wochenplan übernimmt die gemeinsamen Schriftgrößen 16/14/12 px,
kompaktere Tageskarten und eine einzeilige Icon/Text-Ausgabeleiste.
Wochenauswahl, beide Wochensprünge, Gerichtserfassung, Bearbeitung, Löschen
und alle vier Ausgaben bleiben erhalten. Vier Zielansichten ohne Überlauf;
am Telefon höchstens 190 px Steuerung und 125 px je einfache Tageskarte.

Ergänzung zu TC-H03: Preis, Stattpreis, Ersparnismarker, Produktbild und
Artikeltext öffnen jeweils ihre eigene Gruppe. Vorhandene gemeinsame
Preisschildfelder des originalen Wochenflyers bleiben mit explizitem
Geltungsbereich „gesamtes Ausgabeziel“ erreichbar; keine neu erfundenen
artikelbezogenen Schrift-/Formwerte. Textbreite, Elementmaße und Proportionen
liegen unter „Position und Größe“. „Auswahl ändern“ ist standardmäßig eine
neutrale einklappbare Zeile (höchstens 46 px), nicht eine offene beige Karte.
Mehrfachauswahl bleibt dort und im bestehenden Vorschaumenü verfügbar.
Der Proportionsschalter heißt eindeutig „Proportionen gesperrt/frei“ und
steuert weiterhin ausschließlich das vorhandene Verhalten beim Ziehen.

TC-H07: Die geöffneten Eigenschaften bleiben bei 375×667 und 320×480
in Designer und Angebotseditor innerhalb von 50 % der Fensterhöhe.
Der einfache Preisbereich des Designers zeigt seine Gruppen und die
Speicheraktionen bei 375×667 ohne Scrollen. Bei 320×480 nutzen die Felder
mindestens die halbe Blatthöhe; notwendiger Inhaltsüberlauf bleibt scrollbar.
Die Speicherleiste bleibt einzeilig. Einklappen bleibt verfügbar.

TC-H08: Ghost und Duplikat im Wochenangebot erzeugen sichtbare Kopien, lassen
sich rückgängig machen und ihre Schalter ändern das Motiv; die Buttons sind
kompakt (höchstens 32 px).
TC-H09: Über Plakat-Designer, Getränke-Designer und Angebotseditor gilt je
Control-Typ genau eine Größe/Schrift/Form (Gruppenkopf, Feldlabel, Kachel,
Stepper, Aktionsbutton, Auswahl-Chip). Neue Controls ordnen sich dem
gemeinsamen Kachelsystem in `angebote-ui.css` unter.
TC-H10: Ghost, Duplikat, „+ Bild“ und Kopien-Chips erscheinen nur an Bild-
Objekten (Produktbild, Eigenes Bild, Kopien); bei Preis, Stattpreis, Marker
und Text sind sie ausgeblendet. „Eigenes Bild“ und Kopien erhalten wie alle
Objekte den Block „Position und Größe“ samt Proportionsschalter.
TC-H11: Die Seiten-Reiter (Look, Vorlagen, Bearbeiten, Sichtbarkeit,
Vorschauformat) verwenden dieselben Kacheln, Buttons (≤ 32 px, Radius 7 px),
12-px-Überschriften, Stepper und Sichtbarkeitszeilen wie das Objekt-Panel.
TC-H12: Die Wochenflyer-Vorschau im Angebotseditor lässt sich bei geöffnetem
Blatt per Touch nach oben schieben; ihr unterer Rand ist oberhalb des Blatts
erreichbar. Der Scroll-Platzhalter bildet dazu eine volle Zeile unter dem Motiv.
TC-H13: Auf 320 und 375 CSS-px bleiben Designer- und Angebots-Reiter ohne
Abschneiden erreichbar; die Objektliste erscheint nicht zusätzlich zur direkten
Vorschauauswahl, und das Eigenschaftenblatt nutzt die verfügbare Breite.
TC-H14: Eigenschaftskacheln innerhalb einer geöffneten Gruppe haben dieselbe
Mindesthöhe und ordnen Beschriftung sowie Wert/Farbwahl einheitlich an.
TC-H15: Es ist immer genau eine Eigenschaftsgruppe offen und grün betont; alle
Gruppen (auch geschlossene) tragen einen Rahmen; Beschriftungen stehen oben.
TC-H16: Der Proportionsschalter erscheint pro Panel nur einmal sichtbar.
Die Designer-Reiter (Look, Vorlagen, Bearbeiten, Sichtbarkeit, Vorschauformat)
stehen in einer Zeile, gleich breit, mit Icon über kurzem Label (Vorschauformat
zeigt „Format“, der zugängliche Name bleibt unverändert); Kacheln der Reiter
nutzen dieselbe Mindesthöhe (64 px) wie die Objekt-Eigenschaften.

Status: ENTWURF – Zielbildentscheidungen beantwortet; T001-Inventur und T003
abgeschlossen. Die CMS-Shell ist als `AngeboteUI.workspace()` extrahiert;
CMS und Angebotseditor teilen außerdem `AngeboteUI.tabbedPanels()`. T005 ist
in Arbeit: Die 28 globalen Homepage-Felder liegen in vier gemeinsamen
einklappbaren Gruppen. Eine lokale Homepage-Vorschau verarbeitet Entwürfe
ohne Speichern, und die vorhandenen Speicheraktionen bleiben erhalten.
Isolierte Playwright-Fixtures bestehen mit 8/8 Tests über vier Viewports.
Offen sind unter anderem die Wochenplan-Waage, die vollständige Anbindung des
Angebotseditors an die gemeinsame äußere Shell sowie der lokale Live-
Leseabgleich. Bekannte Produktions-Ladeabweichungen und der Plakat-
`vorratColor`-Befund bleiben in der Matrix dokumentiert.

## 1. Ziel

Der bestehende CMS-Designer („Design-Einstellungen“, Tab `cfg`, Code in `static-site/cms.js`) wird auf Look & Feel **und Bedienung** der Angebotsgestaltung (`static-site/js/angebote-design.js`, `angebote-editor.js`, `angebote-modell.js`) umgestellt.

- Gleiche Funktionen nutzen **dieselben Komponenten** (Controls, Schrift, Farben, Icons, Verhalten). Kein duplizierter Code.
- Ablauf identisch: Panel links (Chips, Property-Gruppen), Vorschau rechts, Fußleiste mit Undo/Redo, Navigation, Speichern.
- Zusätzliche Designer-Funktionen werden im neuen Stil integriert.
- Verbindlich: `docs/ui-designstandard.md` (vier Ziel-Viewports, kompakt, ergonomisch, platzsparend).

## 2. Funktionsinventur (Vorher/Nachher-Mapping)

Legende: **GEM** = gemeinsame Komponente, **ADP** = gemeinsame Komponente mit eigenem Datenadapter, **SPEZ** = designer-spezifisch, im neuen Stil.
Jede Zeile braucht ausdrückliche Freigabe (keine stille Zusammenlegung/Streichung).

| # | Funktion | Angebotsgestaltung (Soll) | Alter CMS-Designer (Ist) | Ziel | Entscheidung |
|---|----------|---------------------------|--------------------------|------|----------|
| F1 | Arbeitsrahmen (Kopf, Eingaben, Motiv, Fußleiste) | Der Aktionseditor baut `editorWorkspace()`; er nutzt gemeinsame `AngeboteDesign`-Helfer, aber nicht denselben Workspace-Builder wie die Designstandards. | CMS-Plakat/Flyer, Wochenplan und HP-Sonderangebote nutzen `AngeboteDesign.workspace()` über `mountCms`, `mountWeek` bzw. `mountHomepage`; globale Homepage und Wochenplan-Waage bleiben Legacy. | Tatsächlich gemeinsam genutzten Rahmen schrittweise aufbauen; getrennte Einstiege, Fachseiten und Aktionsschritte erhalten. | Gemeinsamer Rahmen, keine gemeinsame Fachseite |
| F2 | Lokale Navigation | `Look · Vorlagen · Elemente · Ansicht` bzw. Ziel-Tabs | Globale CMS-Ziele und lokale Unterziele bleiben bestehen; Workspace-Navigation ist nur in Teilbereichen eingebunden | GEM für Navigationselemente, ADP für Ziel und Kategorien | Kategorien bleiben fachlich verschieden |
| F3 | Property-Gruppen | Aktionseditor-Gruppen werden in `editorWorkspace()` angeordnet; `AngeboteDesign.expandGroups()` und `objectProperties()` werden gemeinsam genutzt. | `mountCms`, `mountWeek`, `mountHomepage` und die globale Homepage nutzen Workspace-Gruppen; Wochenplan-Waage bleibt separat. | Vorhandene Gruppen-/Property-Helfer weiterverwenden; gemeinsame Navigation und Gruppeninteraktion ausweisen. | Globale Werte bleiben von Objekt-Properties getrennt |
| F4 | Controls (Slider, Farbe, Auswahl, Checkbox, Text/Zahl) | Gemeinsame Renderer/Restyling in `AngeboteDesign` | Teilweise gemeinsame Controls; die 28 globalen Homepage-Felder sind in die gemeinsame Workspace-Shell eingebunden; Wochenplan-Waage verbleibt separat. | Nur konkrete Lücken schließen; kontextabhängige Labels/Werte erhalten | Keine Feldentfernung |
| F5 | Objektauswahl | Vorschauauswahl und Inspector | Vorschaueditor/Inspector existieren; vollständige CMS-Anbindung nicht browserseitig belegt | GEM: direkte Auswahl und Properties; Datenadapter je Ziel | Kein Wechsel auf reine Auswahlliste |
| F6 | Mehrfachauswahl und Ausrichten | Mehrfachauswahl, Alignment-Werkzeuge | `AngeboteVorschauEditor` implementiert Auswahl/Alignment; Sichtbarkeit und Stabilität in CMS-Zielen noch zu prüfen | GEM; Touch-Bedienung zusätzlich zu Tastatur/Maus | Sichtbaren „Mehrfach“-Knopf entfernen; Auswahl-/Alignment-Funktionen nicht ohne Freigabe streichen |
| F7 | Undo/Redo | Gemeinsame History-API | History-Adapter für Plakat/Flyer, Wochenplan und HP-Sonderangebote; globale Homepage-/Waage-Zuordnung offen | Gemeinsame Darstellung mit jeweils passender History-Quelle | Getrennte Datenzustände bleiben getrennt |
| F8 | Zoom, Einpassen, Vollbild | Workspace-/Preview-Tools | In eingebundenen Workspaces vorhanden; Legacy-Waage/globaler Homepage-Bereich nicht als gleichwertig nachgewiesen | GEM, Vorschauformat bleibt zielbezogen | Ansicht darf Daten/History nicht ändern |
| F9 | Vorlagen und Stilfamilien | Gemeinsame Stilfamilien, Vorlagen und Farbpaletten | CMS Plakat/Flyer und Wochenplan besitzen bereits gemeinsame Familien-/Palette-Bausteine | Bestehende Auswahlkomponenten wiederverwenden, eigener Adapter | Stilwerte/Varianten bleiben vorhanden |
| F10 | Artikelzahl/Seitenbelegung | Artikel x von n; 4/6-Auswahl nur für passende Ausgaben | `AngeboteDesign.mount` enthält 4/6; CMS-Unterziele und deren tatsächliche Anwendbarkeit noch abzugleichen | Gemeinsame Segment-Auswahl; nur wo fachlich anwendbar | 4/6 wird nicht verallgemeinert oder überall gezeigt |
| F11 | Speichern, Bereichsstandard, Zurücksetzen, Vorlagen | Getrennte Aktionstypen und Adapter | CMS-Handler/Keys existieren; teils mehrere UI-Aktionen teilen denselben Save-Pfad (z. B. Homepage-Abschnitte) | Bestehende Aktionen/Payloads erhalten; gemeinsame Statusdarstellung | Keine Zusammenlegung von Aktionen oder Speicherzielen |
| F12 | Globale Farben und Verläufe | Farben/Palette im gemeinsamen Stil | Wochenplan nutzt Palette; globale Homepage-Farben sind als Gruppe in die gemeinsame Shell eingebunden. | Gemeinsame Controls in globalen, einklappbaren Gruppen | Globaler Geltungsbereich sichtbar, nicht Objekt-Property |
| F13 | Homepage-Sektionen | Nicht Teil des Angebotsobjekts | Sichtbarkeitsschalter sind als gemeinsame globale Gruppe eingebunden und steuern die lokale Vorschau. | Gemeinsame Gruppen/Checkboxen und Preview-Adapter | Alle bestehenden Schalter und ihre Wirkung bleiben |
| F14 | Schriften und Hero | Schriftwerkzeuge für Angebotsobjekte | Globale Basis-Schrift/Eckenradius und Hero-Overlay/-Titelgröße sind in gemeinsame Gruppen eingebunden und steuern die lokale Vorschau. | Globale Gruppen mit gemeinsamen Controls, eigener Vorschau-/Datenadapter | Globale Websitewerte bleiben getrennt |
| F15 | Vorgabe-/Zielauswahl | Angebotsausgabe und Kontext | CMS-Ziele bleiben getrennt; mehrere Unterziele haben bereits eigene gemeinsame Workspace-Adapter | Gemeinsame Kontextauswahl, pro Ziel eigener Adapter | Keine fachliche Zusammenlegung der Ziele |

Die vollständige statische ID-Liste sowie bekannte dynamische Controls,
Defaults, Preview- und Speicherpfade stehen in
[field-matrix.md](./field-matrix.md). Die Matrix ist eine Code-Inventur und
teilweise Runtime-Nachweis: `fieldInventory(root)` ist für sechs Mounts
ausgeführt; nach dem Mount fehlten dort keine statischen Felder. Noch nicht
jedes Feld wurde einzeln auf sichtbare Preview-/Payload-Wirkung getestet.
`docs/designstandards/designer-funktionspruefung.md` liegt nur im
ursprünglichen detached Arbeitsstand, basiert auf `origin/main` bei
`85a3fec1` und ist als ungeprüfter Abgleichinput in
[field-matrix.md](./field-matrix.md) berücksichtigt.

## 3. Anforderungen

- **R1** Alle GEM-/ADP-Funktionen kommen aus einer gemeinsamen Komponentenschicht; beide Designer binden sie ein. Kein Kopieren/Überlagern per DOM-Patch.
- **R2** Controls, Schriften, Farben, Icons (Lucide) sind identisch zur Angebotsgestaltung.
- **R3** Bedienung identisch: Auswahl, Mehrfachauswahl mit Ausrichten (auch Touch ohne Shift), Property-Gruppen auf-/zuklappbar und scrollbar, Undo/Redo, Zoom.
- **R4** Keine bestehende Funktion geht verloren; jede Änderung ist im Mapping (§2) dokumentiert und freigegeben.
- **R5** Funktioniert in allen vier Ziel-Viewports; keine Einfrierer bei Mehrfachauswahl.
- **R6** Bestehende Angebote-Playwright-Tests bleiben grün; Verhalten der Angebotsgestaltung ändert sich durch die Extraktion nicht. Mehrfachauswahl und Ausrichten verwenden in allen Designer-Kontexten dieselbe Bedienung wie Angebote.
- **R7** Gespeicherte Designer-Konfigurationen (Dataverse-Schlüssel wie `flyer_article_overrides`, Presets) bleiben kompatibel.
- **R8** Der CMS-Designer behält getrennte Zielkontexte und Speicherwege: unter anderem `design_config`, `design_config_defaults`, `design_presets`, `wp_design_presets`, `hp_design_config`, `hp_design_config_defaults` sowie `flyer_article_overrides`.
- **R9** Globale Websiteeinstellungen (Homepagefarben, sichtbare Sektionen, globale Schrift und Hero) werden in gemeinsamen einklappbaren Gruppen angezeigt, aber technisch und semantisch nicht als ausgewählte Motivobjekt-Properties behandelt.
- **R10** Speichern bleibt je Bereich/Ziel getrennt; Standards, Vorlagen, Entwürfe und konkrete Angebote werden nicht zu einer Aktion oder einem Speicherobjekt zusammengelegt.
- **R11** Stilfamilien werden als kompakte Auswahl dargestellt; 4/6-Artikel-pro-Seite wird als Segment-Auswahl dargestellt und nur für passende Sammelflyer angeboten.
- **R12** Die Umsetzungsreihenfolge ist: vollständige Inventur → vorhandene gemeinsame APIs und konkrete Lücken nachweisen → nur fehlende gemeinsame Bausteine extrahieren/erweitern und Angebotsverhalten regressionssicher halten → CMS-Adapter und Migration → lokale Abnahme. Eine pauschale Extraktion bereits geteilter Komponenten findet nicht statt.
- **R13** Der Mockup bleibt Referenz für die bereits besprochenen UI-Konzepte, nicht Implementierungsbasis. Keine DOM-Observer-Patchschicht wird übernommen. Die produktive/lokale CMS-Oberfläche selbst ist die Review-Oberfläche; ein zusätzlicher Mockup-Einstieg wird nur bei Bedarf direkt auf dieselben echten Komponenten gesetzt.
- **R14** Die Umsetzung erfolgt auf Branch `dev` und wird zunächst lokal ausgeführt, ohne Deployment. Die lokale Oberfläche darf Live-Daten lesend laden. Änderungen, Speichern und Reset werden ausschließlich als lokale Entwürfe bzw. über isolierte Schreibtests ausgeführt; lokale Tests dürfen keine produktiven Schreibzugriffe auslösen.
- **R15** Lokaler Live-Datenzugriff verwendet den bestehenden Authentifizierungsweg und bestehende Zugriffskontrollen. Keine Zugangsdaten oder Tokens in Quellcode, Mockup, Logs oder Testartefakten.
- **R16** Automatisierte Tests verwenden isolierte Fixtures/Adapter. Ein Live-Lese-Test und ein isolierter Schreibtest sind getrennt; Live-Daten dürfen nicht in Testlogs, Screenshots oder persistente lokale Fixtures kopiert werden.
- **R17** Die globalen Homepage-Farben erscheinen kompakt in einer, zwei oder drei Spalten entsprechend der tatsächlich verfügbaren Werkzeugspaltenbreite, auch nach einer Splitterbewegung. Farbmuster und eindeutige Labels ersetzen dauerhaft sichtbare Hexwerte. Alle fünf Grundfarben, vier Verlaufsschalter, zweiten Farben, Richtungen, Farbstopps, Vorschauen und getrennten Speicheraktionen bleiben erhalten. Die Freigabe betrifft die Darstellung, nicht gespeicherte Farbwerte oder eine neue Schriftauswahl.
- **R18** Die gemeinsamen Designer verwenden die Angebote-Navigation als kompakte Bereichssprünge über denselben aufklappbaren Eigenschaftsgruppen; keine Punktnavigation, kein Reiterraster und keine ersetzende Eigenschaftsauswahl. Auf schmalen Werkzeugspalten bleibt die einzeilige Bereichsnavigation innerhalb ihrer eigenen Zeile erreichbar. Navigations- und Ansichtsbuttons verwenden den gemeinsamen kleinen Radius statt pillenförmiger Rundungen. Die Homepage behält Farben, Hero, Sichtbarkeit, Schrift und Form sowie Werkzeuge. Gruppenköpfe stehen über der gesamten Feldfläche; Sichtbarkeitsschalter nutzen verfügbare Breite mehrspaltig und lesbare gemeinsame Controls.
- **R19** Die Vorschauen für Plakat, Einzelflyer und Wochenplan Homepage/Flyer aktualisieren sich immer automatisch beim Öffnen, Zielwechsel und bei Änderungen. Die bisherige manuelle Aktualisierung und die Auto-Schalter entfallen auf ausdrücklichen Nutzerwunsch; bestehende Renderfunktionen, Entprellung, getrennte Ziele und Speicherwege bleiben erhalten. Die automatische Vorschau speichert nichts; Fehler bleiben sichtbar und dürfen nicht als erfolgreiche Vorschau erscheinen. Nur im Fehlerfall darf eine Aktion „Erneut versuchen“ angeboten werden.
- **R20** Gezielte Farbakzente unterstützen auf Nutzerwunsch die Orientierung mit dem vorhandenen Dorfladen-Schema. Die verbindliche Angebote-Referenz aus R21 hat Vorrang: Hausgrün für aktive Bereichssprünge, neutrale Eigenschaftsgruppen und derselbe gemeinsame Ziel-/Speicherkontext statt einer eigenen CMS-Farbausprägung. Zustandsbeschriftungen und sämtliche Funktionen bleiben erhalten; Textkontrast beträgt in Hell und Dunkel mindestens 4,5:1.
- **R21** Angebote ist die verbindliche funktionierende UI-Referenz, nicht ein bloß ähnliches Zielbild. Die CMS-Workspace-Gruppen verwenden dieselben nativen `details`-/`summary`-Eigenschafts-Akkordeons mit erreichbaren Bereichssprüngen; ein Eigenschafts-Dropdown entfällt. Pro Workspace ist wie in Angebote eine Eigenschaftsgruppe geöffnet, weitere Gruppenköpfe bleiben gleichzeitig sichtbar. Öffnen/Schließen, Bereichssprünge und Vorschau-Rendern ändern keine Fachwerte oder Speicherstände. Bestehende Felder, Gruppen, fachliche Unterschiede, Objektaktionen und Speicherwege bleiben vollständig erhalten.
- **R22** Controls und Beschriftungen stehen auf gemeinsamen Spaltenachsen. Bei umgebrochenen Farb-/Verlaufszeilen teilen Farbmuster und Checkbox dieselbe horizontale Mitte; Farblabel und „Verlauf“ beginnen an derselben Textkante. Nebeneinander stehende Kontrollen sind vertikal zentriert. Die Ausrichtung bleibt bei ein-/mehrspaltiger Darstellung und Splitterbewegung erhalten, ohne Trefferflächen zu verkleinern oder Werte/Handler zu ändern.
- **R23** Alle Designziele bieten dieselben erreichbaren Undo-/Redo-Aktionen: globale Homepage, Plakat/Einzelflyer/Gemeinsam, Getränke-/Getränke-Einzelflyer, Getränke-Waage, Wochenplan Homepage/Flyer/Waage und der Angebotseditor. Die vorhandene Historie mit bis zu 30 Schritten je Bearbeitungskontext bleibt auch nach Speichern nutzbar; Speichern ohne Änderung erzeugt keinen Schritt. Rücknahme/Wiederholung von Feldänderungen aktualisiert Eingaben, Vorschau und Entwurfsstatus, speichert aber nicht automatisch. Erneutes explizites Speichern übernimmt den zurückgenommenen Stand über den unveränderten Speicherweg. Laden/Verwerfen innerhalb der Sitzung darf die bisherigen Schritte nicht löschen. Andere Designziele bleiben unverändert. Die Historie gilt innerhalb der laufenden Bearbeitungssitzung; eine dauerhafte serverseitige Versionshistorie über Seitenneuladen hinweg wird damit nicht eingeführt.
- **R24** Die bestehenden Preisschild-Eigenschaften werden ohne Feld-/Funktionsentfernung klar strukturiert: vorhandene Gruppen, ruhige lesbare Zwischenüberschriften, einheitliche Beschriftungs-/Wertzeile mit Slider darunter und vollständig lesbare Farblabels. Das Raster richtet sich nach der tatsächlichen Inhaltsbreite und verwendet mindestens 220 px je Feldspalte, ansonsten eine Spalte. CMS- und Angebotskontexte verwenden dieselben Regeln; native Slider, Werte, Presets, Marker, Auf-/Zuklappen und Undo/Redo bleiben wirksam.
- **R25** „Stattpreis einstellen“ zeigt eine eigene Gruppe ausschließlich mit den vorhandenen Stattpreis-Eigenschaften einschließlich Durchstreichung; Vorlage, Form, normale Preisfarben und Ersparnismarker gehören nicht hinein. Entsprechend zeigt „Ersparnismarker einstellen“ nur dessen Eigenschaften. Die vollständige Preisschildgestaltung bleibt unverändert erreichbar. Wechseln und Schließen erhalten sämtliche Originalfelder, Werte und Handler. Herkunft und Zurücksetzen im jeweiligen Objektrahmen beziehen sich nur auf die gewählte Untergruppe; Undo/Redo und getrennte Speicherwege bleiben erhalten.
- **R26** Der Objektrahmen zeigt die tatsächlichen Werte des ausgewählten Vorschauelements für Position, Breite, Höhe, Drehung und – soweit im jeweiligen Modell vorhanden – Skalierung. Vorschaugesten, Werkzeugaktionen, direkte Property-Eingaben, Auswahlwechsel und Undo/Redo synchronisieren diese Werte in beide Richtungen. Maße sind nur dann direkt editierbar, wenn der bestehende Adapter die jeweilige Dimension separat unterstützt; andernfalls bleiben sie als berechnete, schreibgeschützte Maße mit sichtbarem Hinweis auf die proportionale Skalierung erhalten. Derselbe gemeinsame Block verwendet die bestehenden Änderungs-/History-Adapter; keine zweite Transformationsdatenquelle und kein neuer Speicherweg. Bestehende Grundgestaltungsfelder bleiben unverändert erreichbar und sind als Grundgestaltung für das Ausgabeziel gekennzeichnet: Grundwert, Musteranpassung und artikelbezogene Anpassung werden weder still zusammengelegt noch auf andere Ziele übertragen.
- **R27** Gemeinsam genutzte Eigenschaftsraster verschwenden keine Feldfläche durch erzwungene Einspaltigkeit, geerbte Flexhöhen oder unnötig breite Zahlenfelder. Kurze Zahlenwerte verwenden nach tatsächlicher Containerbreite mehrere Spalten; Labels stehen bündig direkt am Feld mit höchstens 8 px Abstand. Bestehende Schriftgrößen und 32-/44-px-Bedienmaße bleiben erhalten. Im Designer scrollt der vorhandene Feldbereich, nicht zusätzlich ein begrenztes Eigenschaftenpanel darin. Derselbe kompakte Aufbau gilt in CMS und Angeboten; alle bisherigen Felder, Gruppen, Handler und Speicherwege bleiben erhalten.
- **R28** Auf ausdrücklichen Nutzerwunsch werden Look, Vorlagen, Elemente und Ansicht in objektbasierten Designern echte getrennte Reiter statt Bereichssprünge. Dies ersetzt für diese vier Reiter die Sichtbarkeitsregel aus R18/R21; andere Designer behalten ihre Bereichssprünge. Unter Elemente bleiben die Checkboxauswahl und die Eigenschaften des gewählten Objekts; Stil/Farben liegen unter Look, eigene Vorlagen unter Vorlagen und Vorschauwerkzeuge unter Ansicht. Feinabstimmung und weitere Gestaltung bleiben mit allen Feldern unter Look erreichbar; die bisherige Werkzeughülle wird nicht zusätzlich als leere Gruppe angezeigt. Auswahl und Objekteigenschaften bleiben beim Reiterwechsel erhalten, Werte/History/Speicherwege unverändert.
- **R29** Die tatsächliche Objektgeometrie erscheint ausschließlich in einer eigenen nativen, zunächst geschlossenen Gruppe „Position und Größe“. Die redundante Überschrift „Ausgewähltes Element“ entfällt; der konkrete Objektname bleibt als Kontext sichtbar. Auswahlwechsel schließt die Geometriegruppe; Wertänderungen, Vorschaugesten und Undo/Redo am selben Objekt respektieren ihren Öffnungszustand. Geometriefelder werden beim Aufbau anderer Gruppen nicht daraus herausgelöst. Alle sechs bisherigen Felder samt schreibgeschützten Maßen und Hinweis bleiben erhalten.
- **R30** Die aufgeteilten Objekteigenschaften verwenden ein breitenabhängiges Raster statt CSS-Zeitungsspalten. Originale Farb-/Checkboxzeilen und Slider mit Beschriftung links, Wert rechts und Slider darunter bleiben als atomare Controls vollständig sichtbar, ausgerichtet und bedienbar, auch nach Umhängen der Felder. Kein Nullbreiten-Slider, keine Text-/Control-Überlagerung und kein zusätzlicher vertikaler Scrollbereich innerhalb der Objektgruppe.
- **R31** Gruppen sind kontextbezogen: Ohne Auswahl erscheinen keine Objekteigenschaften; bei Mehrfachauswahl bleibt die Checkboxauswahl mit gemeinsamer Ausrichtung statt eines irreführenden Einzelobjektrahmens sichtbar. Leere allgemeine Gruppen werden nicht angeboten. Wechsel zu Look gibt umgehängte Grundfelder wieder frei; Rückkehr zu Elemente stellt den gewählten Objektkontext ohne Datenänderung wieder her. „Ansicht“ heißt im objektbasierten Designer verständlich „Vorschauformat“ und bietet weiterhin die vorhandenen Ausgabevorschauen und Hilfen.
- **R32** Die ausdrücklich freigegebene Zusammenführung ersetzt die doppelte Objektbedienung aus „Position und Größe“ und „Position & Drehung“ durch genau eine Gruppe „Position und Größe“. Dort bearbeiten synchronisierte Zahlenfelder und Regler dieselben tatsächlichen Objektwerte über den vorhandenen Adapter; vorhandene Dreh-/Verschiebe-/Skalieraktionen und der Verhältnis-Schalter gehören ebenfalls in diese Gruppe. Berechnete Maße bleiben schreibgeschützt und erhalten keinen scheinbar editierbaren Regler. Allgemeine Transformations-Grundwerte verbleiben unter Look; keine zweite Positionsgruppe und keine dauerhafte Transformationsleiste außerhalb der geschlossenen Gruppe. Auswahl eines Objekts, auch erneut desselben, schließt die Gruppe.
- **R33** Die visuelle Ersparnismarker-Auswahl gehört vollständig in die bestehende Eigenschaftsgruppe des Markers, nicht als zusätzlicher Inhaltsblock davor. Form, Farbwelt und zugehörige Felder bleiben als atomare Gruppe mit ihren bisherigen Optionen und Änderungsadaptern erhalten. Die durch visuelle Picker ersetzten Selects bleiben technisch erhalten, werden aber nicht zusätzlich angezeigt. Öffnen/Schließen, Form-/Farbwechsel, Undo/Redo und Ansichtswechsel erzeugen keine weiteren Picker oder sichtbare Doppelbedienung.
- **R34** Freigabe „direct-inspector“ für die objektbasierten CMS-Designer: Die Objekteigenschaften folgen automatisch der Einzelwahl, auch über die Checkboxliste. Es gibt weder ein Schließen-X am Objektrahmen noch einen zusätzlichen Eigenschaften-Button zum Wiederöffnen. Die separat aufklappbare „Elemente auswählen“-Liste bleibt neben dem Inspector erreichbar; ein direkter Vorschauklick klappt sie platzsparend zu. Ohne Auswahl bleibt die Liste zunächst geschlossen; ein Hinweis führt zur direkten Vorschauauswahl. Bewusstes Öffnen bleibt möglich. Mehrfachwahl zeigt die Liste mit gemeinsamer Ausrichtung statt eines Einzelobjekt-Inspectors. Auswahl, Reiterwechsel, Daten, History und Speicherwege bleiben erhalten. Die separate Angebotseditor-Navigation wird damit nicht umgestellt.
- **R35** Grafische Flächen werden nicht als Textobjekte behandelt: Im CMS-Inspector erscheinen nur ihre vorhandenen Geometrieeigenschaften, keine allgemeinen Schrift-/Artikeltextfelder. Die vollständigen Schriftfelder bleiben über passende Textobjekte erreichbar. Eindeutige Beschriftung „Grafikfläche n · Artikel m“ unterscheidet mehrere Formen desselben Artikels, ohne Element-IDs, Modell oder Speicherzuordnung zu ändern.
- **R36** Freigabe „design-preset“: In den Getränke-Designvorgaben (Sammelflyer/Kachel, Einzelflyer und beide Waagenformate) erhält jedes bearbeitbare Motivelement eine von der Auswahl getrennte Sichtbarkeitsaktion. Ausgeblendete Elemente fehlen im Motiv und in Druck/PDF, bleiben gekennzeichnet in der Elementliste und lassen sich wieder einblenden. Sie sind nicht auswählbar oder ausrichtbar, ihre Geometrie bleibt erhalten. Der verbindlich gezeichnete Vorratshinweis bleibt unverändert und bietet keine irreführende Ausblendaktion. Die bestehenden Pflichtfeldprüfungen bleiben wirksam. Sichtbarkeit gilt nur für die betreffende Vorgabe und das Ausgabeziel, einschließlich Musterkachel-Vererbung; kein individueller Artikelmodus. Undo/Redo, Vorlagen und ausdrückliches Speichern/Neuladen erhalten den Zustand. Bestehende Aktionen ändern sich nicht ohne ausdrückliches Übernehmen der Standards.
- **R37** Freigabe „approve-local“ für den Alternativentwurf: Sichtbarkeit erhält in den vier Getränke-Designvorgaben einen eigenen Reiter, vollständig getrennt von Auswahl/Mehrfachausrichtung. „Elemente“ heißt im objektbasierten CMS-Workspace „Bearbeiten“; interne Schlüssel und Speicherwege bleiben erhalten. Auch auf schmalen Werkzeugspalten bleiben die Reiter sichtbar; bei Platzmangel scrollt das einzeilige Reiterband horizontal statt einer Bereichsauswahlliste. Die Sichtbarkeitsliste zeigt volle Zeilen mit Elementname, Status und Einblenden-/Ausblenden-Aktion, gegliedert nach Seite und Artikel, ohne eigene begrenzte Scrollbox. Verborgene Elemente stehen nur dort, nicht in der Bearbeitungsauswahl. Umschalten, Vorschau und History dürfen den aktiven Reiter nicht wechseln.
- **R38** Der CMS-Inspector nennt das Objekt genau einmal. Preisfelder stehen in „Vorlage und Form“ bzw. „Farben und Schriftgröße“, andere Objekte erhalten passende semantische Gruppen. Die bestehende geschlossene Geometriegruppe bleibt genau einmal erhalten und steht nach den Gestaltungsgruppen. Allgemeine Startgröße/-versätze bleiben unter Look; kein loser Größenregler oder leeres Preisgruppen-Gerüst steht zwischen Überschriften. Zugehörige Geltungshinweise stehen in ihrer Gruppe. Originalfelder, Optionen, IDs, Picker, Handler und Aktionen bleiben erhalten; keine fachliche Zusammenlegung. Geöffnete/geschlossene Gruppen bleiben bei Wertänderung und Undo/Redo am selben Objekt erhalten. Umsetzung nur lokal; kein neuer Push/Deploy aus dieser Freigabe.
- **R39** Artikelbezogene Grafikflächen bieten eigene, nur für das ausgewählte Element und die jeweilige Designvorgabe geltende Flächenfarbe und Form. Ändern der Grafikfläche 2 oder 3 darf keine andere Fläche und insbesondere nicht Fläche 1 ändern; die unveränderten Flächen behalten ihre Vorgabewerte. Stilabweichungen werden mit dem bestehenden zielgebundenen Elementdatensatz gespeichert und über Undo/Redo, Vorlagen und Speichern/Neuladen erhalten. Flächen erscheinen nicht als Textobjekte. In der Sichtbarkeitsliste fokussiert ein Zeilenklick das zugehörige Motivobjekt mit klarer Vorschau-Markierung, auch wenn es ausgeblendet ist; erneuter Klick hebt den Fokus auf. Ein-/Ausblenden bleibt eine getrennte Aktion. IDs, Geometrie, Auswahl und übrige Speicherwege bleiben erhalten.
- **R40** Die Textobjekte Artikelname, Gebinde, Beschreibung, Pfand und Literpreis erhalten je Objekt und Designvorgabe eine wirksame Schriftgröße von 12–100 px, gespeichert als optionale Abweichung im bestehenden zielgebundenen `adjustments`-Datensatz. Die ausgewählte Textart zeigt nur ihren eigenen Größenregler; fremde Größenregler erscheinen nicht in ihren Eigenschaften. Die vorhandenen allgemeinen Werte `name_size` und `details_size` bleiben als Vorgaben unter „Look“ vollständig erreichbar. Schriftart und Textfarbe bleiben gemeinsame Werte und sind eindeutig mit „Gilt für alle Texte dieser Vorgabe“ gekennzeichnet. Änderung, Vorschau, Undo/Redo, Vorlagen-/Kachelvererbung, Speichern und Neuladen erhalten den Zustand; die API validiert den neuen optionalen Wert streng. Andere Objekt- und Speicherwege bleiben unverändert.
- **R41** Das vom Nutzer freigegebene Mockup überträgt die kontextbezogene Bearbeitung auf die CMS-Angebotsgestaltung für Getränke- und Wochenangebote. Look, Vorlagen, Bearbeiten und Vorschauformat sowie bei unterstütztem Adapter Sichtbarkeit bleiben direkt als Reiter erreichbar. Unter Bearbeiten stehen nur die zum ausgewählten Objekt gehörenden Eigenschaften; Bild/Logo zeigen keine Schrift-, Marker- oder Preisfelder, Flächen keine Textfelder. Allgemeine Vorgaben bleiben unter Look mit erkennbarem Geltungsbereich. Ein Objektname, keine doppelte Schließen-Aktion; Auswahl aufheben bleibt ausdrücklich erreichbar. Objektgestaltung steht vor genau einer zunächst geschlossenen Geometriegruppe; Mehrfachwahl zeigt gemeinsame Aktionen. Originalfelder, Hinzufügen, Ersetzen, Duplizieren, Ebenen, Zurücksetzen, alle Ausgabeziele, Speichern und History bleiben erhalten. Nicht unterstützte Sichtbarkeitsfunktionen werden nicht neu erfunden; der Reiter verwendet ausschließlich bestehende Adapter und wird bei Legacy-Wochenvorlagen ohne Hidden-Unterstützung nicht angeboten.

- **R42** Sichtbarkeitsaktionen verwenden in der gemeinsamen Komponente Lucide-Auge/Auge-durchgestrichen mit eindeutigem zugänglichem Aktionsnamen und Tooltip. Die Liste nutzt entsprechend ihrer tatsächlichen Breite mehrere Spalten; Elementname, Status und gesperrte Preisvorlagenhinweise bleiben lesbar. Keine kleineren Schriften oder Trefferflächen zum Platzgewinn: mindestens 14 px Maus/16 px Touch für wesentliche Labels, 13 px Metadaten und 32/44 px Trefferhöhe.
- **R43** Ein ausgewähltes eigenes Bild, Duplikat oder Ghost lässt sich direkt im sichtbaren Designer-Objektkontext entfernen, ohne erst „Objektaktionen“ zu öffnen. Der Papierkorb verwendet denselben bestehenden Lösch-/Toggleadapter wie die Originalaktion und entfernt ausschließlich das ausgewählte Element. Mehrfachauswahl bietet keine irreführende Einzel-Löschung. Originalbild und sonstige Elemente bleiben erhalten; Rückgängig/Wiederholen und getrennte Speicherwege funktionieren weiter.
- **R44** Stilfamilie und 4/6-Artikelzahl aktualisieren den tatsächlichen Sammelflyer auch nach einer Objektänderung. Bei freier Anordnung fragt der vorhandene Dialog vor dem Neuaufbau ausdrücklich nach; Abbrechen stellt die bisherige Auswahl dar und verändert weder Motiv, Daten noch History. Anwenden ist ein rücknehmbarer Schritt, betrifft nur den Sammelflyer und erhält Artikel sowie andere Ausgabeziele. Farbpaletten aktualisieren ohne Positionsverlust die tatsächlichen Motivfarben. Die 4/6-Auswahl bleibt einschließlich vollständiger Beschriftungen in der verfügbaren Werkzeugbreite; kein abgeschnittener Text und keine auseinandergezogenen Radio-/Labelpaare.
- **R45** Bei Getränkeangeboten erzeugt „Ghost“ in den Objektaktionen eines ausgewählten Produktbilds oder Logos eine transparente Kopie im aktuellen Ausgabeziel, auch bei Homepage/Kiosk und anderen Einzelzielen im Vorlagenmodus. Die Kopie bleibt nach Vorschauaktualisierung und Speichern erhalten, wird ausgewählt und ist über Undo/Redo rücknehmbar. Original, andere Artikel und Ausgabeziele bleiben unverändert. Kein automatischer Schreibzugriff.
- **R46** Entfernen ist ausschließlich für nachweislich hinzugefügte Objekte, Duplikate und Ghosts zulässig. Neu eingefügte/frei kopierte Elemente erhalten eine persistente boolesche Herkunftsmarkierung; Vorlagenelemente und unklar zuordenbare Altobjekte bleiben geschützt (ausdrückliche Nutzerentscheidung). Papierkorb, Objektaktionen und Kontextmenü bieten bei geschützten Objekten kein Löschen; der gemeinsame Änderungsadapter verhindert die Löschung auch bei direkter Auslösung. Ausblenden bleibt über Sichtbarkeit möglich. Die bereits eindeutig gekennzeichneten Wochenplan-Zusatzbilder/-kopien bleiben löschbar.

## 4. Test Cases

- **TC-F1-01** Designer öffnet im neuen Shell-Layout; Controls identisch zur Angebotsgestaltung (Computed-Style-Vergleich).
- **TC-F2-01** Jeder CMS-Zielkontext und jede Unteransicht bleibt erreichbar; aktiver Bereich ist sichtbar und Ansichtswechsel mutiert weder Daten noch Speicherstatus.
- **TC-F3-01** Jede Property-Gruppe lässt sich auf-/zuklappen; Panel scrollt bei Überlauf.
- **TC-F4-01** Gemeinsame Slider-, Farb-, Select-, Checkbox-, Text- und Zahlencontrols zeigen Labels, Einheiten, Werte und Fokuszustand konsistent; jede Eingabe aktualisiert weiterhin ihr zugeordnetes Feld.
- **TC-F4-02** Homepage-Farben nutzen bei mindestens 440 px Werkzeugbreite zwei, ab 720 px drei Spalten, darunter eine. Spaltenwechsel folgt auch dem Splitter bei gleicher Fenstergröße. Ohne aktivierte Verläufe bleiben die fünf Farbfelder samt Abschnittsaktion innerhalb von 300 px Inhaltshöhe; es gibt keine sichtbaren Hexausgaben, abgeschnittenen Labels oder horizontalen Überlauf. Die Farbmuster und Verlaufsschalter behalten mindestens 32 px Maus- bzw. 44 px Touch-Trefferhöhe.
- **TC-F4-03** Alle vier Homepage-Verläufe lassen sich weiterhin aktivieren und deaktivieren; zweite Farbe, Richtung und Farbstopp bleiben beschriftet erreichbar. Eine Änderung wirkt vor dem Speichern auf die lokale Homepage-Vorschau, die isolierte Abschnittsspeicherung erhält alle Verlaufswerte unter `hp_design_config`.
- **TC-F2-02** Die gemeinsamen Bereichssprünge stehen in einer Zeile mit gerahmten Buttons im gemeinsamen kleinen Radius (`--r-s`), nicht als pillenförmige Buttons und ohne Punktmarker. Es gibt keinen ersetzenden Eigenschafts-Select. Alle Akkordeonköpfe bleiben erreichbar; ein Bereichssprung öffnet die zugehörige Eigenschaftsgruppe, ohne andere Kategorien zu verbergen. Tastaturwechsel, Fokus und zugängliche Zuordnung bleiben erhalten; die Navigation speichert und verändert keine Werte.
- **TC-F13-02** Die Homepage-Sichtbarkeitsgruppe nutzt die volle Panelbreite. Ihr Kopf steht oberhalb aller sieben Schalter, nicht daneben. Die Schalter bleiben vollständig beschriftet und erreichen mindestens 32 px Maus-/44 px Touch-Höhe; ab 560 px Werkzeugbreite stehen sie in zwei, ab 900 px in drei Spalten. Auf-/Zuklappen, Vorschau und Abschnittsspeicherung bleiben unverändert.
- **TC-F9-03** Plakat, Einzelflyer und beide Wochenplan-Ziele zeigen keine manuelle Aktualisierungsaktion und keinen Auto-Schalter. Ein Farbinput aktualisiert ohne `change`/Blur die echte Vorschau des aktiven Ziels; Zielwechsel zeigt dessen aktuellen Entwurf. Keine Vorschauänderung löst eine Speicheranfrage aus.
- **TC-F4-04** Gemeinsame Gruppenköpfe und aktive Reiter verwenden die semantischen Schemafarben. Die Farbakzente und ihre Texte erreichen mindestens 4,5:1 in Hell und Dunkel; Kopf, Pfeil, Beschriftungen, Fokus und Auf-/Zuklappen bleiben auf allen vier Zielansichten erreichbar.
- **TC-F4-05** Farbfeld- und Verlaufsschalter-Geometrie wird auf allen vier Zielansichten sowie bei veränderter Splitterbreite gemessen. In umgebrochenen Zeilen weichen Kontrollmitten und Textanfänge höchstens 1 CSS-px voneinander ab; in derselben Zeile stehen die Kontrollmitten vertikal auf gleicher Höhe. Bestehende Spalten-, Kompaktheits-, Trefferflächen-, Preview- und Payloadprüfungen bleiben gültig.
- **TC-F4-06** Preisschild-Panel auf vier Ansichten: alle vorhandenen Eingaben bleiben beim Öffnen erhalten; Rasterspalten passen zu den gemessenen mindestens 220 px Feldbreite. Labels/Werte stehen über dem Slider, ihre Außenkanten fluchten höchstens 1 CSS-px abweichend mit dessen Kanten; keine Ellipsen, unnötigen Wortzerlegungen oder horizontale Überläufe. Schrift mindestens 14 px Maus/16 px Touch. Änderung, Vorschau und Undo behalten ihre bisherige Wirkung.
- **TC-F3-02** Wochenplan-Waage, globale Homepage und die bereits eingebundenen Designer zeigen dieselben Eigenschafts-Akkordeons wie Angebote. Das Öffnen einer Gruppe schließt die zuvor geöffnete; alle anderen Köpfe bleiben sichtbar. Wiederholte Vorschauänderungen öffnen keine manuell geschlossene Gruppe erneut. Feldinventur und isolierte Vorschau-/Speicherprüfungen bleiben grün.
- **TC-F5-01** Ein Klick oder Touch auf ein Motivobjekt in der Vorschau wählt genau dieses Objekt und öffnet direkt dessen passende Eigenschaften. Der Test klickt/tippt das Vorschauobjekt selbst; eine vorherige Auswahl über Checkbox oder Eigenschaften-Schaltfläche genügt nicht als Nachweis. Keine reine Auswahlliste ersetzt die direkte Vorschauauswahl.
- **TC-F5-02** Plakat, Flyer und Getränkedesign: „Stattpreis einstellen“ zeigt nur vorhandene Stattpreis-/Durchstreichungsfelder unter einer eigenen Gruppe. Preisvorlage, Form und Marker bleiben ausgeblendet. Änderung wirkt in der Vorschau und ist rückgängig/wiederholbar, ohne Schreiben. Wechsel Stattpreis → Preisschild → Marker → Stattpreis und Schließen erhalten die vollständige Feldinventur und alle Werte auf vier Ansichten. Das Zurücksetzen einer Untergruppe verändert keine normale Preis- oder Marker-Eigenschaft.
- **TC-F5-03** Bild, Text, Preis, Stattpreis und Marker in Plakat, Flyer, Getränkeflyer/-einzelflyer und beiden Getränkewaagen: Skalieren, Drehen und Verschieben aktualisieren die tatsächlichen Objektwerte im offenen Panel. Property-Eingaben für Position, unterstützte unabhängige Maße, Drehung und vorhandene Skalierung ändern dasselbe Objekt über denselben Adapter; berechnete Maße sind schreibgeschützt erklärt und folgen der Vorschau. Auswahlwechsel, Undo/Redo und Wiederöffnen zeigen den aktuellen Stand. Grundwerte, andere Ausgabeziele und gespeicherte Daten bleiben unverändert. Der Angebotseditor verwendet denselben Block für CMS- und freie Elemente; keine Speicheranfrage durch Synchronisierung.
- **TC-F2-03** Designer-Navigations- und Ansichtsbuttons (einschließlich der Objekt-Navigation nach einem Vorschauklick) verwenden in allen vier Zielansichten höchstens den gemeinsamen kleinen Radius (`--r-s`); keine dieser Schaltflächen hat einen pillenförmigen Radius.
- **TC-F4-07** Kompaktheitsprüfung in allen Designerbereichen und Angebotskontexten auf vier Zielansichten: kurze Objektwerte nutzen ab 272 px Inhaltsbreite mindestens zwei Spalten. Abstand Label/Feld höchstens 8 px, kein aufgeblähter Flexzwischenraum, Zahlenfelder höchstens 140 px breit und mindestens 32 px hoch bei Maus bzw. 44 px bei Touch. Kein zweiter vertikaler Scrollbereich im geöffneten Eigenschaftenrahmen oder regulären Designer-Feldbereich. Auch die Wochenplanbereiche und übrigen Kontexte behalten mindestens eine erreichbare Eingabezeile, sichtbare Speicheraktionen und keinen horizontalen Seitenüberlauf. Raster passen sich auch beim Splitterwechsel an; vollständige Feldinventur und Vorschau-/History-Funktion bleiben erhalten.
- **TC-F6-01** Mehrfachauswahl per Shift+Klick und per Touch-Alternative; Ausrichten wird wie in Angebote über dieselbe aufklappbare „Gemeinsam ausrichten“-Bedienung angeboten, mit gleichen Aktionen und Reihenfolge. Die Checkboxliste bleibt ohne separaten „Mehrfach“-Modus erreichbar. Ausrichten wirkt; kein Einfrieren.
- **TC-F6-02** Kein „Mehrfach“-Button in irgendeinem Objekttyp.
- **TC-F5-04** In sechs Designern zeigt ein direkter Vorschauklick den konkreten Objektnamen sowie eine geschlossene Gruppe „Position und Größe“, keine sofort sichtbaren Geometriefelder und keine Überschrift „Ausgewähltes Element“. Öffnen per Maus/Tastatur macht die sechs verfügbaren Felder erreichbar. Eingabe und Undo/Redo wirken weiter, ohne die Gruppe zu schließen; Auswahlwechsel schließt sie. Auf vier Ansichten und nach Splitterbewegung prüfen.
- **TC-F4-08** Bei Bild und Stattpreis auf allen vier Ansichten sind Farbmuster/Checkbox und Text nebeneinander, Slider mindestens 80 px breit, Beschriftung und Wert über dem Slider ohne Überlappung. Geprüfte Inputs sind per Zeiger/Tastatur bedienbar, ändern den Entwurf und lassen sich rückgängig machen. Feldinventur und Schreibfreiheit bleiben erhalten.
- **TC-F2-04** Objektbasierte Designer zeigen ausschließlich den aktiven Bereich mit korrekt zugeordneten Tab-/Panelrollen und Tastaturnavigation. Elemente enthält keine allgemeinen Stil-/Farb-/Vorlagen-/Werkzeuggruppen; diese bleiben unter Look/Vorlagen/Ansicht erreichbar. Reiterwechsel erhält Auswahl, Feldinventur, Entwurf und History und löst keine Speicherung aus; Mehrfachauswahl und Ausrichtung bleiben bedienbar.
- **TC-F5-05** Nach einer Objektauswahl existiert genau eine geometrische Eigenschaftsgruppe und diese ist geschlossen. Die bisherige zusätzliche Gruppe „Position & Drehung“ und außerhalb liegende Transformationsaktionen erscheinen nicht. Nach Öffnen ändern Regler und Zahlenfeld denselben tatsächlichen Objektwert; Undo/Redo synchronisiert beide. Nach Rückkehr zu Look sind Transformations-Grundwerte wieder am ursprünglichen Speicherpfad erreichbar.
- **TC-F5-06** Plakat, Einzelflyer und Getränkedesign auf vier Ansichten: Form- und Farbwelt-Picker liegen ausschließlich in der Marker-Eigenschaftsgruppe; die zugrunde liegenden Selects sind nicht sichtbar. Alle Selectoptionen bleiben über die Picker erreichbar. Eine Form-/Farbänderung wirkt über die Originalfelder und lässt sich rückgängig machen; Wiederöffnen erhält genau einen Picker je Feld, vollständige Feldinventur und Schreibfreiheit. Auf Desktop schließt die Property-Gruppe auch diese Picker vollständig ein.
- **TC-F5-07** Sechs objektbasierte CMS-Designer auf vier Ansichten: Ohne Auswahl keine automatisch geöffnete Elementliste; bewusstes Öffnen und Checkbox-Einzelwahl zeigen unmittelbar den passenden Inspector, ohne X oder Eigenschaften-Button. Die Elementliste lässt sich unabhängig auf-/zuklappen, ohne den Inspector zu schließen. Eine zweite Checkbox ersetzt ihn durch gemeinsame Ausrichtung, Rückkehr zur Einzelwahl öffnet die passenden Eigenschaften wieder. Direkter Vorschauklick, Wechsel Look/Elemente und vollständiges Abwählen erhalten konsistente Auswahl sowie unveränderte Fachwerte/History und erzeugen keine Schreibanfrage.
- **TC-F5-08** Grafische Flächen in den Getränke-/Einzelflyer-/Waagen-Designern haben eindeutige Labels und eine eigene Zuordnung ohne Schriftfelder. Positionseingabe und Undo verändern weiterhin dieselbe Fläche; die Schriftfelder bleiben über ein Textobjekt erreichbar. Auf vier Zielansichten ohne Speicherung prüfen.
- **TC-F5-09** Vier Getränke-Designvorgaben auf vier Zielansichten: Sichtbarkeit getrennt von Auswahl schalten; verborgenes Element bleibt in Liste, verschwindet aus Motiv/Hitflächen und Auswahl, Wiedereinblenden stellt es wieder her. Undo/Redo und explizites Speichern/Neuladen über isolierte API-Fixtures erhalten Sichtbarkeit und Geometrie; andere Vorgaben bleiben unverändert. Tatsächliche Canvas-Ausgabe vor/nach Ausblenden vergleichen. Rendererfälle prüfen auch separat ausblendbaren Zusatztext und Preisbestandteile mit Preisvorlage; bestehende Pflichtfeldprüfung bleibt erhalten. API akzeptiert nur boolesche Sichtbarkeit und erhält sie in Standard und Veröffentlichung.
- **TC-F5-10** Auf vier Zielansichten und nach Splitterverengung: Navigation bietet getrennte Bearbeitung und Sichtbarkeit als direkt erreichbare Reiter, keine sichtbare Bereichsauswahlliste. Keine Sichtbarkeitsaktionen in der Bearbeitungsliste und keine Auswahlhäkchen im Sichtbarkeitsreiter. Preisobjekt hat genau einen Titel, passende Gestaltungsgruppen und eine geschlossene Geometriegruppe am Ende, keine losen Felder. Farbe, Form und tatsächliche Geometrie bleiben editierbar, synchron und über Undo/Redo erhalten; Gruppen bleiben bewusst geschlossen/geöffnet. Vorhandene Feldinventur ohne Verlust, keine echten Schreibzugriffe.
- **TC-F5-13** Auf allen vier Zielansichten sind Look, Vorlagen, Bearbeiten und Vorschauformat sowie bei vorhandenem Adapter Sichtbarkeit direkt als Tabs erreichbar, auch in schmaler Werkzeugspalte. Einzeilige Navigation mit mindestens 44 px hohen Trefferflächen und mindestens 14 px Schrift (mobil 16 px), vollständige Labels, nur lokaler horizontaler Überlauf. Klick, Pfeiltasten, Home und End aktivieren genau ein zugeordnetes Panel mit korrektem ARIA-Status. Bereichswechsel ändern weder Daten noch History oder Speicherstatus; die bestehende Feldinventur bleibt erhalten.
- **TC-F5-14** CMS-Angebotsgestaltung mit Getränke- und Wochenangeboten auf allen vier Zielansichten: Bild, Artikelname, Preis und vorhandene Fläche auswählen und mehrfach wechseln. Nur passende, untereinander angeordnete Eigenschaftsgruppen und eine geschlossene Geometriegruppe erscheinen, keine duplizierten Objektüberschriften, alten Rest-Werkzeugkästen oder Schließen-Aktionen. Objektregler nutzen mindestens 180 px Breite. Look und Vorlagen bleiben erreichbar und von Objekteigenschaften getrennt. Klick-/Tastaturwechsel behalten Auswahl und Entwurf; eine Objektänderung wirkt nur im bestehenden Geltungsbereich und ist rückgängig/wiederholbar. Unterstützte Sichtbarkeit muss Canvas und Trefferflächen tatsächlich verändern; nicht unterstützte Varianten bieten keinen wirkungslosen Schalter. Ausgabeziele sowie Originalfelder/-aktionen bleiben erhalten; Tests nutzen ausschließlich API-Fixtures.
- **TC-F5-15** Auf vier Zielansichten: Sichtbarkeit zeigt Auge/Auge-durchgestrichen, eindeutige Namen, ausreichende Trefferflächen und vollständige Labels. Bei verbreiterter Werkzeugspalte entstehen mehrere Spalten, bei Verengung passen sie sich ohne Überlauf an. Bestehende Pixel-, Fokus-, History- und Speicherprüfungen bleiben gültig.
- **TC-F5-16** Auf vier Zielansichten: Eigenes Bild, Ghost/Duplikat bzw. weitere Kopie auswählen und unmittelbar über den sichtbaren Objekt-Papierkorb entfernen. Die Canvas-Elemente/Pixels ändern sich, das Original bleibt erhalten. Undo/Redo stellt genau das entfernte Element wieder her/entfernt es erneut; Originalaktionen und Kontextmenü bleiben verfügbar.
- **TC-F5-17** Auf vier Zielansichten Produktbild und Logo eines Getränkeangebots im Homepage-/Kioskziel wählen, Objektaktionen öffnen und Ghost erzeugen. Canvas enthält eine ausgewählte neue Kopie mit 35 % Deckkraft und sichtbarer Pixeländerung; Original und andere Ziele sind unverändert. Vorschauaktualisierung, Undo/Redo und isoliertes Speichern/Neuladen erhalten den jeweiligen Zustand. Andere Einzelziele werden ebenfalls geprüft.
- **TC-F5-18** Standardpreis, Standardbild, Standardlogo und ein unmarkiertes Altobjekt bieten keine Löschaktion; ein direkter Löschaufruf verändert weder Elemente noch History. Sichtbarkeit bleibt wirksam. Hinzugefügter Text, Fläche, Logo, Bild sowie Ghost/Duplikat sind löschbar und bleiben nach Save/Reload korrekt klassifiziert. Backend erhält nur boolesche Herkunftsmarkierungen. Vier Zielansichten und beide Objektadapter prüfen.
- **TC-F9-04** Auf vier Zielansichten: Nach freier Objektänderung Stilfamilie wechseln und den tatsächlichen neuen Aufbau im Canvas prüfen, nicht nur den Radiozustand. Abbrechen erhält Pixel und History; Bestätigen, Undo und Redo stellen den jeweiligen Aufbau wieder her. Wechsel 4/6 verändert tatsächliche Kachelhöhen/Seitenbelegung; andere Ziele bleiben unverändert. Palette ändert Canvas-Pixel ohne Geometrieänderung. Radio, vollständiger Text und Gruppe bleiben nach Splitterverengung ohne Überlappung innerhalb der Feldfläche.
- **TC-F5-11** Auf vier Zielansichten je Grafikfläche Farbe und Form ändern und tatsächliche Canvas-Pixel prüfen: Fläche 2/3 ändert ausschließlich das ausgewählte Objekt; Fläche 1 und alle anderen Objekte bleiben pixelgleich. Der Zustand überlebt Undo/Redo und explizites Speichern/Neuladen, ohne Live-Schreibzugriffe. Flächen erscheinen nicht als Textobjekte. Klick auf eine Zeile in der Sichtbarkeitsliste markiert exakt das entsprechende Objekt in der Vorschau, auch ausgeblendet; erneuter Klick hebt die Markierung auf. Ein-/Ausblenden, Geometrie und Auswahl bleiben getrennt und wirksam.
- **TC-F5-12** Auf vier Zielansichten Artikelname, Gebinde, Beschreibung, Pfand und Literpreis einzeln wählen und nur deren Schriftgröße ändern. Die Canvas-Ausgabe des gewählten Objekts ändert sich, andere Textobjekte bleiben unverändert; Undo/Redo und explizites Speichern/Neuladen erhalten den Wert. Die Eigenschaften enthalten keinen fremden Größenregler; gemeinsame Schriftart/-farbe zeigen den Geltungshinweis. `name_size`/`details_size` bleiben unter Look erreichbar. API akzeptiert Werte 12–100 und lehnt falsche Typen sowie Werte außerhalb des Bereichs ab. Keine Live-Schreibzugriffe.
- **TC-F7-01** Undo/Redo macht dieselbe fachliche Änderung rückgängig/wiederherstellbar und ändert keinen getrennten CMS-Zielzustand.
- **TC-F7-02** Globale Homepage: Farbe ändern, ohne Speichern zurücknehmen/wiederholen, explizit speichern, danach erneut zurücknehmen/wiederholen. Vorschau und Beschriftungen folgen dem Entwurf; Undo/Redo erzeugt keine Schreibanfrage. Erst erneutes Speichern schreibt den zurückgenommenen Wert. Standard-Reset bleibt rückgängig machbar; alle Aktionen bleiben auf vier Ansichten erreichbar.
- **TC-F7-03** Alle übrigen Designer zeigen dieselben History-Aktionen; eine Feldänderung ist vor und nach Speichern rückgängig/wiederherstellbar. Die Wochenplan-Waage bleibt von anderen Designzielen getrennt; Undo/Redo ändert den gespeicherten Stand nicht ohne explizites Speichern. Verwerfen/Laden ist innerhalb der Sitzung selbst rückgängig machbar; ein neuer Schritt nach Undo verwirft den Redo-Zweig. Der Angebotseditor behält Undo/Redo nach seiner separaten Speicherung.
- **TC-F8-01** Zoom, Einpassen und Vollbild funktionieren und verändern weder Daten noch History/Save-Status.
- **TC-F9-01** Vorlagen, Stilfamilien und Farbpaletten behalten alle vorhandenen Optionen; Auswahl aktualisiert die korrekte Vorschau.
- **TC-F9-02** Eine Wochenplan-Templatefarbänderung aktualisiert automatisch die zum aktiven Bereich gehörende Homepage- oder Flyer-Vorschau, ohne zu speichern.
- **TC-F10-01** Die 4/6-Auswahl erscheint nur in passenden Sammelflyer-Kontexten; Waagen-/Einzelziele erhalten ihre bisherige Belegung.
- **TC-F11-01** Speichern/Standard/Zurücksetzen erzeugen über den isolierten Testadapter dieselben fachlichen Payloads wie vorher; der Live-Lese-Modus sendet keine Schreibanfrage.
- **TC-F12-01** Globale Farben und Verlaufseinstellungen wirken auf das richtige Website-/Flyerziel und werden nicht als Motivobjekt-Eigenschaften gespeichert.
- **TC-F13-01** Jeder Homepage-Sektionsschalter wirkt wie bisher und bleibt von anderen Designzielen getrennt.
- **TC-F14-01** Globale Schrift-/Hero-Einstellungen wirken auf die richtige Vorschau und bleiben getrennt von Objekt-Schrift-/Hero-Properties.
- **TC-F15-01** Jeder Vorgabe-Kontext öffnet dieselbe fachliche Zielseite und verwendet unveränderte Ziel-/Speicherpfade.
- **TC-R5-01** Alle vier Viewports (375×667, 768×1024, 1280×800, 686×1095): Hauptarbeitsbereich mindestens 50 % der Fensterhöhe und aktive Feldfläche mindestens 50 % der Werkzeugspaltenhöhe; Entwurfsziel mindestens 80 % auf Desktop und 70 % auf kleinen Ansichten; geteilt ungefähr 60/40, Eingaben mindestens 50 % der verfügbaren Breite; Touch-Ziele mindestens 44×44 CSS-px, Mausziele mindestens 32 px; kein horizontaler Überlauf oder abgeschnittene Controls.
- **TC-R6-01** Bestehende Angebote-Tests grün.
- **TC-R7-01** Vorher-/Nachher-Dataverse-Payloads je Ziel bleiben schema- und wertekompatibel.
- **TC-R8-01** Änderungen und Speichern in einem Ziel (z. B. HP) ändern weder andere Ziele noch Vorlagen/Standards.
- **TC-R9-01** Globale Gruppen wirken auf Homepage-Vorschau; Objektwahl im Flyer verändert keine globalen Werte.
- **TC-R10-01** Jeder bisherige Save-/Reset-/Preset-Pfad ist separat erreichbar und liefert denselben fachlichen Effekt.
- **TC-R11-01** Stilfamilien und 4/6-Auswahl erhalten bestehende Optionen und sind nur bei anwendbaren Zieltypen sichtbar.
- **TC-R13-01** Die Review-Oberfläche verwendet echte gemeinsame Komponenten; besprochene Mockup-Konzepte werden ohne Kopieren seiner DOM-/Style-Patches geprüft.
- **TC-R14-01** Lokaler Designer lädt echte Live-Daten lesend, lässt alle Änderungen im lokalen Entwurf und löst bei Bedienung, Verwerfen oder Speichern keine mutierenden Live-POST/PUT/PATCH/DELETE aus. Die CMS-Anmeldung und die rein lesende POST-Bildabfrage mit `{articles:[...]}` bleiben erlaubt; Bild-Uploads sowie Angebots-Schreibanfragen werden lokal vor der Weiterleitung gesperrt.
- **TC-R15-01** Lokale Live-Anmeldung nutzt bestehende Authentifizierung; keine Secrets/Tokens erscheinen in Quellcode, Browser-Konsole, Logs oder Testartefakten.
- **TC-R16-01** Automatisierte UI-/Speichertests verwenden isolierte Fixtures; Live-Lese-Tests speichern keine Live-Daten lokal und schreiben nicht auf den Live-Dienst.

## 5. Beantwortete Zielbildentscheidungen

- Globale Farben, Sektionen, Schriften und Hero: gemeinsame einklappbare Gruppen, aber klar global und vom Objekt-Inspector getrennt.
- Speichern: je Bereich; Standard speichern, Vorlagen und Zurücksetzen bleiben eigene fachliche Aktionen.
- Stilfamilien: kompakte Auswahl; Artikel-pro-Seite: separate Segment-Auswahl, nur wo anwendbar.
- Reihenfolge: gemeinsame Angebotskomponenten zuerst wiederverwenden; nur belegte Lücken extrahieren/erweitern, danach Verhalten absichern und CMS anbinden.
- Mockup: als Referenz für besprochene Konzepte behalten, aber weder HTML-Patch noch Observer als Codebasis übernehmen. Die Mockup-Dateien liegen nicht im aktuellen `dev`-Branch.

## 6. Noch erforderlicher Abgleich vor Abschluss der Implementierung

- Vollständige Runtime-Prüfung der statischen und dynamischen Feldliste aus [field-matrix.md](./field-matrix.md), einschließlich fehlender Controls nach jedem Mount.
- Feld-zu-Komponente- und Feld-zu-Speicherpfad-Mapping mit Vorschauwirkung, Einheiten, Wertebereichen, Default/Leerwert und Fehlerverhalten. Quellcode-Zuordnung und Ziel-APIs sind in der Matrix ergänzt; für Teilbereiche ist Previewwirkung durch Fixtures gemessen. Die lokale Homepage-Entwurfsvorschau wendet globale Werte an; das bekannte Verhalten der regulären Homepage beim erstmaligen API-Laden von Sichtbarkeit und Farbverläufen bleibt davon getrennt und unverändert. Live-Defaults bleiben offen.
- Gegen `dev` prüfen, ob der bestehende Fallback von einer fehlenden eigenen Vorlage auf den Bereichsstandard fachlich erhalten bleiben soll; nicht stillschweigend ändern.
- Konkrete Vorher/Nachher-Zuordnung für jede Bedienfunktion (inkl. Auswahl, Mehrfachauswahl, Alignment, Undo/Redo, Vorlagen, Zoom, Speichern und Zurücksetzen).
- Vier-Viewport-Prüfung nach `docs/ui-designstandard.md` (375×667, 768×1024, 1280×800, 686×1095) und Touch-/Tastaturäquivalenz.
- Explizite Nutzerfreigabe für jede spätere fachliche Zusammenlegung, Entfernung oder Vereinfachung; der aktuelle Beschluss gibt nur die oben genannten strukturellen Darstellungsentscheidungen frei.
- Lokaler Ausführungsmodus auf Branch `dev` mit Live-Lesezugriff und isolierten Schreibtests; da mehrere aktuelle Handler direkt schreiben können, muss der Adapter/Netzwerkguard produktive Schreibmethoden technisch blockieren.
- Ausführung und Ablage der Implementierung auf einem `dev`-Branch-Worktree; aktuelle Planungsdateien liegen noch im detached Worktree und müssen vor Codearbeiten erhalten/übertragen werden.
