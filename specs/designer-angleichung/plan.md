# Plan: Designer-Angleichung

## Korrektur: Artikel-/Seitenpfeile (TC-H19/H20)

`angebote-editor.js`: vorhandene Artikel-/Seitenhandler weiterverwenden,
Sichtbarkeit und Zahlen aus dem aktuellen Ausgabeziel in
`syncArticleNavigation()` synchronisieren. Keine zweite Timer-Synchronisierung.
Die Handy-Leiste zeigt ausschließlich den passenden Navigationstyp;
Desktop-/Tabletleisten erhalten dieselben Anwendbarkeitsregeln.

`angebote.css`: Handy-Leiste außerhalb der Handy-Ansicht ausblenden;
`hidden` auch bei bestehenden Flex-Regeln beachten. Kompakte Lucide-Pfeile
mit 44-px-Touchzielen und gemeinsamen Farben/Radien verwenden.
`tests/cms-angebote-ablauf.spec.js`: vorhandenen Menütest auf Einzelflyer
ausrichten und die beiden Kontextregressionen auf allen vier Ansichten prüfen.
Keine Artikel-/Seitenfunktion, Fachproperty oder Speicheraktion entfernen.

## Nachtrag: Handy-Scrollen und Look-Auswahl (TC-H01/H02)

Die späte Smartphone-Regel in `angebote.css` setzt den gemeinsamen
Vorschau-Viewport auf `overflow:hidden`. Diese Ursache auf `overflow:auto`
korrigieren; native Touchgesten und bestehende Transformationsgriffe verwenden,
keinen zweiten Drag- oder Datenzustand einführen. Der bestehende Abstand zum
Eigenschaftenblatt macht zusätzlichen Scroll-Leerraum unnötig.
Die vorhandene 4/6-Gridregel erhält auf dem Telefon zwei gleich breite Spalten,
ohne Inputs, Labels oder Handler zu ersetzen. Gezielte Playwright-Prüfungen
in `tests/angebote-flyer.spec.js`; kein Deployment.

Weitere direkte Nutzerkorrekturen: `AngeboteUI.createSheetMode` aus dem
vorhandenen Schalter extrahieren und im CMS-Angebotseditor wiederverwenden.
Aktionsgruppen nehmen im bestehenden Feldraster die volle Zeile ein;
kein Strecken ihrer Buttons. Die 16-px-Regel für grobe Zeiger gilt nur noch
oberhalb der Handybreite. Beschriftungen werden nicht per Zeilen-Clamp gekürzt.
Die bestehenden schmalen Kartenregeln in `angebote.css` auf zwei Aktionszeilen
umstellen und den doppelten App-Innenabstand entfernen. `cms-neu.css` nutzt für
Wochenplan und Übersicht dieselben vorhandenen Schrifttokens; Abstände und
Mindesthöhen gezielt anpassen, ohne Handler oder Navigation zu ersetzen.
TC-H03/H04/H05 in den Angebots-Tests und TC-H06 in den Wochenplan-Tests.

Zuordnungskorrektur: Die Kontext-Option hatte alle gemeinsamen Preisfelder
ausgeschlossen. Ausschließlich originale Wochenflyer erhalten sie wieder
über die bestehende Klassifikation, ausdrücklich als gemeinsame Vorgaben.
Der vorhandene Geometrie-Host nimmt native Breiten-/Höhenfelder und den
bestehenden Proportionsschalter auf. Die Handy-Shell erzwingt die
Auswahlliste nur noch im Mehrfachmodus offen. Keine Auswahlfunktion entfällt.

Höhenkorrektur nach Nutzerfeedback: Beide geöffneten Handy-Blätter nutzen
`min(50dvh, calc(100% - 16px))`. Die zusätzliche 42-%-Grenze und
Abzüge für eine halbe Vorschau entfallen. Nur übergroßer Feldinhalt scrollt;
Kopf, Speicheraktionen und Einklappen bleiben erhalten. TC-H07 prüft
die realen Blattrechtecke und den einfachen Preisbereich auf beiden
Telefonbreiten. Farbregeln gelten für sämtliche Farb-Labels des gemeinsamen
Rasters, auch für originale CMS-Felder ohne die Klasse `an-cfield`.
Konsistenz: Es gibt ein gemeinsames Kachelsystem (grauer Grund, 7 px Radius,
12-px-Text, Buttons 28 px) in `angebote-ui.css`; Objekt-Panel und Seiten-Reiter
verwenden es gleichermaßen. Legacy-Variablen (`--an-ui-*`) werden an der Quelle
überschrieben, nicht pro Control. Bildaktionen (Ghost, Duplikat, „+ Bild“) sind
auf Bild-Objekte beschränkt, weil sie das Produktbild kopieren. Der Scroll-
Platzhalter der Wochenflyer-Vorschau ist eine volle Flex-Zeile unter dem Motiv.
Native Geometriefelder übernehmen dasselbe Dreier-Raster, die 12-px-Labels
und die reversible Inline-Größensynchronisierung. Der native Proportionsschalter
verwendet „Proportionen gesperrt/frei“ und ein Lucide-Link-Icon;
sein bestehender Gesten- und Zustandsmechanismus bleibt unverändert.

Handy-Nachtrag: Reiter umbrechen innerhalb der verfügbaren Blattbreite statt
abgeschnitten zu scrollen. Die redundante Objektauswahl wird bei direkter
Vorschauauswahl verborgen; Eigenschaftskacheln erhalten eine gemeinsame
Mindesthöhe und linksbündige Werte/Farbwähler. TC-H13 und TC-H14 sichern
Reiter-/Auswahlverhalten und die Kachelhöhen ab.

Status: Umsetzung auf `dev`. T001 ist auf Inventur-/Fixture-Ebene abgeschlossen; T002 hat eine gezielte Offline-Baseline, weitere Angebots- und Live-Leseprüfungen sind auf ausdrücklichen Nutzerwunsch zurückgestellt. T003 ist abgeschlossen. T004 hat die CMS-Shell verhaltensneutral extrahiert und den gemeinsamen Tab-/Panel-Host für CMS und Angebotseditor eingeführt. Der Angebotseditor verwendet für seine übergeordnete Aktions-/Schrittstruktur weiterhin `editorWorkspace()`; dieser Shell-Anteil ist noch abzugleichen, ohne Aktionsablauf oder Speicherwege zu ändern.

## Problem und Ziel

Der CMS-Designer und die Angebotsgestaltung teilen zentrale Bearbeitungsmuster. Auf `dev` sind Plakat/Flyer, Wochenplan Homepage/Flyer und HP-Sonderangebote bereits teilweise an `AngeboteDesign` angebunden; globale Homepage-Einstellungen und der Wochenplan-Waageneditor bleiben die größten Legacy-Bereiche. Der vorhandene Mockup-Stand enthält bereits diskutierte Konzepte, ist aber wegen seines nachträglichen DOM-/Style-Patchings keine technische Basis.

Ziel ist die vervollständigte Nutzung eines gemeinsamen, getesteten Arbeitsrahmens mit denselben Bedienelementen und Interaktionen. Vorhandene gemeinsame APIs werden zuerst wiederverwendet; nur belegte Komponentenlücken werden extrahiert oder erweitert. Fachseiten, Zielkontexte, Datenmodelle, Vorschauen und Speicherwege bleiben getrennt. Es wird keine globale Speichern-Aktion eingeführt.

## Architekturprinzip

### Ghost-Erstellung und geschützte Standardobjekte (R45–R46)

- Die bestehende Ghost-/Duplikataktion für freie Angebotsobjekte weiterverwenden;
  Homepage/Kiosk und Einzelziele mit echten Auswahl-/Canvas-Tests reproduzieren.
  Neue Kopien müssen im gewählten Ziel und Inspector erhalten bleiben.
  Reproduktion mit sichtbarem Produktbild erfolgreich; der Nutzer hatte die
  eingeklappte Aktion nur nicht gefunden. Position und Ghost-Verhalten bleiben.
- Neu hinzugefügte Objekte und Kopien mit optionalem booleschem `added: true`
  markieren. Vorlagenobjekte und unmarkierte Altobjekte gelten als geschützt.
  Die API normalisiert und validiert diese Markierung ohne andere Felder zu ändern.
- Ein gemeinsamer Prädikatpfad im Angebotseditor steuert Papierkorb,
  Original-Löschbutton, Kontextmenü und Änderungsadapter. Die Wochenplan-
  Erweiterungen verwenden ihre bereits eindeutigen Ghost-/Kopie-Schlüssel.
  Geschützte Elemente bleiben über die vorhandene Sichtbarkeit ausblendbar.
- Vorher/nachher: Originalobjekt löschbar → geschützt; zusätzliches Objekt,
  Ghost und Duplikat → weiterhin löschbar. Sonstige Aktionen, Datenpfade und
  History bleiben erhalten. TC-F5-17/18 sowie TC-F5-14/16 auf vier Ansichten.

### Korrektur: wirksamer Look und kompakte direkte Bedienung (R42–R44)

- Strukturelle Stil-/Dichteänderungen des freien Sammelflyers über den vorhandenen Bestätigungsdialog und `applyTemplate` anwenden; Abbruch synchronisiert die Controls zurück. Derselbe Dichtepfad bedient Look und Aktionsdaten. Andere Ausgabeziele nicht neu erzeugen; vorhandene History bleibt zuständig.
- Die gemeinsame 4/6-Auswahl bekommt ein eigenes, vom allgemeinen Formularraster getrenntes responsives Layout. Vorhandene Inputs/Labels und ihre Handler bleiben erhalten; bei zu wenig Platz stehen die beiden Optionen untereinander.
- Sichtbarkeitszeilen erhalten ein breitenabhängiges Raster mit semantischen Tokens und ungekürzten Labels. Lucide-Auge und zugängliche Aktionsnamen ersetzen ausschließlich den sichtbaren Aktionstext; Fokus, Status, Sperrhinweise und Toggleadapter bleiben erhalten.
- Direkte Entfernen-Aktion über einen expliziten Callback im gemeinsamen Inspector anbinden, nicht über Auswertung von Menütexten. Native Angebotsobjekte und Legacy-Wochenobjekte liefern jeweils ihren vorhandenen Adapter. Die sichtbare Kontextzeile der Angebotsgestaltung zeigt dieselbe Aktion statt eines versteckten inneren Headers.
- Vorher/nachher: Objektaktionen/ Kontextmenü → weiterhin vorhanden plus direkter Papierkorb; vollständige Sichtbarkeitszeile → kompakte responsive Zeile; Stil-/Dichtevorgabe → bestätigter tatsächlicher Neuaufbau bei freier Anordnung; keine Feld-/Datenentfernung, kein neuer Speicherweg.
- Regressionen prüfen tatsächliche Canvas-Pixel/Elemente und Undo/Redo mit isolierten Daten auf allen vier Zielansichten. Kein Deployment oder Live-Schreibzugriff.

### Nachtrag: freigegebene objektbezogene Angebotsgestaltung (R41)

- `AngeboteDesign.objectProperties()` erhält einen expliziten Adapter für die kontextbezogene Angebotsgestaltung statt einer Kopie des CMS-Inspectors. Originalfelder und Event-Handler bleiben zuständig; geometrische Grundwerte bleiben Look, tatsächliche Geometrie bleibt beim Objekt.
- `angebote-editor.js` ordnet die vorhandenen Look-, Vorlagen-, Auswahl- und Vorschauhosts über den gemeinsamen Tab-/Panel-Host zu. Native Sichtbarkeitsadapter werden wiederverwendet; kein neues Datenmodell und keine neuen API-Felder. Legacy-Wochenvorlagen besitzen keinen Hidden-Adapter und erhalten deshalb keinen wirkungslosen Sichtbarkeitsreiter. Die Tastaturnavigation überspringt nicht angebotene Reiter.
- Vorher/nachher: Look → Look, Vorlagen → Vorlagen, Marker/Schrift/Preisschild/Bild → direkt ausgewähltes Objekt unter Bearbeiten, globale Bilddrehung → Look, tatsächliche Objektdrehung/-maße → Position und Größe, Hinzufügen → Bearbeiten, bestehende Sichtbarkeit → Sichtbarkeit, Zoom/Arbeitsansicht/Ausgabe → bestehende Vorschau-/Exportsteuerung. Alle Zielkontexte und Speicherwege bleiben bestehen.
- `cms-angebote-ablauf.spec.js` deckt die reale CMS-Angebotsgestaltung mit isolierten Fixtures ab; gemeinsame Designer-Tests schützen die bestehenden Inspector-Kontexte.
- Gemeinsame Direkt-Inspector-Stile gelten am Komponentenmerkmal `data-direct-inspector`, auch auf dem Telefon. Gestaltungsgruppen stehen untereinander, Geometrie bleibt geschlossen; Regler nutzen mindestens 180 px. `angebote-ui.css` erhält die neuen Panelhosts bei mobiler Mehrfachwahl.
- Vorher/nachher ergänzend: freie Objektfelder → semantische Objektgruppen, allgemeine Preis-/Schrift-/Bildvorgaben → Look, Artikel-Dropdown → Vorschauformat bei weiterhin erreichbarer Artikel-Navigation, native Hinzufügen-Aktionen → eine gemeinsame Hinzufügen-Zeile. Von Preisvorlagen gesteuerte Preisbestandteile bekommen einen ausdrücklichen Hinweis statt wirkungsloser Sichtbarkeits-/Flächenfelder; vorhandene Preisvorlagen bleiben unter Look.

### Nachtrag: direkte Bereichsreiter auf jeder Breite (TC-F5-13)

- Die bestehende gemeinsame Tab-Komponente und ihre Panel-/Tastaturadapter wiederverwenden. Nur die responsive Darstellung der objektbasierten CMS-Designer ändern; andere Workspace-Navigation bleibt unverändert.
- Vorher/nachher: Look → Look, Vorlagen → Vorlagen, Bearbeiten → Bearbeiten, Sichtbarkeit → Sichtbarkeit, Vorschauformat → Vorschauformat. Kein Feld, Adapter, Bereichsschlüssel oder Speicherweg entfällt. Der synchronisierte alternative Select bleibt verborgen, die vorhandenen Tabs werden auf jeder Breite gezeigt.
- In `angebote.css` das Reiterband einzeilig horizontal scrollbar oberhalb der Felder darstellen, mit gemeinsamen Tokens, lesbarer Schrift und 44-px-Trefferflächen. Kein Überlauf der Werkzeugspalte.
- In `angebote-paletten.spec.js` die bisherige Select-Erwartung ersetzen und direkte Navigation, ARIA, Tastatur, Feldinventur und Schreibfreiheit auf vier Ansichten prüfen.

- **Gemeinsame Präsentations- und Interaktionsbausteine:** `AngeboteDesign` und `AngeboteVorschauEditor` enthalten bereits gemeinsam genutzte Controls, Gruppen-, Vorschau-, Splitter-, Objekt- und Interaktionshelfer. Die CMS-Shell liegt in `AngeboteUI.workspace()`; Design-/Preview-Helfer kommen über einen expliziten Adapter. CMS und Angebotseditor nutzen außerdem `AngeboteUI.tabbedPanels()` für gemeinsame Navigation, Panelzuordnung, ARIA-Status und Tastaturbedienung.
- **Eigene Fachadapter:** Angebote behalten Aktions-/Artikelzustand; CMS-Design behält Homepage-, Wochenplan-, Plakat-/Flyer- und HP-Sonderangebote-Kontexte sowie deren bestehende Dataverse-Schlüssel.
- **Vorschau:** vorhandene Render-/Manipulationslogik und Ziel-Seitenverhältnisse bleiben zuständig. Globale Homepage-Einstellungen erhalten eine passende Homepage-Vorschau; Objekt-Properties erscheinen nur bei einem gewählten Objekt.
- **Kein nachträgliches DOM-Patching:** Arbeitsrahmen und Komponenten werden an der gepflegten Quelle eingebunden. Keine MutationObserver-Kaskade, die Controls versteckt, verschiebt oder mit Inline-Styles überschreibt.
- **Mockup:** bleibt Referenz für besprochene Konzepte (kompakte linke Eingaben, gruppierte Properties, Vorschau rechts, klare Werkzeugnavigation und gemeinsame Controls), nicht Codebasis. Der Mockup-Patch wird nicht kopiert. Die lokale CMS-Oberfläche ist der Review-Einstieg; ein separates Mockup wird nur bei Bedarf direkt mit denselben Komponenten gebaut.
- **Lokaler Entwicklungsablauf:** Quelländerungen erfolgen auf Branch `dev` und werden lokal gestartet. Die lokale Oberfläche lädt Live-Daten ausschließlich lesend; Entwürfe und Save-/Reset-Bedienung bleiben lokal isoliert. Es gibt in dieser Phase weder ein Dev-/CERT-/PROD-Deployment noch Schreibzugriffe auf Live-Daten.
- **Lokaler Live-Proxy:** `node tools/statischer-server.js --cms-live-readonly` erlaubt zusätzlich zu den freigegebenen GET-/HEAD-Abfragen und der CMS-Anmeldung ausschließlich den lesenden POST-Bildlookup auf `/api/werbebilder`: nur `{articles:[...]}`, maximal 20 Artikel und 32 KiB, nur die Kennungen `artikelnummer`, `edeka_nr`, `strichcode`. Upload-Payloads sowie Speichern, Löschen und Veröffentlichen bleiben gesperrt. Offline-Proxytests in `tests/statischer-server.spec.js` prüfen erlaubte Abfragen und ausbleibende Weiterleitung von Schreibanfragen.

### Korrektur: getrennte Reiter und bedienbare Objektgruppen (R28–R32)

- Nutzerfreigabe: Die vier objektbasierten Bereiche werden echte Reiter. `AngeboteUI.tabbedPanels()` unterstützt dies bereits; andere Workspace-Kontexte behalten den bestehenden Bereichssprungmodus.
- Vorher/nachher: Stil/Farben bleiben unter Look; Feinabstimmung und weitere Gestaltung wechseln von der allgemeinen Elementeliste nach Look; eigene Vorlagen bleiben unter Vorlagen; Vorschauwerkzeuge bleiben unter Ansicht. Die Auswahl wird in den Elemente-Panelhost aufgenommen. Die Werkzeuggruppe enthält danach nur den technischen Host und wird ohne redundanten Akkordeonrahmen eingebunden. Kein Feld und keine Aktion entfällt.
- `propertyFields()` erzeugt die gemeinsame native Gruppe „Position und Größe“. Das Element bleibt beim Umhängen atomar; Öffnung nur auf ausdrückliche Bedienung, Schließen bei Auswahlwechsel. Der Objektrahmen nennt das konkrete Objekt und bewahrt die bisherigen Adapter.
- Das CSS-Zweispaltenlayout der Objektfelder durch ein echtes responsives Raster ersetzen. Bestehende Slider-/Farbzeilenregeln auf ihre semantischen Feldcontainer erweitern, statt Input-/Labelpositionen einzeln zu überschreiben.
- Die importierte `angebote-ui.css` an der Quelle berücksichtigen: Sliderzeilen als gemeinsames Grid, vollständig umbrechende Farblabels und lokale 16-px-/44-px-Tokens für mobile Preis-/Objektfelder. Der gemeinsame kleine Reiterradius gilt unabhängig von der Zeigerart.
- Freigegebene Konsolidierung R32: Die separate Positions-Untergruppe entfällt im Objektrahmen. Grundwert-Offsets/-Skalierungen verbleiben unter Look; die tatsächliche Objektgeometrie bekommt gepaarte Zahl-/Reglereingaben mit einem gemeinsamen Änderungsadapter. Vorhandene Transformationsaktionen werden mit Originalnodes in dieselbe Geometriegruppe eingebunden und beim Schließen zurückgeführt. Kein neuer Speicherpfad.
- Bestehende Tests gezielt an die bewusste Gruppenöffnung anpassen. Neue Assertions messen echte Sliderbreiten, Überschneidungen, Farb-/Checkboxachsen, Tabtrennung, unveränderte Feldinventur und Schreibfreiheit auf vier Ansichten. Screenshots mit künstlichen Daten visuell prüfen.
- Marker-Korrektur R33: Im Desktop-Objektrahmen die vorhandene Marker-Feldgruppe samt Pickern und Originalselects atomar statt nur ihrer Labels umhängen. Die bisherige visuelle Ersetzung der Selects bleibt auch im Objektrahmen wirksam; der redundante innere Gruppentitel wird nur dort verborgen. TC-F5-06 ergänzt die bestehende Untergruppenprüfung um Gruppenzuordnung, Optionsabdeckung, Undo/Redo und wiederholtes Öffnen.
- Freigabe R34: In objektbasierten CMS-Workspaces ersetzt ein auswahlgebundener Inspector den manuellen Schließen-/Wiederöffnen-Zyklus. `mountSelection()` behält Checkboxen und Ausrichtung in seiner separat aufklappbaren Liste; Einzelwahl öffnet über den bestehenden `options.properties`-Adapter direkt das Objekt. Der Inspector bleibt unter der Auswahlgruppe im Elemente-Panel; dessen X und der bisherige Eigenschaften-Button werden in diesem Modus nicht erzeugt. Interne Close-/Restore-Vorgänge für Reiter, Mehrfachwahl und History bleiben erhalten. Angebotseditor-Kontexte behalten ihre getrennte Navigation.
- Flächenkorrektur R35: Den bestehenden Vorschautyp `shape` explizit einer eigenen, geometriebasierten Objektgruppe zuordnen statt dem Text-Fallback. Vorherige Schriftfelder bleiben den Textobjekten zugeordnet, keine neuen Flächen-Stilwerte. Die Anzeigebeschriftung erhält einen Flächenzähler pro Artikel und einen expliziten Artikelbezug; Schlüssel und Anpassungen bleiben unverändert.
- Sichtbarkeit R36/R37: Bestehende zielgebundene `adjustments` um optionales boolesches `hidden` erweitern, strikt in der API validieren und über vorhandene Standard-/Vorlagen-/History-Wege erhalten. Eine getrennte gemeinsame Sichtbarkeitskomponente steht im eigenen Workspace-Panel; Auswahlkomponente und Hitflächen erhalten nur sichtbare Elemente. Der Getränke-Designer aktiviert den Adapter. Modell/Renderer berücksichtigen die Einstellung vor der Textgruppierung und Preisvorlagen-Ausnahmen; der feste Vorratshinweis bleibt erhalten. Keine Änderung der separaten Angebotsnavigation oder bestehender Aktionen.
- Freigegebenes Alternativlayout R37/R38: Workspace-Einträge behalten technische Schlüssel, beschriften `elements` als Bearbeiten und ergänzen bei vorhandenem Sichtbarkeitsadapter `visibility`. Bestehende Containerregeln und gemeinsame native Auswahl steuern den schmalen Bereichswechsel. Der CMS-Inspector ordnet Originalfelder in semantische native Akkordeons, Preisfarben/-schrift getrennt von Vorlage/Form; technische Resthüllen werden verborgen. Geometrie folgt danach, Grundwerte bleiben Look. `update()` synchronisiert Vorschau/Listen ohne einen unerwünschten Reiterwechsel. Separate Angebotseditor-Navigation bleibt unverändert.

#### Vorher-/Nachher-Zuordnung R37/R38

| Vorher | Freigegebener lokaler Aufbau | Erhalt |
|---|---|---|
| Auswahlhäkchen und Sichtbarkeitsbuttons gemeinsam | Bearbeiten: reine Auswahl; Sichtbarkeit: Seite/Artikel mit Status und ausgeschriebener Aktion | IDs, Mehrfachauswahl, Ausrichtung, `adjustments.hidden` |
| Vier Bereiche mit engem Reiterband | Vier bzw. fünf Bereiche; beschriftete Auswahl bei schmaler Werkzeugspalte | Technische Bereichsschlüssel, ARIA und Tastaturbedienung |
| Wiederholter Objektname als Gruppentitel | Ein Objektkopf, fachliche Gruppentitel; „Auswahl ändern“ öffnet die Liste | Direkter Motivklick und Checkbox-Alternative |
| Preisvorlage, Form und Farben in einer Objektgruppe | Vorlage und Form / Farben und Schriftgröße | Originalfelder, Optionen, IDs, Picker und Handler |
| Tatsächliche Geometrie vor Gestaltung | Eine geschlossene Gruppe Position und Größe nach Gestaltung | Zahlenfelder, Regler, Seitenverhältnis und Transformationsaktionen |
| Lose Größen-/Versatz-Grundwerte | Weiterhin getrennt unter Look | Ausgangswerte und Speicherzuordnung |
| Marker-Felder mit Legacy-Pickern | Atomare Gruppe Form und Farbwelt | Beide Originalselects, Picker und zugehörige Felder |
| Flächen mit Text-Fallback | Nur vorhandene Flächengeometrie, eindeutige Artikelzuordnung | Objektschlüssel und Anpassungen |
| Globale Flächenfarben/-formen im Flächen-Inspector | Eigenständige `fill`-/`shape`-Overrides je Fläche in den bestehenden `adjustments` | Ausgangswerte, Objekt-ID, Grundgestaltung und übrige Flächen |
| Gemeinsame `name_size`-/`details_size`-Regler im Text-Inspector | Je Textobjekt ein eigener `font_size`-Override; Grundwerte bleiben unter Look | Originalfelder, Standards, Schriftart/-farbe, History und Ziele |
| Telefonblatt auf halbe Fensterhöhe begrenzt | Geöffnete Bearbeitung nutzt den verfügbaren Raum; Blatt und Arbeitsansicht bleiben umschaltbar | Motivinteraktion nach Einklappen, Footer und History |
| Neurendern öffnet automatisch Objektbereich/-gruppe | Aktiver Bereich und bewusst geöffnete/geschlossene Gruppe bleiben erhalten | Undo/Redo, Vorlagen und ausdrückliche Speicherwege |

### Nachtrag: wirksame Textgröße je Motivobjekt (R40)

- `adjustments` erhält einen optionalen, strikt validierten `font_size`-Override (12–100 px). Er wird auf das einzelne Element angewendet, bevor die bestehende Transformation greift; die Textboxhöhe wächst proportional zur gewählten Größe, damit `fitted()` nicht sofort auf den alten Wert zurückschrumpft. Bestehende Skalierung, Höhe, Clamping und Vorlagen-/Kachelvererbung bleiben konsistent.
- Der Preview-Inspector stellt den Regler nur für die auswählbaren Textobjekte name, pack, description, deposit und base bereit. Der Regler liegt in einer eigenen semantischen Akkordeongruppe vor „Position und Größe“ und verwendet denselben Begin/End-/History-/Preview-Adapter.
- Im Objektkontext werden die allgemeinen Größenfelder `name_size` und `details_size` nicht als Eigenschaften des gewählten Objekts umgehängt; sie bleiben unter Look. Gemeinsame Schriftart/Textfarbe bleiben erreichbar und erhalten einen expliziten Geltungshinweis für alle Texte dieser Vorgabe.
- Änderungen im Designer-Modell, in API-Normalisierung und Tests gemeinsam umsetzen. Positive/negative API-Tests, tatsächliche Canvas-Pixelwirkung und Unabhängigkeit der Textobjekte mit isolierten Fixtures prüfen; TC-F5-12 auf vier Zielansichten verifizieren.

### Nachtrag: Flächengestaltung wirklich objektbezogen (R39)

- Die bestehende Inspector-Auswahl darf keine globalen `card_background`-/`price_background`-Felder als scheinbar objektbezogene Flächen-Properties umhängen. Farbe und Form werden als optionale, strikt validierte Werte direkt im bestehenden `adjustments`-Eintrag des ausgewählten `shape`-Elements geführt.
- Der Renderer wendet solche Overrides nach den gemeinsamen Vorlagen-/Preis-Presetwerten an, damit die ausgewählte Fläche auch bei einer Preisvorlage ihre eigenen Werte behält. Ohne Override bleiben die bisherigen Vorgaben unverändert.
- Die direkte Objektgruppe erhält native Farbe-/Formfelder am Preview-Änderungsadapter. Canvas-Pixelvergleiche belegen, dass ausschließlich die gewählte Fläche verändert wird; API-Normalisierung, Undo/Redo und Speichern/Neuladen werden mit isolierten Fixtures geprüft.
- Die Sichtbarkeitslisten-Markierung bleibt unabhängig von Ein-/Ausblenden; Zeilenklick, Tastaturaktivierung und Preview-Fokus werden in TC-F5-11 weiter abgedeckt.

### Nachtrag: kompakte Homepage-Farben (R17)

- Den vorhandenen Farbzeilen-Adapter in `angebote-design.js` für die Homepage-Struktur verwenden: bestehende Inputs und Handler erhalten, Farbmuster mit ihrem Label verbinden und Verlaufsoptionen zuordnen. Kein zusätzlicher DOM-Observer und keine zweite Farbcontrol-Implementierung.
- Die gemeinsame Darstellung in `angebote.css` um ein containerabhängiges Ein-/Zwei-/Dreispaltenraster für Farboptionen ergänzen. Systemschrift, Hausfarben, Abstände und Bedienhöhen stammen weiterhin aus dem vorhandenen Designschema.
- In gemeinsamen Farbzeilen keine zusätzlichen Hexausgaben mehr erzeugen; der native Farbwert bleibt unverändert bearbeitbar. Die vorhandenen Spezialdialoge und Speicheradapter bleiben unverändert.
- `cms-homepage-design.spec.js` um gemessene Kompaktheit, tatsächliche Spaltenwechsel einschließlich Splitter, beschriftete Verlaufsfelder, Previewwirkung und isolierte Save-Payloads erweitern. Alle vier Zielansichten sowie Screenshots mit ausschließlich künstlichen Testdaten prüfen.
- Die Schriftauswahl wird nicht beiläufig erweitert: Die vorhandenen Desktop- und Waagen-Mockups enthalten dieselben vier Familien wie der aktuelle Designer.

### Nachtrag: gemeinsame Reiter und vollständige Homepage-Gruppen (R18)

- `AngeboteUI.tabbedPanels()` kennzeichnet die gemeinsame Navigation. Schnellnavigation und Ansichtsbuttons verwenden den gemeinsamen kleinen Radius statt Capsule-/Pillenrundung; widersprechende Punkt-Raster- und Unterstrichregeln der Designer werden entfernt, nicht durch eine weitere Homepage-Sondergestaltung überlagert.
- Die vorhandene kompakte Werkzeugauswahl bleibt bei Platzmangel zuständig. Vier kurze Reiter passen ab 350 px, fünf ab 560 px und die sechs längeren Wochenplan-Reiter ab 720 px Werkzeugbreite in eine Zeile.
- Die numerisch auf Panel 2 bezogenen Legacy-Rasterregeln auf ihre tatsächlichen Feldgruppen begrenzen: Ein semantisches `details` darf dadurch weder halbiert noch in Überschrift-/Feldspalten zerlegt werden.
- Alle vier migrierten Homepage-Gruppen erhalten gemeinsame Feldcontainer statt der alten CMS-Kartenklasse mit 11,5-px-Zwangsschrift. Sichtbarkeitsschalter nutzen ein breitenabhängiges Raster; lange Slider bleiben über die volle Breite erreichbar.
- Neue isolierte Tests prüfen Reiterform, einzeilige Darstellung oder vollständige Auswahl, Tastatur/ARIA sowie volle Gruppenbreite und mehrspaltige Schalter auf allen vier Zielansichten. Bestehende Preview-, Payload-, Farb- und gemeinsame Designer-Tests bleiben Abnahmekriterien.
- Die Breitenprüfung der echten Beschriftungen ergibt: vier kurze Reiter ab 350 px, fünf ab 560 px, die sechs längeren Wochenplan-Reiter erst ab 720 px Werkzeugbreite. Darunter bleibt die vollständige Auswahl sichtbar. Mobile Fußleisten dürfen umbrechen, damit lange Standard-/Reset-Aktionen erreichbar bleiben.

### Nachtrag: immer automatische Vorschau (R19)

- Aktualisierungsbuttons und Auto-Checkboxen in der gepflegten `cms-klassisch.html` entfernen, danach die CMS-Einstiege mit `tools/build-cms-neu.js` erzeugen.
- Die vorhandenen Input-/Change-Trigger und entprellten Renderpfade in `cms.js` beibehalten, aber nicht mehr an entfernte Checkboxen koppeln. Verwaiste Verweise auf die entfernten Bedienelemente entfernen.
- Die ausdrücklich genehmigte Entfernung nur auf die Designer-Vorschau beziehen; Aktualisieren in anderen CMS-Fachbereichen bleibt unverändert. Renderfehler behalten eine verständliche Rückmeldung.
- Vorhandene Pixel-/Previewtests um alle vier Ziele, reine `input`-Änderungen, fehlende manuelle Steuerelemente und schreibfreie Zielwechsel ergänzen.

### Nachtrag: gezielte Schema-Farbakzente (R20, durch R21 präzisiert)

- Aktive Bereichssprünge mit kontrastierendem Schema-Vordergrund gestalten; Eigenschaftsgruppen wie in der Angebote-Referenz neutral lassen.
- Den vorhandenen gemeinsamen Ziel-/Speicherkontext verwenden, statt dafür eine eigene blaue CMS-Ausprägung einzuführen. Eingaben bleiben neutral; dieselben Regeln gelten für CMS und Angebotseditor.
- Vorhandene Geometrie-/Interaktionstests behalten; Textkontrast der getönten Gruppen und aktiven Reiter in beiden Themes messen und Screenshots aller Zielansichten prüfen.

### Verbindliche Korrektur: Angebote-Akkordeons statt Eigenschaftsauswahl (R21)

- Dieser Nachtrag ersetzt die Eigenschafts-Select-/Tabwechsel-Entscheidung aus R18. Die aktuelle Angebote-Implementierung verwendet `an-desktop-group` mit nativem `details`/`summary`, Gruppeninhalt und Bereichssprüngen. Diese Struktur wird in der gemeinsamen UI-Quelle bereitgestellt, nicht durch einen nachträglichen Mockup-DOM-Patch.
- Die vorhandene CMS-Workspace-Fabrik behält alle numerischen Feldpanel- und fachlichen Workspace-Zuordnungen. Sie stellt die bestehenden Gruppen als Akkordeons dar; die gemeinsame Navigation öffnet und fokussiert Gruppen statt andere Kategorien auszublenden.
- Der Angebotseditor behält seine bestehenden echten Tab-Kontexte. Der gemeinsame Navigationshelfer unterscheidet zugänglich zwischen Tabs und Bereichssprüngen; keine fachlichen Einstiege werden zusammengelegt.
- Homepage-Details werden übernommen statt doppelt verschachtelt. Wochenplan-Waage erhält Farben, Schrift und Werkzeuge als gleichartige Akkordeons. Die Auswahl ist nur Darstellung; Preview-, History- und Speicheradapter bleiben unverändert.
- Tests und UI-Standard werden auf die verbindliche Referenz korrigiert: kein Eigenschafts-Select, sichtbare Köpfe, Ein-Gruppen-Öffnung, Tastatur-/Fokusverhalten, unveränderte Feldwerte und schreibfreie Vorschau. Die vier Viewports und bestehenden Payloadprüfungen bleiben Abnahmekriterien.

### Präzisierung: gemeinsame Control-Achsen (R22)

- Den vorhandenen gemeinsamen Farbzeilenstil verwenden. Verlaufsschalter erhalten dieselbe Kontrollspaltenbreite und denselben Textabstand wie die Farbfelder; Checkboxen darin zentrieren, nicht jedes Feld einzeln verschieben.
- Flexibles Umbrechen sowie Ein-/Zwei-/Dreispaltenraster bleiben erhalten. Die bestehenden 32-/44-px-Trefferhöhen und alle Farb-/Verlaufswerte bleiben unverändert.
- Den bestehenden Homepage-Farbtest um echte Kontrollmitten/Textkanten und eine schmale zweispaltige Splitterposition ergänzen. Screenshots mit isolierten Testdaten auf vier Ansichten prüfen.

### Nachtrag: Mehrfachausrichtung wie Angebote

- Die Angebotsgestaltung ist die verbindliche Referenz für die Mehrfachauswahl: gleiche aufklappbare „Gemeinsam ausrichten“-Bedienung, identische Aktionen/Reihenfolge und Checkboxauswahl als Touch-Alternative.
- Den sichtbaren Mehrfachmodus-Schalter in Auswahlblatt, Objektkopf und Kontextmenü entfernen; Auswahl per Modifiern und Mehrfachausrichtung bleiben vollständig erhalten.
- CMS-Plakat, Flyer und übrige Designer auf vier Zielansichten mit isolierten Fixtures prüfen; keine Live-Schreibzugriffe.

### Nachtrag: Undo/Redo auch nach Speichern (R23)

- `AngeboteDesign.history()` mit denselben kompakten Buttons und Tastaturregeln für globale Homepage, gemeinsamen Designbereich und beide Wochenplan-Waagenprofile anbinden; keine zweite History-Implementierung.
- Homepage-Snapshots auf ihre globalen Felder begrenzen, Waagen-Snapshots je Profil führen und bestehende Modell-/Vorschauadapter zum Wiederherstellen verwenden. Ansichtswechsel sind keine Gestaltungsschritte.
- Initiales Datenladen setzt die jeweilige Baseline. Speichern behält die Historie; späteres Laden/Verwerfen wird aufgezeichnet statt die Historie zu löschen. Die bestehenden 30 Schritte bleiben die Grenze, ohne neue persistente Browser-/Serverdaten.
- Rücknahme von Feldänderungen bleibt ein lokaler Entwurf. Bestehende getrennte Speicheradapter bleiben zuständig; Undo darf keine Speicheranfrage auslösen.
- Bestehende Designer-/Angebots-Fixtures für schreibfreie Rücknahme/Wiederholung vor/nach Speichern, explizite Rückspeicherung, Profiltrennung, Reset/Verwerfen und Redo-Verzweigung erweitern. Vier Ansichten und visuelle Erreichbarkeit erneut prüfen.

### Nachtrag: ausgerichtete Preisschild-Eigenschaften (R24)

- Vorhandene Preisgruppen und alle Feldzuordnungen beibehalten; Feldraster in der gemeinsamen CSS-Quelle auf lesbare Mindestspaltenbreiten begrenzen.
- Den vorhandenen `stackSliderValues()`-Helfer auch auf die CMS-Struktur mit zusätzlichem Wrapper und `span`-Wertanzeige anwenden. Originalfelder, IDs und Eventhandler bleiben erhalten; keine zweite Slider-Implementierung.
- Einheitliche Beschriftungs-/Wertzeile, Slider darunter, normale Zwischenüberschriften und vollständige Farbtexte verwenden. Mehrere Spalten nur nach tatsächlicher Inhaltsbreite; kein neuer visueller Stil.
- Den bestehenden Mehr-Designer-Test um gemessene Preisgruppen-/Slider-Geometrie und Feldinventur ergänzen; Screenshots und bestehende Preis-/Marker-/History-Fälle auf vier Ansichten prüfen.

### Korrektur: eigene Stattpreis-Eigenschaftsgruppe (R25)

- Ursache: Der Objektrahmen verschiebt für alle Preis-Untergruppen das gesamte Preisschild-Panel und ignoriert anschließend die zuvor ausgewählten Untergruppenfelder.
- Die bestehenden Originalfelder und Preisgruppen erhalten. Im geöffneten Stattpreis-/Marker-Rahmen nur die passende Untergruppe anzeigen; beim Wechsel und Schließen die reguläre Sichtbarkeit wiederherstellen.
- Die bestehende Modellklassifikation rückwärtskompatibel um eine detaillierte Untergruppenabfrage ergänzen. Herkunft und Reset verwenden für Stattpreis/Marker diesen engeren Geltungsbereich; normale Preisaktionen behalten ihren Vertrag.
- Bestehende isolierte Fixtures um echte Objektbutton-Bedienung, Feldinventur, Vorschauänderung, Undo/Redo und Gruppenwechsel ergänzen. Reset-Isolation direkt am bestehenden Modell prüfen.

### Korrektur: Vorschau und tatsächliche Objektwerte synchronisieren (R26)

- Reproduziert: 90 Aktionen über sechs Designer und fünf Objekttypen ändern keine angezeigte Property; 87 Aktionen verändern nachweislich Motivpixel. Die Vorschau schreibt in `*_inline` bzw. `layout.adjustments`, während bestehende Felder Grundwerte darstellen.
- Einen gemeinsamen Objektwerte-Block beim vorhandenen Vorschaueditor bereitstellen. Werte ausschließlich aus der aktuellen Auswahl lesen; Eingaben als Deltas über die vorhandenen `change`-/History-Adapter leiten.
- Nur vom Adapter separat unterstützte Breiten/Höhen editieren; aus Schriftgrößen/Skalierung berechnete Maße schreibgeschützt mit Erklärung anzeigen. Keine scheinbar pixelgenaue Eingabe gegen quantisierte Textmaße anbieten.
- Begrenzte Modellobjekte behalten flüchtige Metadaten ihrer ungekürzten Geometrie außerhalb des serialisierten Entwurfs. Absolute Eingaben berücksichtigen diese Geometrie, damit ein an der Motivgrenze geklemmtes Objekt nicht durch unsichtbare Rest-Offsets an der Grenze hängen bleibt.
- Den Block mit den Originalnodes in den bestehenden Objektrahmen verschieben und beim Schließen zurückführen. Vorhandene Grundgestaltungsfelder mit unveränderten Daten-/Eventpfaden darunter erhalten und ihren Geltungsbereich beschriften.
- Für CMS-Standardanpassungen, Modell-Anpassungen und CMS-Aktionsüberschreibungen lediglich die vorhandene Skalierung als Auswahlmetadatum ergänzen. Freie Aktionselemente verwenden dieselbe Komponente mit ihrem bestehenden Edit-Adapter.
- Gemeinsame UI-Tests für alle fünf Objekttypen, direkte Eingaben, Vorschaugesten, Auswahlwechsel, History und unveränderte Grundwerte ergänzen; vier Ansichten prüfen.
- Direkten Klick/Touch auf das Vorschauobjekt selbst in allen sechs Designer-Kontexten prüfen; die Auswahl per Checkbox/Eigenschaften-Schaltfläche ist kein Ersatz für diesen Nachweis.
- Schnellnavigation, Objektbereichsauswahl und Ansichtsbuttons auf den vier Zielansichten gegen den gemeinsamen kleinen Radius messen; keine pillenförmigen Rundungen übernehmen.
- Das gemeinsame Vorschau-Werkzeugmenü an die sichtbare aktive Bühne binden. Wochenaktionen enthalten daneben eine versteckte freie Ersatzbühne; diese darf den Menüeinstieg nicht abfangen.

### Korrektur: Platzsparende gemeinsame Eigenschaftsraster (R27)

- Gemeinsame CMS-/Angebotsraster und Feldzeilen mit isolierten Fixtures messen; auch nicht im Screenshot gezeigte Designer und Objektgruppen einbeziehen.
- Veraltete pauschale Einspalten-/Flexregeln auf ihre ursprünglichen Felder begrenzen. Neue kurze Objektwerte an den bestehenden kompakten, containerabhängigen Rasterregeln ausrichten; keine weitere seitenspezifische Patchschicht.
- Kurze Geometriefelder erhalten mindestens 130 px je Spalte, sodass bereits ab 272 px zwei Spalten möglich sind; längere Grundfelder behalten ihre Mindestbreite.
- Den vorhandenen Feldbereich als einzigen vertikalen Scrollbereich verwenden; die reguläre äußere Einstellungskarte scrollt nicht zusätzlich. Bestehende Sonderbehandlung für sehr flache Ansichten erhalten. Erreichbare Eingaben, Speicheraktionen und Überlauf auch in allen vier Wochenplanbereichen prüfen. Funktions- und Feldmapping unverändert halten.
- Reale Spaltenzahl, Label-/Kontrollabstände, Zahlenfeldbreite und Bedienhöhe auf allen vier Ansichten sowie nach Splitterbewegungen prüfen; betroffene Sync-/History-Fälle mit ausführen.

## Bestandsbefund

- `static-site/cms.js` enthält CMS-Konfiguration, Vorschau, Persistenz und zahlreiche fachliche Handler in einem großen Skript.
- `static-site/cms.html` enthält die CMS-Zielbereiche und viele direkt verdrahtete Felder.
- `static-site/js/angebote-design.js` stellt Controls, Property-Dialoge, Gruppen, Splitter, Vollbild, History, Farbpaletten und `workspace()` bereit. `workspace()` ist intern; `mountCms`, `mountWeek`, `mountHomepage` und der Designstandard-`mount` nutzen ihn für CMS-Designkontexte.
- Der Angebots-Aktionseditor in `static-site/js/angebote-editor.js` baut mit `editorWorkspace()` einen eigenen Shell-/Navigationsrahmen. Er verwendet bereits `AngeboteDesign.controls`, `objectProperties`, `split`, `fullscreen`, `compactHelp`, `expandGroups`, `historyShortcut` und `AngeboteVorschauEditor`; Shell und Aktionsschritte sind aber nicht derselbe Builder wie der CMS-Designstandard.
- `static-site/js/angebote-vorschau-editor.js` stellt die geteilte Vorschauauswahl, Touch-/Mausbearbeitung, Auswahlgruppen, Ausrichtung und Kontextmenü bereit.
- `AngeboteDesign` hängt direkt von `window.AngeboteModel` ab. Gemeinsame Präsentationskomponenten dürfen deshalb keine Modell-/CMS-Schlüssel oder Persistenzziele voraussetzen; die Zieladapter bleiben bei CMS bzw. Angebotseditor.
- Die Code-Inventur erfasste 210 statische `cfg-*`, `hcfg-*` und `hpang-*` Felder; Datenpfade, Preview-Adapter, Defaults und Persistenzziele sind in `specs/designer-angleichung/field-matrix.md` auf Codeebene zugeordnet. Die Runtime-Feldinventur wurde für sechs Mounts ausgeführt, und GF102 prüft deren Soll-`dataKey`-Pfade. Feldweise Previewwirkung und Live-Defaults mit gespeicherten Overrides sind noch nicht vollständig als Tests belegt.
- Die zusätzliche Funktionsprüfung liegt nur im detached Arbeitsstand und basiert auf `origin/main` (`85a3fec1`), nicht auf `dev`. Sie weist u. a. auf einen möglichen Fallback vom fehlenden Vorlagenziel zum Bereichsstandard hin; dieser wird vor jeder Verhaltensänderung gegen `dev` und fachlich geprüft.
- Globale Homepage-Einstellungen verbleiben als Legacy-Controls; Wochenplan-Waage (`wpWaageMount`) hat einen separaten Renderer/Save-Pfad. Diese Bereiche müssen an gemeinsame Komponenten/isolierte Adapter angebunden werden.
- Offline-Baseline: GF102-Feldinventur und Waagenprofil-/Vorschautests bestehen; zwei bestehende Tests nutzen veraltete Tab-Selectoren. Der Mehr-Designer-Layouttest meldet Slider-Überläufe/Clipping auf fünf kleinen bzw. mittleren Viewports in Wochenplan und HP-Sonderangebote; Desktop 1280×800 besteht.
- Der frühere Mockup-HTML-Stand liegt im separaten detached Worktree, nicht im Branch `dev`. Seine Referenz bleibt unangetastet; der Mockup-Patch wird nicht nach `dev` kopiert.
- Branch `dev` ist lokal im neuen Arbeits-Worktree eingerichtet; Spezifikation und Plan liegen dort. Es wurden noch keine Anwendungscodes verändert, keine Live-Daten geladen und nichts deployed.
- Der ursprüngliche detached Worktree enthält bereits fremde bzw. frühere Änderungen an `docs/ui-designstandard.md`, `docs/designstandards/` und weiteren Mockup-Dateien. Diese sind nicht Teil dieses Plans und dürfen nicht zurückgesetzt werden.

## Geplante Arbeitsschritte

### 1. Vollständige Funktions- und Feldinventur

- Zuerst einen sauberen Arbeits-Worktree auf Branch `dev` vorbereiten und aktuelle uncommittete/untracked Dateien erhalten; keine bestehende Nutzeränderung verwerfen.
- Jede CMS-Zielseite und Unteransicht erfassen: Homepage, Wochenplan (Homepage/Flyer/Waagen), HP-Sonderangebote sowie Plakate/Flyer (einschließlich Getränke- und Einzelflyer).
- Für jedes statische und dynamisch erzeugte Feld erfassen: ID/Datenpfad, Beschriftung, Typ, Wertebereich, Einheit, Standard-/Leerwert, Geltungsbereich, Vorschauwirkung, Ziel-/Speicherobjekt, Fehler-/Resetverhalten. Die initiale Code-Matrix ist in `field-matrix.md`; fehlende Controls nach Mount und reale Preview-/Payload-Wirkungen sind noch nachzuweisen. Den älteren Funktionsprüfungsbericht nur als Quelle für gezielte Gegenprüfungen verwenden.
- Funktionen und Auslöser erfassen: Auswahl, Mehrfachauswahl, Alignment, Properties, Vorlagen, Stilfamilien, Farbpaletten/Verläufe, 4/6-Auswahl, Zoom, Einpassen, Vollbild, Undo/Redo, Speichern, Standard, Zurücksetzen und Navigation.
- Für jedes Element eine Vorher/Nachher-Zuordnung und mindestens einen Testfall dokumentieren. Unvollständige Zuordnung blockiert Implementierung.

### 2. Vorhandene Komponenten und Lücken nachweisen

- Tatsächliche gemeinsame APIs und Aufrufstellen von `AngeboteDesign`, `AngeboteVorschauEditor` und `angebote-editor.js` nachweisen; Modell-/CMS-Abhängigkeiten und unterschiedliche Aktionsabläufe getrennt halten.
- Gemeinsame APIs für Arbeitsrahmen, lokale Navigation, Property-Gruppen, Felder/Controls, Status-/Save-Aktionen, Preview-Tools, Splitter, Zoom, Vollbild und Undo/Redo festlegen.
- Komponenten erhalten Daten und Aktionen über Adapter/Callbacks; keine Kenntnis von CMS-Dataverse-Schlüsseln im gemeinsamen UI.
- Scope-Badges/-Texte machen globales Design, Bereichsstandard, Vorlage und konkrete Aktion sichtbar und unterscheidbar.
- Nur Lücken, die nicht mit vorhandenen gemeinsamen APIs geschlossen werden können, für eine Extraktion/Erweiterung vormerken.
- Festlegen, welche Module angepasst oder neu abgeteilt werden; kein unnötiger Framework- oder Bibliothekswechsel.

### 3. Nur belegte Komponentenlücken schließen

- Nur belegte Shell-Lücken zwischen dem internen `AngeboteDesign.workspace()` und `AngeboteEditor.editorWorkspace()` in einer abgestimmten gemeinsamen API schließen. Vorhandene Controls, Objekt-Properties und Vorschauinteraktionen nicht neu implementieren.
- Bestehende CMS-Mounts und Angebotsgestaltung über dieselbe Komponente weiterbetreiben; keine zweite Implementierung parallel belassen.
- Verhalten, API-Verträge und CSS-Tokens unverändert halten; Änderungen mit direkten Vorher-/Nachher-Tests absichern.
- Bestehende Angebote-E2E-Tests müssen vor CMS-Migration grün sein.

### 4. Verbleibende CMS-Legacybereiche schrittweise anbinden

- `static-site/cms.html` auf Einbindung des gemeinsamen Arbeitsrahmens vorbereiten, ohne Fachfelder oder Speicheraktionen zu entfernen.
- `static-site/cms.js` behält Ziel-/Konfigurationsadapter, Preview-Verknüpfungen, Dataverse-Payloads sowie vorhandene Save-/Reset-/Preset-Wirkungen.
- Homepage-Farben, Verläufe, sichtbare Sektionen, globale Schrift und Hero in gemeinsamen einklappbaren Gruppen darstellen; als globale Website-Einstellungen kennzeichnen und nicht im Objekt-Inspector führen.
- Stilfamilien und Vorlagen über gemeinsame kompakte Auswahlbausteine darstellen. Artikelzahl 4/6 als getrennte Auswahl und nur in passenden Sammelflyer-Kontexten anbieten.
- Flyer-Objektbearbeitung bindet dieselbe Vorschauauswahl, Objekteigenschaften, Mehrfachauswahl, Alignment und Controls ein wie die Angebotsgestaltung. Eine Touch-Alternative zur Shift-Auswahl muss Teil des gemeinsamen Bausteins sein. Der sichtbare „Mehrfach“-Knopf wird entfernt; dadurch werden Auswahl-/Alignment-Funktionen nicht stillschweigend entfernt.
- Speicherung bleibt nach Ziel und Bereich getrennt; Status und Fehlermeldungen folgen gemeinsamen UI-Komponenten, die Dataverse-Zielwahl bleibt beim Adapter.

### 5. Besprochene Mockup-Konzepte in der lokalen Anwendung prüfen

- Kompakte linke Eingaben, gruppierte Properties, Vorschau rechts, klare Werkzeugnavigation und gemeinsame Controls anhand der Referenz mit den vorhandenen Komponenten abgleichen.
- Keine Inline-Reparenting-/CSS-/Observer-Patchschicht in die Produktivimplementierung übernehmen. Der Mockup-Stand liegt nicht auf `dev`; eine Kopie ist nicht erforderlich.
- Die lokale CMS-Oberfläche ist die Review-Oberfläche; falls ein eigener Einstieg gebraucht wird, nur als dünne Hülle um echte Komponenten.
- Beim interaktiven lokalen Review echte Live-Daten nur lesend laden; Änderungen und Speichern bleiben in einem lokalen Entwurf. Keine Live-Schreibanfragen absetzen oder als Erfolg vortäuschen.
- Automatisierte Tests verwenden getrennte, isolierte Fixtures/Adapter statt produktiver Daten.
- Die lokale CMS-Anwendung ist die Review-Oberfläche; die Mockup-Dateien dienen nur als Referenz. Das ist weder Produktionsfreigabe noch Remote-Deployment.

### 6. Verifikation und Abnahme

- E2E: bestehende Angebotsfälle, CMS-Kontextwechsel, alle lokalen Save-/Reset-/Vorlagenpfade, Auswahl und Mehrfachausrichtung, Objektgruppen öffnen/schließen/scrollen.
- Daten: Vorher-/Nachher-Payloads für jedes Ziel vergleichen; nach Speichern und Neuladen Werte, Vorschau und getrennte Ziele prüfen.
- Lokaler Live-Lesetest: echte Konfigurationen laden, Änderungen nur als lokalen Entwurf halten, ausgehende POST/PUT/PATCH/DELETE zur Live-API technisch blockieren und nachweisen.
- Stabilität: Mehrfachauswahl wiederholt ausführen und auf Freeze, Observer-Schleifen, doppelte Handler und Konsolenfehler prüfen.
- Responsive: exakt 375×667, 768×1024, 1280×800 und 686×1095 testen; reale Geometrie, mindestens 50 % nutzbare Fensterhöhe und Werkzeugspaltenhöhe, 60/40-Startaufteilung, Eingabespalte mindestens 50 %, Scrollbereiche, Touch-Trefferflächen und Overflow messen. Zusätzlich die Entwurfsziele von 80 % Desktop-/70 % kleine Ansicht bewerten.
- Bekannte Baseline-Probleme als solche nachverfolgen: veraltete Selector für Waagen-„Elemente“ und HP-„Layout“ sowie Slider-/Wertanzeige-Overflow in Wochenplan/HP-Sonderangebote; neue Fehler davon getrennt behandeln.
- Accessibility: Tastaturbedienung, Fokus, Labels, Kontraste, Touch und reduzierte Bewegung kontrollieren.
- Review: lokale CMS-Oberfläche mit Live-Lesezugriff und isolierten lokalen Schreibaktionen visuell/funktional abnehmen lassen; die Mockup-Referenz zur Konzeptprüfung nutzen. In dieser Iterationsphase kein Dev-, CERT- oder PROD-Deployment.

## Vorgesehene Dateien/Komponenten

| Bereich | Betroffene Dateien | Zweck |
|---|---|---|
| Anforderungen | `specs/designer-angleichung/spec.md` | Funktionsmapping, Anforderungen, Testfälle und bestätigte Entscheidungen |
| Gemeinsames UI | `static-site/js/angebote-ui.js`, `static-site/js/angebote-design.js`, `static-site/js/angebote-editor.js`, `static-site/js/angebote-vorschau-editor.js` | CMS-Shell extrahieren und anschließend Angebotseditor anbinden; gemeinsame Präsentation, getrennte Daten-/Aktionsadapter |
| CMS-Struktur | `static-site/cms.html` | Einbindung und semantische Struktur der CMS-Kontexte und Felder |
| CMS-Verhalten | `static-site/cms.js` | Bestehende Fachadapter, Vorschauen, Dataverse-Payloads und getrennte Save-Wege |
| Gemeinsame Darstellung | `static-site/css/dl-design.css`, bestehende angebote-CSS | Tokens und gemeinsame Komponentenstile; kein separater Seitenstil |
| Vorschau/Manipulation | `static-site/js/angebote-vorschau-editor.js` | Bestehende Auswahl-/Manipulationslogik prüfen und wiederverwenden |
| Feldmatrix | `specs/designer-angleichung/field-matrix.md` | Statische und dynamische Controls, bestehende gemeinsame Mounts, Defaults und Save-Pfade |
| Mockup-Referenz | detached Mockup-Arbeitsstand außerhalb von `dev` | Konzepte prüfen; keine Patchdateien nach `dev` kopieren |
| Tests | `tests/angebote-flyer.spec.js`, passende `tests/cms-*.spec.js`, gezielte neue Designer-Spezifikation | Verhaltensparität, Speichern, Responsive, Auswahl und Interaktion belegen |

## Risiken und Schutzmaßnahmen

- **R1: CMS-Monolith und dynamische Controls.** `cms.js` erzeugt/verdrahtet Felder teils dynamisch. Inventar und Datenpfadtests vor dem Umbau; keine reine HTML-Migration.
- **R2: ähnliche Darstellung, unterschiedliche Semantik.** Ein gleich aussehender Save-Button kann andere Ziele haben. Immer durch expliziten Adapter und Zieltext trennen.
- **R3: Angebotsregressionen durch Extraktion.** Zuerst baseline erfassen, dann schrittweise extrahieren und bestehende Angebote-Tests jeweils ausführen.
- **R4: Mockup-Patch verdeckt echte Lücken.** Konzepte nur als Referenz verwenden; Live-Lese-Modus und isolierte Test-Fixtures getrennt behandeln; keine Live-Schreibantworten simulieren. Test auf echte Kontrollwirkung, Payload und Konsolenfehler.
- **R5: Touch/kleine Viewports.** Keine nur tastaturbasierte Mehrfachauswahl; reale Zielgrößen und aktive Eingabefläche je Zielansicht messen.
- **R6: versehentliche Live-Schreibzugriffe.** Lokaler Live-Modus blockiert Schreibmethoden technisch; Save-/Reset-E2E läuft nur über lokale Testadapter/Fixtures.
- **R7: versehentliche Ablösung vom gewünschten Branch.** Vor Beginn einen `dev`-Worktree vorbereiten; detached Planning-Worktree und seine uncommitteten/untracked Dateien unangetastet lassen, bis ihre Übernahme geprüft ist.

## Ausdrücklich nicht Teil dieses Plans

- Zusammenlegung der CMS-Speicheraktionen zu einem globalen „Speichern“.
- Änderung oder Migration von Dataverse-Schemata/Schlüsseln.
- Entfernen, Zusammenlegen oder fachliches Vereinfachen existierender Properties und Funktionen ohne spätere ausdrückliche Einzelgenehmigung.
- Dev-/CERT-/PROD-Deployment in dieser Iterationsphase.
- Schreibzugriffe auf Live-Daten aus lokaler Entwicklung.
