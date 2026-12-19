# Aufgaben

## F55: Standardladen und Revisionsschutz

TC-F55-03 besteht auf allen vier Zielansichten: Standardladen im Einzelflyer
schreibt nicht, zweimaliges Speichern erhält Artikel und die jeweils aktuelle
Revision, eine externe Änderung verhindert anschließend das Überschreiben.
TC-F18-10 für mehrfaches Speichern besteht ebenfalls. Der gemeinsame
Test-Speicherhelper berücksichtigt jetzt den sichtbaren Telefonbutton.

Der zusätzliche Nachtest lief direkt auf der DEV-Seite mit echten Daten:
Alle 35 geladenen Aktionsrevisionen und Artikel-ID-Mengen stimmen mit den
aktuellen Dataverse-Datensätzen überein. Bei „Sonderangebote KW 52/2026“ wurde
im CMS der Einzelflyer „Buttercroissant“ geöffnet, die echte Standardvorlage
geladen und der vorgeschlagene Speicherrequest geprüft. Revision und
Original-IDs stimmen weiterhin mit dem gespeicherten Stand überein;
die echte, rein lesende Bildsuche blieb aktiv.

Die DEV-App verwendet derzeit die Produktionsdaten und den Namespace
`production`. Im ersten Nachtest wurde deshalb ausschließlich der
Angebots-Schreibrequest vor dem Server blockiert.

Nach ausdrücklicher Nutzerfreigabe wurde eine isolierte Testkopie mit neuen
Artikel-IDs und abgelaufenem Zeitraum angelegt. Im echten CMS wurden vor dem
Speichern Artikeltext und Preis geändert, zunächst ungespeichert zur
Einzelflyer-Gestaltung gewechselt und die echte Standardvorlage geladen.
Zwei anschließende UI-Speicherzugriffe antworteten mit HTTP 200. Die geänderten
Artikeldaten blieben gespeichert; die Revision wurde jeweils aktualisiert
und der nächste Zugriff verwendete die neue Revision. Die Testkopie erschien
nicht in der öffentlichen Angebotsliste und wurde anschließend gelöscht.
Alle 35 ursprünglichen Aktionsrevisionen blieben unverändert.

Der gemeldete Konflikt wurde auch mit vorher veränderter Kopie auf Live-DEV
nicht reproduziert; seine ursprüngliche Ursache bleibt ungeklärt.
Keine Änderung am Versionsschutz und kein automatisches Wiederholen
eines fehlgeschlagenen Speicherzugriffs.

## F97: Desktop-Gestaltung

| Aufgabe | Abhaengigkeit | Testfaelle |
| --- | --- | --- |
| Freigegebenes Mockup in bestehende Desktop-Shell integrieren | Freigabe 15.12.2026 | TC-F97-01/02 |
| Objektmenue, globale Ratio und filigrane Griffe integrieren | Shell | TC-F97-03/04 |
| Betroffene Regressionen und echte lokale Browserbedienung abnehmen | Implementierung | TC-F97, TC-F81, TC-F95 |

## F98: Kompakte Artikel und Dialoge

| Aufgabe | Abhaengigkeit | Testfaelle |
| --- | --- | --- |
| Ganze Artikel default geschlossen, Live-Produktname und erhaltene Eingaben | Nutzerkorrektur 15.12.2026 | TC-F98-01/02 |
| Dialogmasse der Uebersicht, zentrierte Bilder und Menuezeilen ohne Pills | Nutzerreferenz 15.12.2026 | TC-F98-03, TC-F90/F91 |
| Ghost nach geoeffneten Bildeigenschaften, Drehung und Bereichswechsel pruefen | Kontextmenue und Speicherweg | TC-F98-04, TC-F74-02/03, TC-F76-04 |
| Fest/Frei fuer Ghost, Duplikat, Kopien und eigene Bilder in allen Renderwegen erhalten | Unabhaengige Breiten-/Hoehenprozente und aktuelle Proportion | TC-F98-05 |
| Eigene Bildkopien ohne Produktbild zeichnen, speichern und serverseitig pruefen | Bild-Snapshot, alle Zielgestaltungen, sichere Inline-Bildquelle | TC-F98-06 |

## F81: Eigenschaften zum Angebotselement

| Aufgabe | Abhaengigkeit | Testfaelle |
| --- | --- | --- |
| Bild-zu-Preis-Wechsel mit langsamen Vorschauklicks reproduzieren | F81-06 Spec/Plan | TC-F81-06 |
| Native Klickaktivierung und Eigenschaften-Untergruppen korrigieren | Reproduktion | TC-F81-06 |
| Auswahl, Ziehen, Historie und Eigenschaften auf Zielansichten abnehmen; Hilfe aktualisieren | Implementierung | TC-F81-03/04/06, TC-F87-04 |
| Rechtsklick-Auswahl und Menue-Verlauf korrigieren; Ausserhalbklick, Escape, Eigenschaften, Ausrichten und Zurueck auf beiden Editorpfaden abnehmen | F81-07/08 Spec/Plan | TC-F81-07/08 |

Abgenommen: 22 gezielte F81-06/07/08-Ausfuehrungen und 42 Regressionen
fuer F81-01..05/F87-04 bestanden auf allen Zielansichten. Echte Touch-Taps,
Pointerabbruch, erhaltene Mehrfachauswahl, Ausrichten, alle Menue-Schliesswege
und anschliessendes regulaeres Zurueck bestehen. Das Telefonblatt erhaelt
seinen eigenen Verlaufseintrag beim Oeffnen der Eigenschaften.
Die Regressionen liefen mit zwei Workern und 120 Sekunden Testbudget,
nachdem einzelne laengere Historie-/Speichertests mit drei Workern am
60-Sekunden-Gesamtlimit abgebrochen waren. Keine fachliche Assertion wurde
abgeschwaecht. Syntaxpruefung und `git diff --check` bestanden.
Diese Eigenschaften-/Kontextmenuekorrektur ist lokal umgesetzt, noch nicht deployed.

## F81: Nachbesserung der Vorschau-Auswahl

| Aufgabe | Abhaengigkeit | Testfaelle |
| --- | --- | --- |
| Additive Griffauswahl und expliziten Mehrfachauswahlmodus im gemeinsamen Editor korrigieren | F81 Spec/Plan Nachbesserung | TC-F81-05, TC-F81-01/02 |
| Auswahlwerkzeuge vor kompakte Checkbox-Chips setzen; Hilfe aktualisieren | F81 Spec/Plan Nachbesserung | TC-F81-05, TC-F81-03/04 |
| Echte Designer-Vorschau samt einseitigem Fusstext und bestehender Historie testen | beide Implementierungsaufgaben | TC-F81-01..05, TC-F84-04 |

Abgenommen: 70 gezielte Ausfuehrungen fuer F81, F84-04, wiederhergestellte
Designer und gespeicherte Getraenkeaktionen bestanden. Nach der Touch-Ergaenzung
bestanden alle 16 finalen F81-01/02/05-Ausfuehrungen, einschliesslich echter
Touch-Gruppenbewegung und 650 ms Ansetzen ohne Menue. TC-F84-04 bestand auch
gegen die Live-Dateien. Syntaxpruefung und `git diff --check` bestanden.
Diese Nachbesserung ist lokal umgesetzt, noch nicht deployed.

## Gemeinsamer Mockup-Umbau F60–F64

| Aufgabe | Umsetzung / Abschlussnachweis | Abhängigkeiten | Testfälle |
| --- | --- | --- | --- |
| GF102 | Datenkey-/Handlerinventur und vollständige Vorher-/Nachher-Übernahme gemäß Plan; keine im Mockup nicht gezeigte Funktion streichen | Spezifikation und Plan F60–F64 | TC-F60-01, TC-F62-03 |
| GF103 | Feldbesitz/Sichtbarkeit reparieren, Einzelregler direkt und vollständigen transaktionalen Preisschilddialog integrieren; sichtbare Griffe kachelrelativ mit getrennten transparenten Touchzielen verkleinern | GF102 | TC-F60-01..04, TC-F19-06 |
| GF104 | Marker-/Farbweltbinding und reproduzierte Originaltextfehler beheben | GF102 | TC-F64-01..02 |
| GF105 | Rückwärtskompatible Familien/Varianten/Paletten, alle Farbrollen und bestätigtes Ersetzen eigener Farben integrieren | GF103, GF104 | TC-F61-01..04 |
| GF106 | Moderne Designbereichsauswahl und sechs vollständige Designerbereiche möglichst 1:1 integrieren | GF103, GF105 | TC-F60-01..03, TC-F63-03 |
| GF107 | Gemeinsame Aktionsbereiche mit denselben Draft-/Bild-/Revisionszuständen integrieren | GF103, GF105 | TC-F62-01..03 |
| GF108 | Mobile Kopfzeile, Daten-/Filterklappe, Liste/Einzelartikel samt Vorheriger/Nächster und Resize/Fokus integrieren | GF107 | TC-F63-01..03 |
| GF109 | Vollständige Funktions-, Daten-/Bild-/Gestaltungsroundtrips und visuelle Referenzabnahme auf Pflichtansichten; Generator-/Syntax-/Diffprüfung; Dokumentation | GF104, GF106, GF108 | TC-F60-01..TC-F64-03, TC-F58-01 |
| GF110 | Erst nach vollständiger Abnahme committen/pushen, PR #15 aktualisieren und Deployment des tatsächlichen Commits schreibfrei verifizieren; keine Produktion | GF109, GF100 | TC-F59-01, TC-F64-03 |

Keine Aufgabe durch reine Mockup-Prüfungen oder vorhandene Controls als
erledigt markieren. GF100/GF101 bleiben bis zu ihren echten Nachweisen offen.

Visuelle Nacharbeit innerhalb GF103/GF105-GF109: zuerst mobile Farbzeilen,
doppelte Hexanzeigen und Panelbesitz reproduzieren; dann gemeinsame Hülle,
alle sechs Werkzeugbereiche, Aktionskarten/Hauptnavigation/Zielselect und
echte Ausgabegruppen vervollständigen. TC-F60-03 und TC-F62-02 prüfen
sichtbare Inhalte statt nur den aktiven Reiter. Funktions- und Sichtabnahme
sind getrennte Abschlussbedingungen.

### Abschlussnachweise der Mockup-Nacharbeit

- Globale Designer-/Palettensuite: **29/29** auf vier Pflichtansichten,
  einschließlich Originalpixeln, Zieltrennung, Dialogtransaktionen,
  Initialvorschau, Vergrößerung und echter Namens-/Lupen-Hitbereiche.
  Die enthaltene Sichtmatrix erzeugt 204 Aufnahmen aller sechs Bereiche
  und verfügbaren Reiter auf sechs Bildschirmgrößen; das sind keine
  204 zusätzlichen bestandenen Tests.
- Desktop-Gesamtregression: **151/156** im Gesamtlauf. Die fünf alten
  UI-Zugriffspfade/Inventurannahmen wurden migriert und anschließend
  vollständig grün nachgeprüft: **12/12** für Desktop und iPad mini.
  Die neue Inventur erlaubt zusätzliche Farbrollen, verlangt aber weiterhin
  jeden ursprünglichen Key und eindeutige Feldkennungen.
- Responsive Aktionskernfälle: **83/84** im Vieransichtenlauf; der eine
  ResizeObserver-Wettlauf im Testhelfer wurde durch Warten auf die sichtbare
  Bedienvariante behoben. Der zugehörige Panel-/Zielvertrag ist danach
  **4/4** grün. Keine Panel- oder Datenassertion entfernt.
- Zusätzliche mobile/Ladentablet-Nachprüfung der migrierten Vorlagen-,
  Preisbild-, Bildnachlade- und Kompaktheitsverträge: **12/12** grün.
  Direkte Plakat-/Flyerwerkzeuge einschließlich Speichern und Undo:
  **8/8** auf vier Ansichten grün.
- Python-Angebots-/API-Verträge: **81/81** grün. CMS-Funktionsabgleich ohne
  Fehlstellen, Generator per Hashvergleich idempotent, JS-Syntax und
  Diff-Hygiene erfolgreich.
- Feldgenaue GF102-Inventur und Aktions-Daten-/Handlermatrix stehen im Plan.
  Originalrenderer, zusätzliche Bestandsfelder, zehn freie Stilfamilien
  und die vier Homepage-Werkzeugreiter bleiben erhalten. Daher können
  vollständige Paletten/Feldlisten auf dem Telefon weiterhin Scrollen
  benötigen; Eingaben, Motiv und Geteilt bleiben ausdrücklich wählbar.

Damit sind die lokalen Integrations- und Abnahmegates GF100/GF102–GF109
nachgewiesen. GF101/GF110 erfordern zusätzlich Commit, Push und die
schreibfreie Prüfung des tatsächlich ausgelieferten PR-Commits.

Reproduzierbare Hauptbefehle:

```text
node tools/test-lauf.js schnell angebote-flyer.spec.js cms-angebote-ablauf.spec.js
node tools/test-lauf.js schnell --alle-ansichten angebote-paletten.spec.js
node tools/test-lauf.js schnell --alle-ansichten cms-angebote-ablauf.spec.js --grep "TC-F42-|TC-F58-|TC-F62-|TC-F63-|TC-F19-|TC-F60-|TC-F61-"
python -m unittest discover -s tests -p "test_angebote*.py"
node tools/pruef-cms-abgleich.js
```

### Ausdrücklich freigegebene Zwischenveröffentlichung

Der Nutzer hat einen Zwischenstand auf PR #15 angefordert. Dieser darf nach
gezielter Prüfung veröffentlicht werden, ohne GF109/GF110 oder die
Gesamtabnahme als abgeschlossen zu markieren. Produktion bleibt unverändert.
Der Stand enthält die gemeinsame Entwurfsbearbeitung, mobile Artikelliste,
Preisschildstruktur, kleinere Vorschaugriffe und die globalen Stil-/Paletten-
Designer. Zum damaligen Zwischenstand waren die Paletten-Clickintegration im Aktionseditor sowie die vollständige
visuelle Referenzabnahme und restlichen F64-Nachweise sind noch offen.
Die Preview verwendet weiterhin echte gemeinsame Dataverse-Angebote; reales
Speichern und Löschen ist kein isolierter Test.

Prüfung dieses eingefrorenen Zwischenstands: 53 Desktop-CMS-/Palettenfälle,
24 gezielte Fälle auf allen vier Ansichten und 50 Python-Angebotsverträge
bestanden. Alle geänderten JavaScriptdateien sind syntaktisch gültig;
CMS-Funktionsabgleich ohne Fehlstellen, Generator per Hashvergleich idempotent
und `git diff --check` erfolgreich. Das ersetzt keine vollständige GF109-Abnahme.

### Integrationsnachweise 18.11.2026

- Parent: TC-F42-01, TC-F62-01 und TC-F63-01 zusammen 16 Fälle auf allen vier
  Pflichtansichten bestanden; gemeinsamer Entwurf/Editor-Bridge und mobile Liste.
- Parent: TC-F62-02 (Speicherkonflikt) auf allen vier Ansichten bestanden;
  kein Überschreiben des fremden Stands und kein Verlust des aktuellen Entwurfs.
- Parent: TC-F19-01/-03/-04 sowie TC-F19-06 auf vier Ansichten bestanden;
  TC-F19-06 enthält echtes adaptives 1280→320-Resize, kleinere sichtbare Griffe
  bei erhaltenen transparenten Maus-/Touch-Treffflächen und Tastaturalternativen.
- Stil-/Palettenagent: 50 Pythonfälle einschließlich aller neun
  CMS-Legacy-/Zusatzfarbroundtrips bestanden. Neun fokussierte Playwrightfälle
  (ein Modell-/Pixelvertrag und zwei UI-Verträge in vier Ansichten) bestanden;
  sechs echte Designer, Palettenbestätigung, Undo/Redo, Speichern/Reload und
  getrennte Wochenplanfarben einschließlich Schwarz/Verläufen.
- Die abschließende Gesamtintegration/visuelle Abnahme und Veröffentlichung
  sind damit ausdrücklich noch nicht als erledigt markiert.

Spec: [spec.md](./spec.md), Plan: [plan.md](./plan.md).
Status wird in den Session-Todos geführt, Abnahme nur anhand der Testfälle.

| ID | Arbeit | Abhängigkeit | Testfälle |
|---|---|---|---|
| GF94 | Kompakte Hülle, adaptive Typografie, Eingabenpriorität, vollständige Navigation und Ansichtswahl integrieren; echte 32-px-Mausaktionen und 44-px-Touchziele ohne Breitenersatz messen | GF86, GF87 | TC-F52-02, TC-F52-04..05 |
| GF95 | Vollständige transaktionale Schrift-/Preisschild-/Bildfenster mit echter mobiler Kachelvorschau und unverändertem Dirty-/Undo-/Redo-Zustand bei Abbruch integrieren | GF94 | TC-F52-01, TC-F54-01 |
| GF96 | Begrenzte Herkunftsbasis, Kontextanzeige, gezieltes Rücksetzen und ausdrücklich bestätigte aktuelle Vorgaben ergänzen | GF95 | TC-F53-01..02 |
| GF97 | Geladenen Dataverse-Revisionsstand serverseitig vergleichen; eindeutige Status-/Konflikt-/Verlassensmeldungen in beiden Speicherwegen anbinden; Standardladen im Einzelflyer und wiederholtes Speichern prüfen | GF94 | TC-F55-01..03 |
| GF98 | Daten-/Rendererprüfung mit getrennten Hinweisen und direkter Auswahl der Fehlerstelle integrieren | GF95, GF96 | TC-F56-01 |
| GF99 | Dataverse-Aktion ohne Write duplizieren und ausgewählte Gestaltungseigenschaften auf ausdrücklich gewählte Kacheln übertragen | GF96 | TC-F57-01..02 |
| GF100 | Funktionsübernahmematrix, F46–F51 und vollständigen Roundtrip beider Arten auf vier Ansichten abnehmen; Anwenderhilfe nachführen | GF92, GF93, GF95, GF96, GF97, GF98, GF99 | TC-F58-01, TC-F46-01..TC-F57-02 |
| GF101 | Geprüften vollständigen Stand normal committen/pushen; PR-Preview-Deployment und schreibfreie Erreichbarkeit verifizieren | GF100 | TC-F59-01 |
| GF89 | Waage auf native Zielgestaltung statt A4-Einzelflyer umstellen und Bearbeitungsgruppen standardmäßig öffnen | GF87 | TC-F47-01..02 |
| GF86 | Gemeinsame kompakte Aktionen, echte Hinweishilfen, kontrastreiche Arbeitsbereiche und zugänglichen Splitter für Standarddesigner integrieren | GF85 | TC-F46-01..02, TC-F46-04 |
| GF87 | Gespeicherte Aktionsvorschau und Angebotserstellung auf denselben Arbeitsrahmen mit ausgelagerten Werkzeugen und rechter Bildfläche übertragen; weitere Design-/Erfassungsseiten prüfen | GF86 | TC-F46-03..04 |
| GF92 | Erste echte Plakatkachel direkt bedienen und Namensgruppe mit Schrift, Größe und Farbe in Originalvorlagen konfigurieren | GF90 | TC-F50-01..02 |
| GF93 | Reiterunabhängiges Vollbild in Designhülle und Angebots-Arbeitsbereichen sichtbar anbieten | GF87 | TC-F51-01 |
| GF91 | Zentrale Preisschildvorgaben einschließlich Rot/Gelb unabhängig von Gesamtvorlage auswählen, austauschen und speichern | GF89 | TC-F49-01..03 |
| GF90 | Zusatztext unter Bezeichnung gruppieren, normalgroß und semibold; alle Ziele sowie Vorschau/Export prüfen | GF89 | TC-F48-01..02 |
| GF88 | Tatsächliche 50-%-Arbeitsflächen, Splitter, Kontraste und Speicher-/Bilderregression auf vier Ansichten abnehmen und Feature-Preview veröffentlichen | GF86, GF87, GF89, GF90, GF91, GF92, GF93, GF100 | TC-F46-01..04, TC-F47-01..02, TC-F48-01..02, TC-F49-01..03, TC-F50-01..02, TC-F51-01 |
| GF85 | Aktionsvorschau-Raster für alle Ausgabeziele rechts anordnen; Desktop-/Tabletzuordnungen und mobilen Bestand mit tatsächlicher Geometrie, Werkzeug- und Speicherregression prüfen; Bedienhilfe aktualisieren | GF83 | TC-F45-01..02, TC-F19-01..04, TC-F31-01..02 |
| GF82 | Feste Designnavigation für alle Reiter, bildreine rechte Vorschau, linke Werkzeuge mit eigenem Aktionsbereich, Einpassen/Zoom/Vollbild und kompakte erreichbare Infohilfen integrieren | GF81 | TC-F43-01..04 |
| GF84 | Direkten Vorschaueditor für Plakat/Einzelflyer mit echten Renderer-Geometrien, getrennten Standardanpassungen und unverändertem explizitem Speichern anbinden | GF82 | TC-F44-01..03 |
| GF83 | Vieransichten-Geometrie und echte Werkzeug-/Speicherregression abnehmen, Generator/Parität und Bedienhilfe prüfen | GF82, GF84 | TC-F43-01..04, TC-F44-01..03, TC-F38-02, TC-F39-01..04, TC-F40-01..03 |
| GF73 | Gemeinsame Designer-Arbeitsfläche mit fünf Werkzeugreitern und verlustfreien CMS-Adaptern integrieren | GF72 | TC-F38-01..02 |
| GF76 | Lokales Undo/Redo in alle Standarddesigner integrieren und Aktionsdesigner-Toolbar vervollständigen; Gesten und getrennte Ausgaben testen | GF73 | TC-F39-01..04 |
| GF77 | Preisbildziffern mit lokal lizenzierter Schmalschrift und engeren Cent originalnäher rendern; Fontbereitschaft und Ausgaben prüfen | GF73 | TC-F38-04 |
| GF78 | Bild-/Preisposition abhängig vom verfügbaren Platz kompakt nebeneinander anordnen; breite und schmale Container prüfen | GF73 | TC-F38-07 |
| GF79 | HP-Sonderangebote auf gemeinsame Arbeitsfläche übertragen, echte Artikel-/Bildvorschau anbinden und zusätzliche Produktbildschatten entfernen | GF76 | TC-F40-01..04 |
| GF80 | Getränkedesigner mit echten Vorschauartikeln und Produktbildern samt Fehler-/Leerzustand ergänzen; Designspeicherung getrennt halten | GF73 | TC-F41-01..03 |
| GF81 | Freigegebenen gemeinsamen Erfassungsdialog mit dauerhaft sichtbaren Werten, Bildmenü und unverdeckter Artikelauswahl integrieren; Bildverträge und vier Viewports abnehmen | GF80 | TC-F42-01..03 |
| GF74 | Einzelflyer-Bildnachladen, Rot/Gelb-Preisbild mit fünf Farben, initial eingeklappte Vorlagen und unabhängiges Vorschau-Scrollen; Reiter-/Speicherregression und Vieransichtenlayout abnehmen; Hilfe und Generator prüfen | GF73 | TC-F38-01..06 |
| GF75 | Änderungen committen, PR aktualisieren und ausschließlich Feature-Preview deployen; live read-only prüfen | GF74, GF76, GF77, GF78, GF79, GF80, GF81 | TC-F38-01..07, TC-F39-01..04, TC-F40-01..04, TC-F41-01..03, TC-F42-01..03, Preview-Smoke |
| GF0 | Feature-Branch/Worktree, main unverändert | keine | Ausgangsstand geprüft |
| GF1 | SDD und konkrete Daten-/Integrationsverträge abschließen | GF0 | F1-F9 Traceability |
| GF2 | Private Dokumente/Bilder, API, Validierung und atomare Freigabe | GF1 | TC-F2-01..03, TC-F4-01..04, TC-F8-01 |
| GF3 | Gemeinsamer Editor, freie Elemente, Vorlagen/Druck; Kiosk/CMS und neuer Reiter im bestehenden Designeditor | GF2 | TC-F1-01..03, TC-F3-01..06, TC-F7-01..03, TC-F9-01..03 |
| GF4 | Gemeinsame Kundenkarten und Original-Flyer mobil/Desktop | GF2, GF3 | TC-F5-01..05, TC-F4-01..03 |
| GF5 | Bestehende Waagenausgabe erweitern, Ablauf und Preview-Schutz | GF2, GF3 | TC-F6-01..05, TC-F8-02 |
| GF6 | Zieltests/Regression auf vier Viewports, Anwenderhilfe | GF4, GF5 | alle lokalen Testfälle |
| GF7 | Branch veröffentlichen, PR-Preview deployen und nachprüfen | GF6 | TC-F8-03, Preview-Smoke |
| GF8 | Gemeinsame Vorschaukacheln, Aufteilungswahl und gruppierte Felder | GF7 | TC-F10-01, TC-F10-02, TC-F10-04 |
| GF9 | Sichtbare Ausgabevorschauen in beiden Editoren integrieren | GF8 | TC-F10-03, TC-F10-04 |
| GF10 | Vier-Viewport-Abnahme, Regression, Anwenderhilfe und Preview aktualisieren | GF8, GF9 | TC-F10-01..04, TC-F8-03 |
| GF11 | F11-Spezifikation: Artikelstamm, Mockup-Layout und Kundenkacheln | GF10 | TC-F11-01..04 |
| GF12 | Artikelstamm-/Bildsuche und private Bildübernahme integrieren | GF11 | TC-F11-01..02 |
| GF13 | Editor 1:1 nach Mockup verdichten, Artikeldialog/Bildpflege ergänzen | GF11, GF12 | TC-F11-02, TC-F11-04 |
| GF14 | Vier unabhängige Ziellayouts im Modell, Validator, Editor und Ausgaben | GF11, GF12 | TC-F11-03 |
| GF15 | API-, Renderer-, Komponenten- und Regressionstests ergänzen; Hilfe aktualisieren | GF13, GF14 | TC-F11-01..04, F2, F3, F4, F5, F7 |
| GF16 | Vier-Viewport-Abnahme und erneute Preview-Verifikation | GF15 | TC-F11-01..04, TC-F8-03 |
| GF17 | CMS-Anmeldung und gespeicherte Serversitzung zusammenführen, Fehler am Hauptlogin behandeln | GF16 | TC-F9-01, TC-F4-01 |
| GF18 | Originalvorlagenliste, freie Layoutfamilien und API-Validierung ergänzen | GF16 | TC-F13-01..02 |
| GF19 | Hochauflösendes Original-Logo als frei bearbeitbares Flyerelement integrieren | GF18 | TC-F13-03 |
| GF20 | Auswahl direkt zugänglich machen, Hilfe aktualisieren und vier Viewports prüfen | GF17, GF18, GF19 | TC-F9-01, TC-F13-01..04 |
| GF21 | Gemeinsame große Vorlagenvorschau mit Doppelklick, Touch/Tastatur, Zoom und Fokus ergänzen; Hilfe und Vier-Viewport-Tests | GF20 | TC-F13-05 |
| GF22 | Artikel direkt bearbeiten, Inline-Zusatzfelder und abgeleitete Werte, Mobil-/Tab-/Speicherregression und Hilfe | GF13 | TC-F11-04..05 |
| GF23 | Automatische EAN-only-Bildübernahme und Nachladen fehlender Entwurfsbilder mit sichtbarem Status korrigieren | GF12 | TC-F11-06 |
| GF24 | GF21–GF23 zusammen in isolierter Feature-Vorschau bereitstellen und ausgelieferte UI prüfen | GF21, GF22, GF23 | TC-F11-04..06, TC-F13-05 |
| GF25 | Kundenangebote ohne Kategorieumschaltung gemeinsam anzeigen, mobil und Desktop prüfen | GF24 | TC-F5-01..05 |
| GF26 | Dezimale Mengen in Liste und Dialog mit Komma anzeigen, verlustfrei speichern und auf vier Viewports prüfen | GF22 | TC-F11-07, TC-F2-01..03 |
| GF27 | Direkte Vorschauwerkzeuge und echten Maus-/Touch-Größenanfasser integrieren und testen | GF14, GF22 | TC-F11-08, TC-F3-04 |
| GF28 | Eigene Produktbilder mit Strichcode zusätzlich nach SharePoint speichern, Fehler sichtbar behandeln und private Vorschaubilder authentifiziert laden | GF23 | TC-F2-04..06 |
| GF29 | Bildregression auf vier Viewports, Hilfe aktualisieren und ausschließlich PR-Preview bereitstellen | GF28 | TC-F2-04..06, TC-F11-02, TC-F11-06 |
| GF30 | Originale CMS-Zeichenfunktionen gemeinsam nutzen, Designsnapshot validieren und Wocheneditor anbinden | GF29 | TC-F14-01..03 |
| GF31 | Gemeinsamen Editor als normalen Kioskinhalt einbetten, Reiter und Entwurf erhalten | GF29 | TC-F14-04 |
| GF32 | Originalrenderer-/Snapshot-/Kioskregression, vier Viewports, Hilfe und Feature-Preview prüfen | GF30, GF31 | TC-F14-01..04 |
| GF33 | Kompakte Zeilenübersicht mit Filtern und Direktaktionen; bestätigtes versionsgeschütztes Löschen | GF29 | TC-F15-01..02 |
| GF34 | Gemeinsame Direktwerkzeuge für CMS-Designvorschau und Original-Wochenvorlagen, gespeicherte Anpassungen, Original-Ersparnismarker und bestätigter Vorschau-Reset | GF30 | TC-F16-01..04 |
| GF35 | Artikelschritt auf volle Breite, kompakte direkt bearbeitbare Zeilen und semantisch farbige Übersichtsknöpfe | GF33, GF34 | TC-F17-01, TC-F17-03 |
| GF36 | Stabile Mehrfachauswahl ohne Treffer-Neuaufbau, gemeinsame Artikelübernahme mit einmaliger Layoutaktualisierung, Hilfe und Vier-Viewport-Tests | GF35 | TC-F17-01..03 |
| GF37 | F18-Datenvertrag/SDD aktualisieren, Dataverse-Schema prüfen und nur ausdrücklich freigegebene optionale Spalten ergänzen; keine Testangebote in Produktion | GF36 | TC-F18-03, TC-F18-06 |
| GF38 | Bestehende Dataverse-API für Art/Getränkedaten und transaktionale Aktions-/Layoutspeicherung erweitern | GF37 | TC-F18-03, TC-F18-06 |
| GF39 | Gemeinsamen CMS-Erfassungsdialog mit direkter Suche/Bildwerkzeugen und Getränke-Kachelwahl 4/6 integrieren | GF37 | TC-F18-01, TC-F18-02 |
| GF40 | Vorschau/Karten-/Einzelflyerbearbeitung und bestehende Renderer in CMS/Kiosk verbinden, Altbestand erhalten | GF38, GF39 | TC-F18-04, TC-F18-05 |
| GF41 | Vier-Viewport-Abnahme, Daten-/Speicherregression und Anwenderhilfe | GF38, GF39, GF40 | TC-F18-01..06 |
| GF42 | Ausschließlich Feature-Preview nach Schema-/Datenisolationsprüfung oder ausdrücklicher Freigabe des gemeinsamen produktiven Bestands bereitstellen; keine produktiven Schreibtests | GF41 | TC-F18-05, TC-F18-06 |
| GF43 | Blockierende Vorlagenabrufe aus Übersicht entfernen, bestehende Bilder nachladen und abgelaufene Bildlinks erneuern | GF41 | TC-F18-07, TC-F18-08 |
| GF44 | Ursprüngliche kompakte CMS-Übersicht/Erfassung mit aufklappbaren Artikeln wiederherstellen, vier Viewports prüfen und nur Feature-Preview aktualisieren | GF43 | TC-F18-07..09 |
| GF45 | Vorschau mit fester Zeichenfläche, seitlichen Werkzeugen und wiederverwendeter Artikelbearbeitung integrieren | GF44 | TC-F19-02, TC-F19-03 |
| GF46 | Auswahl ohne Layoutsprung, echte Direkttransformationen und Drehgriffe für Getränke und Original-Wochenvorlagen ergänzen | GF45 | TC-F19-01, TC-F19-04 |
| GF48 | Stabile Artikelkennungen beim Speichern, deutsche Konfliktmeldungen und zentrierte Meldungsfenster | GF44 | TC-F18-10, TC-F18-11 |
| GF49 | Kopf der Magazinvorlagen (Logo, Titel, Zeitraum) vertikal ausrichten, Titel einzeilig | GF45 | TC-F19-05 |
| GF50 | Drei bildbetonte Standardvorlagen (Bild 50 %) für Sammelflyer, Kachel, Einzelflyer und Waage; Serverfreigabe; CMS-Originalauswahl unverändert | GF49 | TC-F20-01, TC-F20-02 |
| GF51 | Mockups aller Ausgabeziele aus dem echten Renderer erzeugen und zur Abnahme bereitstellen | GF50 | TC-F20-03 |
| GF52 | Drei Preisschild-Vorlagen (Aufteilung der Originalkachel) mit Flag `tag` für alle Ausgabeziele ergänzen | GF50 | TC-F20-04 |
| GF53 | Startseitenkacheln halbfett statt fett zeichnen (Option nur für `paintCards`), CMS-/Flyerausgaben unverändert | GF52 | TC-F21-01 |
| GF47 | Vier-Viewport-Pointer-/Speicherregression und Hilfe aktualisieren; ausschließlich Feature-Preview prüfen und bereitstellen | GF46 | TC-F19-01..04 |
| GF54 | Öffentliche API liefert künftige, nicht abgelaufene Aktionen (Homepage Nächste Woche) | GF53 | TC-F25-01, TC-F25-02 |
| GF55 | Kontraststarke Buttons und Felder im Angebotsbereich | GF54 | TC-F24-01 |
| GF56 | Kompakte Werkzeugspalte der Original-Wochenvorschau mit Feinverschiebung | GF55 | TC-F26-01 |
| GF57 | Ersparnismarker passend zur Textbreite vergrößern | GF56 | TC-F22-01 |
| GF58 | Stil je Ausgabeziel (layout.target_styles) in Modell, UI und API | GF57 | TC-F23-01..03 |
| GF59 | Ghost, Duplikat, Kopien, Eigenes Bild, Drehung und Zurücksetzen in allen Editoren (Original-Renderer liefert Elemente für Auswahl) | GF58 | TC-F27-01, TC-F27-02 |
| GF60 | Kiosk-Reiter „Angebote“ in Quelle und Generator übernehmen | GF59 | TC-S8a, TC-S8c |
| GF61 | Flyer-Aktion nach Mockup A in Wochenleiste integrieren; Mehrfachauswahl, Fokus, Leerzustand und vier Viewports prüfen; Preview bereitstellen | GF60 | TC-F29-01, TC-F29-02 |
| GF62 | „Designstandards übernehmen“ wirkt im gewählten Ausgabeziel auf alle Artikel, mit Zielfeinverschiebungen; Hinweis auf der Designseite; Preview bereitstellen | GF61 | TC-F30-01 |
| GF63 | Gestaltungsmodus: Einstellungen neben der Vorschau (3 Spalten, Reiter bis 1000 px, Handy mit fester Aktionsleiste); Funktionsparität in vier Zielen | GF62 | TC-F31-01, TC-F31-02 |
| GF64 | Reiter Plakat/Einzelflyer im Stil des Getränkeflyers (Quelle cms-klassisch.html, cms-neu.css, Generator, Abgleichwächter); Preview bereitstellen | GF63 | TC-F32-01, TC-F32-02 |
| GF65 | Designstandard-Designer auf erste Musterkachel begrenzen; Änderungen über bestehende Anpassungsschlüssel für alle Rasterplätze synchronisieren; Altstände und Dichtewechsel vereinheitlichen; Hilfe aktualisieren | GF64 | TC-F33-01, TC-F33-02 |
| GF66 | Additive Preisbildvorlage mit hochgestellten Cent, weißer Kontur und gelbem, rot durchgestrichenem Stattpreis in Modell, API und allen Getränkeausgaben ergänzen; Randfälle und UI prüfen | GF65 | TC-F34-01, TC-F34-02 |
| GF67 | Zusätzliche Dekorations-, Farb-, Form-, Verlaufs- und Positionsoptionen für Getränke ergänzen; eigene versionierte Designvorlagen und Verwerfen; Renderer-, UI- und API-Parität gezielt prüfen | GF66 | TC-F35-01, TC-F35-02, TC-F35-03 |
| GF68 | Versionierte umgebungsgetrennte HP-Einstellungen und öffentliche Projektion; bestehende CMS-Controls wirksam anbinden | GF67 | TC-F36-01, TC-F36-04 |
| GF69 | Kompakte Homepage nach Mockup mit gemeinsamer CMS-Vorschau, Originalausgaben erhalten und vier Viewports prüfen | GF68 | TC-F36-02, TC-F36-03 |
| GF70 | Offene responsive F31/F32-Lücken und Generatorquellen schließen; idempotente CMS-Ausgaben erzeugen | GF64, GF68 | TC-F31-01..02, TC-F32-01..02 |
| GF71 | Explizite Testzuordnung, asynchroner lokaler Server, Fehlerbehandlung und gezielte Testbefehle fertigstellen | GF67 | TC-F37-01..02 |
| GF72 | Gezielte Abnahme F31-F37, Hilfe und Regression; Commit/PR #15/Feature-Preview mit read-only Nachweis, kein main-Merge | GF69, GF70, GF71 | TC-F31-01..TC-F37-02, Preview-Smoke |
# Folgeauftrag F65-F69

| Aufgabe | Abhaengigkeit | Testvertrag |
| --- | --- | --- |
| GF111 Herkunft und Standardquellen bereichsbezogen implementieren | F65-Spec/Plan | TC-F65-01..03 |
| GF112 Auswahltexte, Trefferreihenfolge und Scrollfokus beheben | F66-Spec/Plan | TC-F66-01..02, TC-F66-04 |
| GF113 Artikelpfeile und CMS-Workspacebreite korrigieren | F67-Spec/Plan | TC-F67-01..02 |
| GF114 Reine Ausgabe, zieltreuer Einzel-/Sammelauftrag | GF113 | TC-F68-01..03 |
| GF115 A4-Paginierung und echter Modal-PDF-Nachweis | GF114 | TC-F69-01 |
| GF116 Vier Ansichten, Bestandsregression und Bedienhilfe abnehmen | GF111..GF115, GF117..GF118 | TC-F65..F69 |
| GF117 Live-Rendering kontinuierlicher Eingaben erhalten | F66-Spec/Plan | TC-F66-03 |
| GF118 Responsive Fussleiste an Werkzeugbreite anpassen | F66-Spec/Plan | TC-F66-05 |

# Folgeauftrag F70: Motiv zuerst am Telefon

| Aufgabe | Abhaengigkeit | Testvertrag |
| --- | --- | --- |
| GF121 Motivleiste und aufschiebbares Werkzeugblatt im Telefon-Aktionseditor | F70-Spec | TC-F70-01..02 |
| GF122 Artikelsynchronisation Motivleiste/Blatt, Ausgabe-Tab unverändert | GF121 | TC-F70-03 |
| GF123 Schnellleiste (Element, Rückgängig, Verschieben, Größe, Drehen) mit Halten-Wiederholung, Proxy auf vorhandene Werkzeugknöpfe | GF121, F71-Spec | TC-F71-01..02 |
| GF124 Einzeilige Leiste mit „Mehr"; Blatt über vollem Arbeitsbereich, doppelte Artikelnavigation im Blatt entfällt | GF123 | TC-F70-01..03, TC-F71-02 |
| GF125 Reiterleiste oben, feste Hauptleiste (Rückgängig, Wiederholen, Artikel, Speichern, Ansicht), Kontext ins Blatt; „Mehr" entfällt | GF124 | TC-F70-01..03, TC-F71-01..03 |
| GF126 Touch: Antippen wählt, Ziehen scrollt, ✥-Griff verschiebt (beide Editoren) | GF123 | TC-F72-01 |
| GF127 Zurück-Taste: Editor und Blatt als Verlaufsebenen mit Rückfrage | GF125 | TC-F72-02 |
| GF128 Schnellleiste reserviert Scrollraum in der Vorschau (Enden erreichbar, Einpassen neben der Leiste) | GF125 | TC-F71-03 |

# Folgeauftrag F73: Gestaltung am Telefon ohne Reiterleiste

| Aufgabe | Abhaengigkeit | Testvertrag |
| --- | --- | --- |
| GF129 Reiterleiste und „Fertig" entfernen; durchscheinendes Overlay-Blatt Peek/Halb/Voll ohne Motivverkleinerung, Kopf und Zusammenfassung wie Mockup | GF125 | TC-F73-01, TC-F73-05 |
| GF130 Element, Marker und Stil im Blatt; Artikelfelder nur in Artikel/Bilder; Chips Schrift/Preisschild/Bild an vorhandene Eigenschaftenfenster anbinden | GF129 | TC-F73-02, TC-F73-03b, TC-F73-04 |
| GF131 Kontext und Vorlagen ins Blatt statt Ziel-Popup; platzneutraler Zoom; Zurueck-Ebenen erhalten | GF129 | TC-F73-03, TC-F73-05 |
| GF132 Testhelfer showTab/openSheet und TC-F70/F71/F72 auf das neue Blatt umstellen | GF129..GF131 | TC-F70..F73 |

Abgenommen: Globale Designer F65/F66 17/17 und CMS-Aktionseditor F65–F69 (Einzel-/Sammelausgabe, PNG, Navigation, Live) jeweils auf den vier Pflichtansichten grün; API-Provenienz (`test_angebote.py`) grün. Der echte Scrollbalken-Test läuft nur Desktop/iPad (Headless-Einschränkung).

F73-Nachfreigabe lokal geprueft: CMS-Angebotsablauf 173/173 auf Desktop,
Telefon und Laden-Tablet sowie 42/42 Layouttests bei 768x1024.
Objektblatt-Footer und Android-Zurueck zusaetzlich in allen vier Projekten
geprueft. Dies ist kein Live-Deploymentnachweis.

# Folgeauftrag F74: Mobile Aktionsnavigation

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF133 Kartenaktionen einzeilig, Lucide-Symbole und zugängliche Namen; Text nach Kartenbreite | F74-Spec/Plan, Mockup-Freigabe | TC-F74-01 |
| GF134 Erfassungskopf mit aktiver Beschriftung und rechter Daten-/Schließen-Gruppe | GF133 | TC-F74-02, TC-F63-01, TC-F62-02 |
| GF135 Doppelte mobile Zielauswahl aus Gestaltung entfernen, Ausgabeziel erhalten | F74-Nachfreigabe | TC-F74-03, TC-F72-02, TC-F73-03b/05 |
| GF137 Vorlagenauswahl verbreitern und gleich hohen Standardknopf zweizeilig setzen | F74-Nachfreigabe | TC-F74-04 |
| GF136 Vier Zielansichten, Touch und Bestandsregression prüfen; freigegebenen Stand bereitstellen | GF133, GF134, GF135, GF137 | TC-F74-01..04 |

F74 lokal abgenommen: CMS-Angebotsablauf 228/228 auf Desktop, Telefon,
Laden-Tablet und Touch-iPad. Kartenaktionen, aktive Bereichsbeschriftung,
Zielerhalt und Vorlagenzeile bestehen einschließlich Browser-Zurück.
Alle zehn Getränkefelder passen weiterhin ab 360x640 vollständig in den
Arbeitsraum; die Eingabeflächen bleiben mindestens 44 px hoch.
Browser-Zurück emuliert Android-Zurück; kein physisches Androidgerät getestet.
Die Feature-Preview besteht 17/17 fokussierte Abnahmetests mit vollständig
gemockter API; sechs ausgelieferte HTML-/CSS-/JS-Dateien stimmen bytegenau
mit dem Feature-Commit überein. Der Größenwechsel-Test wartet vor dem
Metadaten-Klick auf den mobilen Erfassungsmodus, damit ein ausstehendes
Media-Query-Ereignis den Zustand nicht zwischen Lesen und Klicken umschaltet.
Der iPad-Start mit anschließendem Größenwechsel besteht fünf Wiederholungen.

# Folgeauftrag F75: Scrollbare Live-Vorschau

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF138 Echte Touch-/Live-Pixel-Regressionen mit sechs Artikeln ergänzen | F75-Spec/Plan, bestätigte Abbruchsemantik | TC-F75-01..03 |
| GF139 Telefon-Objektfenster nichtmodal mit unveränderter Transaktion und Hintergrundschutz öffnen | GF138 | TC-F75-02, TC-F73-03b/05 |
| GF140 Kachelzuordnung und Scrollreserve über alle Überlagerungen korrigieren; Presetfelder erhalten | GF138 | TC-F75-01..03 |
| GF142 Ausstehende Live-Aktualisierung nach Abbrechen/Schließen sicher verwerfen | GF139 | TC-F75-04 |
| GF141 Vieransichten- und Bestandsabnahme, Feature-Preview schreibfrei prüfen | GF139, GF140, GF142 | TC-F75-01..04, TC-F70..74 |

F75 lokal abgenommen: CMS-Angebotsablauf 237/237 auf Desktop, Telefon,
Laden-Tablet und Touch-iPad; zusätzlich 14/14 fokussierte Bestandsprüfungen
der gemeinsamen Eigenschaftenfenster einschließlich Feldbesitz und Reset.
Echte Browser-Touchgesten scrollen im Peek, Position-/Marker-/Stilblatt
sowie Schrift-, Preisschild- und Bildfenster, ohne Gestaltung oder
Schreibzahl zu ändern. Pixelvergleiche mit einem sichtbaren zweifarbigen
Testbild belegen Live-Änderung, Abbruch, Übernehmen und Undo/Redo für
beide Aktionsarten; zufällige Papiertextur ist nur in diesem Test deaktiviert.
Die gesamte Elementgruppe des letzten Artikels bleibt über dem Blatt;
Elementauswahl und Artikelnavigation sind synchron, Motivfläche und Zoom
bleiben gleich. Der frühere TC-F71-03-Vertrag „kein Scrollraum bei offenem
Blatt“ ist durch den F75-Nachweis eines unverdeckten unteren Motivrands ersetzt.
Browser-Zurück emuliert Android-Zurück; kein physisches Androidgerät getestet.
Ein gezielt verzögerter Renderauftrag reproduziert den beim Live-Test
aufgedeckten Zugriff nach Schließen vor dem Fix; nach erneuter
Renderauftragsprüfung besteht TC-F75-04 fünf Wiederholungen. Reiter-Prüfhelfer
warten auf den vollständig aufgebauten Arbeitsbereich, statt während dessen
Aufbau einen veralteten Ausgabemodus zu lesen.
Dies ist ein lokaler Abnahmestand, kein Live-Deploymentnachweis.

# Folgeauftrag F76: Verständlicher Angebotsablauf

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF143 Responsives Angebotskarten-Mockup erstellen und visuell für Desktop/Telefon prüfen | F76-Spec/Plan | TC-F76-04 |
| GF144 Produktions-Namespace nach erfolgreichem Main-Deploy setzen und Pflicht-Einstellungen maskiert validieren | GF143 | TC-F76-01 |
| GF145 Save-first-Navigation in derselben Erfassungssitzung und direkten Rückweg zur Übersicht mit Erhalt/Bestätigung des Entwurfs umsetzen | GF143 | TC-F76-02..03 |
| GF146 Angebotskarte gemäß Mockup gruppieren, Vorschau/Ausgabe benennen, Artikeldetails geschlossen aufklappbar machen und alten Feature-Einstieg entfernen; Altbestand erhalten | GF143 | TC-F76-04..05 |
| GF147 API-, Workflow-, Vieransichten- und Bestandsregression abnehmen | GF144..GF146 | TC-F76-01..05 |

Die anschließende Produktionsveröffentlichung ist vom Nutzer freigegeben.
Lokale Browserprüfungen laufen mit einem Worker und gezielten Testfällen;
die Live-Prüfung verändert keine Angebote oder Bilder.

Lokale Abnahme: 44 gezielte Ablaufprüfungen auf den vier Pflichtansichten
bestanden; weitere 17 Desktopfälle decken Bilder, Ausgabe, Speichern,
Bestandsaktionen und Zurück-Navigation ab. Der Kartenfall TC-F76-04 prüft
zusätzlich alle vier Größen mit echten Touchzielen. 85 Python-Angebotsfälle,
JS-Syntax, Workflow-YAML, CMS-Funktionsabgleich und Diff-Prüfung bestanden.
Die Produktionsabnahme folgt nach dem tatsächlichen Deployment.

## F76-Korrektur: Artikel nur nach Aufklappen

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF148 Produkt-/Preisvorschau aus Angebotskarte und Mockup entfernen; CSS/Markup für kompakte, responsive Artikeldetails angleichen und Anwenderdokumentation aktualisieren | Aktualisierte F76-Spec/Plan | TC-F76-04..05 |
| GF149 Verborgene Produkte/Preise, Anzeige nach Aufklappen, erneutes Verbergen und kompaktes Spaltenraster auf allen vier Pflichtansichten seriell prüfen | GF148 | TC-F76-04..05 |

Diese Korrektur enthält keinen erneuten Deploymentauftrag. Vorhandene
Angebotsdaten und die Aktionsfunktionen bleiben unverändert.

Lokale Abnahme GF148/GF149: TC-F76-04..05 bestehen auf mobile, iPad mini,
Desktop und Ladentablet (acht Testläufe, ein Worker). Produkt, Angebots- und
Stattpreis sind anfangs verborgen, nach Aufklappen sichtbar und nach
Zuklappen wieder verborgen. Artikelkacheln sind maximal 360 px breit und
zweispaltig auf breiten Karten, einspaltig auf schmalen Karten. Der Mockup-
Entwurf wurde entsprechend aktualisiert. JS-Syntax und Diff-Prüfung bestehen.

Vier lokale Browserprüfungen bestätigen zusätzlich am Mockup Kachelbreite,
Spaltenwechsel, Auf-/Zuklappen und fehlenden horizontalen Überlauf.

## F76-Korrektur: Bearbeitungsdialog aus CMS-Gestaltung wiederherstellen

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF150 Beim Rückweg aus dem eingebetteten Gestaltungseditor den Artikel-Bearbeitungsdialog wieder modal öffnen und Eingaben erhalten | Aktualisierte F76-Spec/Plan | TC-F76-03, TC-F76-06 |
| GF151 Gespeicherte Aktion auf Angebotsseite, im CMS und Kiosk über Gestaltung → Artikel/Bilder auf allen vier Pflichtansichten prüfen | GF150 | TC-F76-06 |

Der Fehler war auf die eingebettete CMS-Ansicht begrenzt: Nach dem Schließen
des Gestaltung-Editors war der Erfassungsdialog nicht mehr offen. Die
Regression deckt deshalb ausdrücklich eine gespeicherte Aktion im CMS sowie
denselben Rückweg auf der Angebotsseite und im Kiosk ab.
Lokale Abnahme: TC-F76-06 und die verwandten Save-/Rücknavigationstests
bestehen auf Mobile, iPad mini, Desktop und Ladentablet (28 Testläufe, ein
Worker); JavaScript-Syntax und `git diff --check` bestehen.
Erweiterte Abnahme: TC-F76-06 besteht zusätzlich für Angebotsseite, CMS und
Kiosk auf allen vier Pflichtansichten (zwölf gezielte Testläufe, ein Worker).

## F77: Kalenderwoche im vorbelegten Angebotstitel

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF152 Neue Angebotstitel um ISO-Kalenderwoche und Wochenjahr ergänzen und Anwenderdokumentation aktualisieren | F77-Spec/Plan | TC-F77-01..03 |
| GF153 Vorbelegung, Jahresgrenzen, eigene Titel und Kopierregression mit einem Worker auf vier Pflichtansichten prüfen | GF152 | TC-F77-01..03, TC-F57-01 |

Lokale Abnahme GF152/GF153: TC-F77-01..03 und TC-F57-01 bestehen auf
Mobile, iPad mini, Desktop und Ladentablet (36 Testläufe, ein Worker).
Sonder- und Getränkeaktionen sind auf Angebotsseite, im CMS und Kiosk
geprüft; KW 53, ISO-Wochenjahr am Jahreswechsel, Speicherung und eigene
Titel bleiben korrekt. JavaScript-Syntax und `git diff --check` bestehen.

## F78: Textfeldbreite unabhängig von der Schriftgröße

F81:
0. Shift-Auswahl, gemeinsames Ziehen und Undo pruefen; Maus-Langdruck
   unterbinden und doppelte Vorlagenanpassung beheben (TC-F81-01/02).
   Einseitige Ausgabe ohne Seitennummer bei erhaltenen Druckhinweisen
   und korrekter mehrseitiger Nummerierung pruefen (TC-F84-04).
   Lokal abgenommen: TC-F81-01/02/03/04, TC-F84-01..04 und TC-F87.
   Vier TC-DR-F4-Resizefehler sind identisch auf dem unveraenderten
   Remote-Basisstand 3ff21390 reproduziert; nicht durch diese Aenderung verursacht.
1. Optionale Auswahlmenge und Touch-Checkboxen im Vorschaueditor
   integrieren (TC-F81-01).
2. Sechs Ausrichtungen und zwei Verteilungen mit gedrehten Grenzen
   ueber vorhandene Position/Historie anwenden (TC-F81-02).
3. Getraenkestandards aktivieren; Geometrie, Undo/Redo und Roundtrip
   pruefen und Anwenderhilfe aktualisieren (TC-F81-01/02).
4. Gemeinsame Bedienung im Aktionseditor mit Entwurfs-/Zieltrennung
   integrieren und pruefen (TC-F81-03).

Nachpruefung TC-F78-05:
1. Fehler mit Text- und Bildgriff in beiden Getraenkestandards reproduzieren.
2. Gemeinsamen Anpassungsweg korrigieren und Breitenwert validiert erhalten.
3. Griff, Historie und Speichern/Neuladen auf vier Ansichten pruefen.
4. TC-F78-06: Eigenschaften aus der Motivansicht erreichbar machen und
   Schriftart, Groesse, Abbruch und Uebernahme pruefen.
5. TC-F78-07: Elementauswahl zeigt wie im Plakat automatisch Schrift-
   beziehungsweise Elementwerkzeuge; ohne Schreibvorgaenge pruefen.

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF154 Begrenzte Textbreite im Originalrenderer und API-Snapshot ergänzen; Namensanpassungen vor dem Einzelflyer-Zeichnen auflösen | F78-Spec/Plan | TC-F78-02, TC-F78-04 |
| GF155 Textbreiten-Griff und numerische Eingabe mit vorhandener Historie, Artikel-/Zieltrennung und Reset verbinden; Anwenderhilfe aktualisieren | GF154 | TC-F78-01, TC-F78-03 |
| GF156 Regression vor der Korrektur reproduzieren und gezielte UI-/API-Verträge einschließlich Speicherrücklauf auf vier Ansichten abnehmen | GF154, GF155 | TC-F78-01..04 |

GF154–GF156 sind lokal abgeschlossen. TC-F78-02 scheiterte vor der
Korrektur an der unveränderten Textbreite (294 statt 147). Danach bestehen
alle neun F78-Playwright-Läufe: je zwei UI-Verträge auf Mobile, iPad mini,
Desktop und Ladentablet sowie ein ansichtsunabhängiger Renderer-/Exportvertrag.
Der Telefon-Griff wird in der unterstützten Motivansicht bedient; das
Ladentablet verwendet echte Touch-Ereignisse. Gedrehte Bedienung,
numerische Breite, Undo/Redo, Speichern/Neuladen und Reset sind geprüft.

Zusätzlich bestehen sieben gezielte Desktop-Regressionsfälle für
Bild-/Preisgriffe, Namensformatierung, Vorlagenvererbung und Bereichswechsel
sowie alle 55 Tests in `test_angebote.py`, einschließlich der Grenzen und
Speicherrückläufe für Textbreiten. CMS-Funktionsabgleich, JavaScript-Syntax
und `git diff --check` bestehen. Dieser Nachweis bezieht sich auf den
damaligen lokalen Arbeitsstand.

```text
node tools\test-lauf.js schnell --alle-ansichten angebote-flyer.spec.js angebote-paletten.spec.js cms-angebote-ablauf.spec.js --grep=TC-F78 --workers=1 --reporter=line
python -m unittest discover -s tests -p test_angebote.py
```

### Release-Nachprüfung von F74/F78

Im isolierten Produktionsstand v1.8.42 reproduziert TC-F74-02 die falsche
Markierung beim Wechsel zwischen Ausgabe und Gestaltung. TC-F78-03
reproduziert eine fehlende Breitenanpassung (125 statt 60), deren Handler
bei der Release-Trennung nicht mit ausgeliefert wurde.
Die Bereichsleiste behält jetzt ihre direkte Zuordnung zur Auswahl;
`changeWeekly` übernimmt wieder die Textbreitenänderung.

Nach beiden Korrekturen bestehen alle 13 gezielten Playwright-Läufe:
Bereichswechsel einschließlich sichtbarer Markierung und Ausgabewerkzeuge
sowie die F78-Verträge auf den vier Pflichtansichten, mit einem
ansichtsunabhängigen Renderer-/Exportvertrag. Geprüft wurde das isolierte
Release-Paket ohne die separate Bildrand-Erkennung. CMS-Funktionsabgleich,
JavaScript-Syntax und `git diff --check` bestehen.

## F79: Sichtbaren Produktbildinhalt rendern

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF157 Anforderungen und Bildrand-/Transparenz-Grenzfälle spezifizieren; unveränderlichen Renderbereich von Upload und eigenen Bildelementen abgrenzen | F79-Spec | TC-F79-01..04 |
| GF158 Verlässliche randverbundene Inhaltsgrenzen im gemeinsamen Wochenrenderer berechnen; Quellrechteck, Zentrierung und Größenberechnung verbinden | GF157 | TC-F79-01..04 |
| GF159 Regression vor der Änderung reproduzieren, Preview-/Exportgeometrie und Rückfälle auf vier Pflichtansichten testen; Anwenderhilfe aktualisieren | GF158 | TC-F79-01..04 |

Vor der Implementierung reproduzieren TC-F79-01/02 den Bildrandfehler mit
synthetischen PNGs. Mindestens eine Vorlage/Ansicht prüft ohne Korrektur,
dass der am Rand verbliebene Hintergrund das Quellrechteck unverändert lässt.
Nach GF158/GF159 müssen Original- und Magazinvorlage sowie Plakat und
Einzelflyer auf allen vier Pflichtansichten bestehen. Dazu kommen
Fallback-/Sicherheitsfälle, Vorschau-/Exportparität, Quell- und Override-
Unverändertheit sowie Syntax-/Diff-Prüfung. Keine Bildranddaten werden
hochgeladen oder gespeichert.

TC-F79-01..04 bestehen auf Mobile, iPad mini, Desktop und Hochformat-Tablet.
Die bestehenden Bilddrehungs-, Skalierungs-, Positionierungs- und
Schattenregressionen bestehen ebenfalls. JavaScript-Syntax und
`git diff --check` sind sauber.

## F80: Getränke-Einzelflyer eigenständig gestalten

| Aufgabe | Abhängigkeit | Testvertrag |
| --- | --- | --- |
| GF160 CMS-Einstieg, A4-Vorschau und optionale getrennte Standards/Preset-API definieren; F80-Traceability sichern | F80-Spec/Plan | TC-F80-01, TC-F80-04 |
| GF161 `drinks_single`/`drinks_single_presets` rückwärtskompatibel validieren, erhalten und mit Versionskonflikten prüfen | GF160 | TC-F80-04 |
| GF162 Getränke-Einzelflyerdesigner mit bisherigem Aussehen als Schreib-freiem Fallback und echten Feldelementen integrieren | GF160, GF161 | TC-F80-01..03 |
| GF163 Neuanlage und ausdrückliche bestehende Aktionsübernahme nur auf das Ziel `single` begrenzen | GF161, GF162 | TC-F80-05 |
| GF164 Render-/Exportparität, Roundtrip, CMS-Generator und vier Ansichten abnehmen; Bedienhilfe ergänzen | GF162, GF163 | TC-F80-01..06 |

F80 wird auf dem isolierten Featurebranch implementiert. Die separate Arbeit
an Produktbildrändern bleibt außerhalb dieses SDD-Umfangs.

## F82: Mindestens halbe sichtbare Vorschauflaeche

| Aufgabe | Abhaengigkeit | Testvertrag |
| --- | --- | --- |
| GF165 Screenshot-Aufteilung reproduzieren und Mindestflaeche an echten Vorschau-/Viewportgrenzen pruefen | F82-Spec/Plan | TC-F82-01..03 |
| GF166 Gemeinsame Split-Grenzen und mobile Zeilen korrigieren; Aktionskontext in separat scrollende Werkzeuge integrieren | GF165 | TC-F82-01..03 |
| GF167 Alle vier Ansichten, Werkzeugwechsel, Rueckweg, Historie und vorhandene F78/F81-Vertraege abnehmen; Hilfe aktualisieren | GF166 | TC-F82-01..03, TC-F78-05..07, TC-F81-01..03 |

GF165-GF167 sowie die erweiterten F78-/F81-Aufgaben sind lokal abgeschlossen.
Die Vorhermessung reproduzierte beim Getraenkestandard etwa 35 Prozent
sichtbare Vorschauhoehe; beim Einzelflyer lag die Vorschau teilweise
ausserhalb des Fensters. Der Aktionseditor verwendet jetzt das vorhandene
Plakat-Motiv-Dock statt einer zweiten Werkzeugimplementierung.

Abschliessende lokale Abnahme: 85 Playwright-Tests bestehen auf Mobile,
iPad mini, Desktop und Hochformat-Touch-Tablet. Geprueft sind die echte
sichtbare Halbflaeche inklusive offener Telefonblaetter, Splittergrenzen,
Breiten-/Schriftwerkzeuge, Mehrfachauswahl, Ausrichten/Verteilen, Undo/Redo,
Speicherruecklauf und Ausgabezieltrennung. Die Plakat-Dock-, Touch- und
Blattregressionen TC-F71-01, TC-F72-01 und TC-F73-01 bestehen ebenfalls.
Die Getraenkestandard-Screenshots wurden auf allen vier Ansichten geprueft.
Alle 89 Python-Angebotstests, JavaScript-Syntax und `git diff --check`
bestehen. Es wurde nicht committed, gepusht oder deployed.

```text
node tools\test-lauf.js schnell angebote-paletten.spec.js angebote-flyer.spec.js cms-angebote-ablauf.spec.js "--grep=TC-F78|TC-F81|TC-F82|TC-F71-01|TC-F72-01|TC-F73-01" --alle-ansichten --workers=2 --reporter=line
python -m unittest discover -s tests -p "test_angebote*.py"
```

## F83: Einheitliche Preisschildgestaltung

| Aufgabe | Voraussetzung | Testfaelle |
| --- | --- | --- |
| GF168 Gemeinsamen Inline-Bereich und eindeutigen Feldbesitz herstellen; Preis-Modal durch Navigation ersetzen | F83-Spec/Plan | TC-F83-01, TC-F83-04 |
| GF169 Farbaliassynchronisierung und native Stattpreiswirkung reparieren; kontextabhaengige Felder | GF168 | TC-F83-02 |
| GF170 UI-/Pixel-/Historie-/Speicherruecklauf auf vier Ansichten abnehmen, Hilfe und Mockup liefern | GF168, GF169 | TC-F83-01..04 |
| GF171 Gepruefte Aenderungen committen/deployen und Live-Version/Assets verifizieren | GF170 | Deployment-Smoke |

GF168-GF170 sind lokal abgeschlossen. Die abschliessende Abnahme besteht mit
70 Playwright-Tests auf Mobile, iPad mini, Desktop und Hochformat-Touch-Tablet
sowie 90 Python-Angebotstests. TC-F83-01..04 pruefen den einzelnen Inline-Bereich,
sichtbare Pixelwirkung, Undo/Redo, Speichern/Neuladen und alle Aktionsausgabeziele.
Die Vorschauflaeche erreicht mindestens 50 Prozent; native Auswahlfelder passen
ihre Schrift vollstaendig in Hoehe und Breite und haben auf Touchgeraeten
mindestens 44 Pixel Hoehe. Der Einstieg zeigt die erste bedienbare Einstellung.
Schrift-/Bilddialoge, Feldbesitz, Vorlagenherkunft und Zieltrennung bleiben erhalten.
Die reale Vorschau wurde auf allen vier Ansichten kontrolliert; das angeforderte
statische Mockup liegt ausserhalb des Repositories im Agenten-Arbeitsbereich.

Die abgelaufene Angebots-Testfixture wurde fuer die Vorschauabnahme auf einen
stabil gueltigen Zeitraum umgestellt. Die Farbbeschriftungspruefung misst
tatsaechliche Textabschneidung statt einer pauschalen maximalen Zeilenhoehe.

```text
node tools\test-lauf.js schnell angebote-paletten.spec.js angebote-flyer.spec.js cms-angebote-ablauf.spec.js --grep "TC-F(53|60|66-01|66-10|75-02|83)" --alle-ansichten --workers=2 --reporter=line
python -m unittest discover -s tests -p "test_angebote*.py"
```

GF171 folgt erst nach dieser erfolgreichen lokalen Abnahme. Die Veroeffentlichung
wird ueber den vorhandenen Main-Workflow und anschliessende Live-Version- und
Assetpruefung kontrolliert; der Abschlussnachweis wird in der Agentensitzung gefuehrt.

## F84: Druckhinweise

| Aufgabe | Voraussetzung | Testfaelle |
| --- | --- | --- |
| GF172 Gemeinsame lesbare Fusszeile in allen Renderpfaden herstellen | F84-Spec/Plan | TC-F84-01..03 |
| GF173 Vorlagen, Altlayouts, Kartenbeschnitt, PNG und Originalgleichheit pruefen; Hilfe aktualisieren | GF172 | TC-F84-01..03, TC-F14-01..02 |

GF172/GF173 lokal abgeschlossen: 24 Playwright-Pruefungen auf Mobile,
iPad mini, Desktop und Hochformat-Touch-Tablet. Je Ansicht werden beide
Angebotsarten mit allen 17 nativen Vorlagen und fuenf Ausgabezielen sowie
alle neun CMS-Vorlagen inklusive Kartenbeschnitt geprueft. Zeichenaufrufe
belegen den einmaligen vollstaendigen Hinweis, Schriftgroesse, Textgrenzen
und Kontrast. Die Datumszeile bleibt ausserhalb des Hinweises, auch im
kleinen Waagenformat. PNG-Ruecklauf, echte A4-PDFs, acht JPEG-Exportformate
und Original-/Adapter-Pixelgleichheit bestehen. JavaScript-Syntax und
`git diff --check` sind sauber. Noch nicht committed oder deployed.

```text
node tools\test-lauf.js schnell angebote-flyer.spec.js --grep "TC-F84|TC-F14-01..02|TC-F6-01|TC-F3-01" --alle-ansichten --workers=2 --reporter=line
```

## F85-F87: Telefonkarte, Aktionsdaten, Getraenke-Vierer

| Aufgabe | Voraussetzung | Testfaelle |
| --- | --- | --- |
| GF174 Aktionskarte am Telefon in zwei gleich breiten Reihen | F85-Spec/Plan | TC-F85-01 |
| GF175 Aktionsdaten in Erfassung, Menue, Gestaltung und Ausgabe | F86-Spec/Plan | TC-F86-01..03 |
| GF176 Getraenke-Vierer: Geometrie und Kachelabgrenzung, API-Flagge | F87-Spec/Plan | TC-F87-01..03 |
| GF177 Bedienhilfe, vier Ansichten, Regression | GF174-GF176 | alle genannten, TC-F84-01 |
| GF178 Deutsches Datum in allen Datumsfeldern (`de-datum.js`) | F88-Spec/Plan | TC-F88-01 |
| GF179 Gebinde "Kiste" ergaenzen | F89-Spec/Plan | TC-F89-01 |
| GF180 Gespeicherte Vorlagen aktualisieren, mindestens 150x160 Bildflaeche und sichtbares Standard-Preisband nach Mockup pruefen; freie Layouts erhalten | F87-Bestandskorrektur Spec/Plan | TC-F87-01, TC-F87-04..05 |
| GF181 Telefonbuttons ohne gekuerzte Labels mit gemessenen Touchabstaenden und vergroesserter Schrift pruefen | F85-Lesbarkeitskorrektur Spec/Plan | TC-F85-01 |
| GF182 Deutsche Datumsanzeige mit identischer Feldtypografie pruefen und korrigieren | F88-Typografie Spec/Plan | TC-F88-01 |
| GF183 Freigegebenen Dialog fuer Getraenke und normale Angebote mit Kopfzeilen, Bildspalte, Feldraster und Kartenfuss umsetzen | F90-Spec/Plan | TC-F90-01 |
| GF184 Auf-/Ab-Aktionen, Bildmenue und mobile Scrollbedienung pruefen; Hilfe und Screenshots aktualisieren | GF183 | TC-F90-02, TC-F63-01..02, TC-F88-01 |
| GF185 Metadaten/Artikeldetails zuklappbar, Hauptdaten kompakt und mobil priorisiert umsetzen | F91-Spec/Plan | TC-F91-01..02, TC-F90-01..02 |
| GF186 Schmales Getraenkeraster auf zwei Zeilen verdichten, sichtbare Felder und Touchhoehen pruefen | GF185 | TC-F91-01..02 |
| GF187 Zahlenfelder schmal halten, Umbruch ohne gestreckte Eingaben pruefen | GF186 | TC-F91-01..02 |
| GF188 Freigegebenen Designer vor Remote-Ruecknahme gezielt wiederherstellen; vier Reiter, Eigenschaften und Kontextbedienung sowie neuere Erfassung/Flyer bewahren und pruefen | F81/F43 Remote-Wiederherstellung Spec/Plan | TC-DR-F1-01..02, TC-DR-F2-01, TC-DR-F3-03, TC-F81-03..04, API-Bilddimensionen |

GF185–187 sind umgesetzt. Der abschliessende gezielte Lauf von TC-F91-01/02,
TC-F63-02 und TC-F42-01 bestand mit 30 UI-Pruefungen auf den Zielansichten.
Screenshots der kompakten Getraenke- und Sonderaktion wurden visuell geprueft.

GF188 ist lokal abgeschlossen. Basis bleibt `cb026a18` (`origin/main`,
v1.8.58); der gezielte Drei-Wege-Diff vor Ruecknahme `b6271eee` stammt
aus `3778cd43` und stellt nur die zusammengehoerige Designerbedienung wieder
her. Neuere Erfassung und Bestandsflyer bleiben erhalten.
62 unterschiedliche gezielte UI-Pruefungen bestehen: vier Reiter und
Eigenschaften in sechs Designbereichen, beide Angebotsarten, kompakte
Erfassung, Ausrichten/Undo/Speichern und gespeicherte Getraenkeaktion.
Die erweiterten TC-F81-04 pruefen auch bei geoeffneten Eigenschaften, dass
Auswahl und Eigenschaften nicht im Motivcontainer liegen. Telefon,
iPad mini, Desktop und Hochformat-Tablet sind abgedeckt.
Screenshots von Designvorgaben, Angebotsgestaltung und kompakter Erfassung
wurden visuell geprueft. Der API-Bilddimensionen-/Persistenztest und
JavaScript-Syntaxpruefungen bestehen. Noch nicht committed oder deployed.

## F92: Mockup-Abgleich
- Griffueberlappung bei niedrigen Textelementen durch die bestehende
  Mindestabstandssicherung korrigiert; TC-F78-05 prueft Seiten- und Eckgriffe.
- Finale gezielte Abnahme: 36 Ausfuehrungen auf desktop/ansichten-mobil
  bestanden (F78-05..07, F81-01/02/04..08, F71, F72, F92).
  Einschliesslich Groesse, Schrift, Mehrfachauswahl/Gruppenverschieben,
  Ausrichten/Verteilen, Historie, Speichern/Neuladen und Kontextmenue.
  JS-Syntax und Diffpruefung bestanden.
- [x] Funktionsmatrix in spec.md (Mockup gegen Produktion).
- [x] TC-F92-01: kurze Handys (320x480, 390x700), alle Ziele, beide Arten; 4 Tests bestehen.
- [x] Flyer-Auswahl im Kopf, Zoomleiste in eigener Zeile, Schnellleiste im Blatt (TC-F92-01, F71, F70, F72, F82 bestehen).
- Hinweis: TC-F73-01..04/03b/05b, TC-F74 und TC-F75 schlagen auch ohne diese Aenderung fehl (Baseline geprueft).

## F93: Mobile Ansicht moeglichst 1:1 nach Mockup

| Aufgabe | Arbeit / Abnahme | Abhaengigkeit |
|---|---|---|
| GF189 | Mockup-Hierarchie in der produktiven Phone-Oberflaeche spezifizieren; visuelle Behauptung in F92 korrigieren | F93 Spec/Plan |
| GF190 | Kopfzeile und Ziel-/Zoom-/Statuszeile aus vorhandenen nativen Controls aufbauen; keine doppelten Navigations-/Speicherleisten | GF189 |
| GF191 | Vorschau flexibel vergroessern; Bottom-Sheet visuell an Mockup-Flaechen, Typografie, Abstaende, Karten und aktive Zustaende angleichen; Inhalte und Auswahlverhalten beibehalten, alle Originalwerkzeuge erreichbar lassen | GF190 |
| GF192 | 320x480, 390x700, Tablet/Desktop in Auswahl- und Designzustand visuell vergleichen; Auswahl, Zielwechsel, Undo/Redo, Speichern, Artikeldaten-/Write-Invarianten und Rendererpruefung abnehmen | GF190, GF191 |
| GF193 | Kompaktes Objektblatt mit SVG-Kacheln, Originalfeldern je Bereich und vollstaendigem Mehr-Zugang integrieren; irrelevanten Markerhinweis entfernen | GF189, GF191 |
| GF194 | TC-F93-07..10 pruefen: echte Eigenschaften-Screenshots, kurze Handys, Feldbestand, Live-Aenderungen, Undo, keine Artikel-/Speicherwrites und Desktop/Tablet einschliesslich Viewportwechsel | GF193 |
| GF195 | Objektbezogene Groesse-Kachel als echte 40-180-%-Skalierung mit Standard 100 % umsetzen; Schriftgroessen-Automatikwerte erhalten und 40/100/180 %, Live-Vorschau, Auswahlrahmen, Undo/Redo sowie Speichern/Wiederladen pruefen | GF193 |

Verifikationskriterien TC-F93-01..06 aus `spec.md`. Keine Produktions-
Abnahme behaupten, solange die tatsächlichen Playwright-Screenshots der
Produktionsoberflaeche nicht mit dem freigegebenen Mockup verglichen und die
Funktionsregressionen bestanden sind.

### Abnahme GF193/GF194

- Kompaktes Objektblatt, aktive SVG-Kacheln und Schnellfarben sind umgesetzt.
  Originalfelder, freie Farbauswahl und zusaetzliche Eigenschaften bleiben
  unter den passenden Bereichen beziehungsweise Mehr erhalten. Der vorherige
  Testnachweis deckt die neue echte Objektskalierung noch nicht ab.
- Echte Motivklicks, Groesse/Schrift/Farbe, Live-Canvas, Undo/Redo,
  explizites Speichern und unveraenderte Artikel-Payloads sind geprueft.
  Kein implizites Speichern durch Bereichs- oder Zielwechsel.
- TC-F70/71/72/73, TC-F92/F93, TC-F66-03 und TC-F78-06/08:
  39 Test-/Ansichtskombinationen geprueft. Der breite Lauf bestand 38/39;
  der verbleibende mobile Alt-Test wurde auf sichtbare Bereiche und die
  vorhandene Auswahlliste umgestellt. Sein anschliessender Vier-Ansichten-
  Lauf einschliesslich beider Aktionsarten bestand 6/6. Kein offener Fehler
  in diesen geprueften Faellen.
- Aktionseditor: 320x480, 375x667, 390x700 sowie Wechsel auf 768x1024,
  686x1095 und 1280x800. Gemeinsame Eigenschaften in den separaten
  Designseiten auf allen vier Zielprojekten geprueft; Marker/Stattpreis
  bleiben ueber Mehr erreichbar.
- Tatsaechliche lokale Produktionsoberflaeche mit Testartikeln aufgenommen,
  Groesse/Schrift/Farbe/Mehr angesehen und das Groessenblatt bei 390x800
  direkt neben der Referenz verglichen. Kacheln, Symbole, aktive Kontur,
  Flaechen und Kopfaufbau sind angeglichen. Nicht pixelidentisch sind die
  benoetigten Originalbeschriftungen, editierbaren Originalwerte und die
  daraus folgende Inhaltshoehe. Insbesondere bedeutet 0 weiter „Vorlage“,
  nicht 100 Prozent; die neue Skalierung muss diesen Automatikwert getrennt
  davon erhalten. Die echte 40-180-%-Objektskalierung und ihr Rendererabgleich
  sind noch offen. Keine Demo-Geometrie uebernommen.
- Bei der Abnahme gefundene Bedienfehler behoben: Aktionsliste wird nicht
  automatisch als Einstellungsgruppe aufgeklappt; geoeffneter Blattkopf
  verdeckt den Markerzugang nicht. Zurueck erhaelt Aenderungen in der
  Artikelerfassung; ausdrueckliches Verwerfen fragt weiterhin nach.
- JavaScript-Syntax und `git diff --check` bestanden. Keine Veroeffentlichung
  oder Bereitstellung im Rahmen dieser lokalen Abnahme.

## F94/F95: Mobile Objekteigenschaften und Angebotsoberflaechen

| Aufgabe | Arbeit / Abnahme | Abhaengigkeit |
|---|---|---|
| GF196 | Playwright-Regressionen fuer isolierte Objekteigenschaften in Angebotsgestaltung und separaten Wochen-/Getraenkedesignern ergaenzen; fremde Felder aus Anzeige, Fokus und Scrollpfad ausschliessen, vorhandene Actions/Mehr dokumentieren | F94 Spec/Plan |
| GF197 | Gemeinsames Eigenschaftenpanel isolieren und auf Reiter-/Viewportwechsel wiederherstellen; nur Objektfelder bleiben sichtbar, Navigation, Auswahl, Speichern und Undo/Redo bleiben erreichbar | GF196 |
| GF198 | Mobile Ausgabeschritt nach Referenz umbauen: gewaehlte Aktion einmalig und schreibgeschuetzt, Bearbeiten-/Doppelkarten entfernen, flexible Vorschau und unteres Dock mit Drucken/PDF plus Ueberlauf fuer PNG/Waage; bestehende Events nutzen | F95 Spec/Plan |
| GF199 | Eigenschaftenblatt mobil auf maximal 50dvh begrenzen; Feldinhalt oberhalb der fixierten Werkzeugreihe inhaltsabhaengig scrollbar machen, Ueberlauf anzeigen, CSS-`hidden` respektieren und kompakte Wertezeilen setzen | GF197 |
| GF200 | Schriftarten, Schriftmasse, Farben, Icons, Abstaende, Karten, Radien und aktive Zustaende aus freigegebener Referenz in Ausgabe, Gestaltung und Designvorlagen fuer Wochenangebote/Getraenke angleichen; Desktop/Tablet erhalten | GF198, GF199 |
| GF201 | F94/F95 auf 375x667, 768x1024, 1280x800 und 686x1095 verifizieren; Ausgabemenue, Druck/PDF, PNG, Waage, Scroll-/Dockgeometrie, Fokus, Objektfelder, Undo/Redo und Datenerhalt regressionspruefen; Screenshots visuell mit Referenz abgleichen | GF197, GF198, GF199, GF200 |
| GF202 | Mobilen Zielwaehler in der Gestaltung als kompakte Pill mit gruppiertem, scrollbarem Auswahlblatt umsetzen und gegen den nativen Formatauswahlschalter in der Ausgabe abgrenzen | F95-06 |
| GF203 | Mobile Gestaltung 1:1 ans Mockup angleichen: SVG-Kopfsymbole, einzelne Pill, Auswahlblatt, Blatt-Ueberlauf unter Mehr beheben, Eigenschaften mehrspaltig und ergonomisch verdichten | GF202, F95-07 |

Teilabnahme der Flyer-Auswahl: TC-F95-06 fuer Wochen- und Getraenkeaktionen
sowie TC-F95-01 und TC-F73-01..04 bestehen in 16 Ausfuehrungen auf den vier
Zielprojekten. Die Formate besitzen unterscheidbare Symbole; das aktive
Formatsymbol bleibt neben dem separaten Auswahlhaekchen erhalten und wird
in der Pill nachgefuehrt. Ein aelterer Lauf scheiterte am inzwischen
ersetzten Testzugriff auf die ausgeblendete mobile Ausgabeformatwahl.

Die beiden lokalen Prototypseiten wurden neu geladen und fuer das kompakte
Eigenschaftenblatt, unten sichtbare Werkzeuge, die 50-Prozent-Grenze,
Scrollhinweise und Formatsymbole geprueft. Die Prototyp-Regressionen fuer
Bearbeitung, Undo/Redo, Zieltrennung und lokale Vorlagenspeicherung bestehen.
Das ist keine vollstaendige F95-Abnahme: Die zuletzt gezeigte kompakte
Preisschild-Feldliste mit Vorlage, Form, Farben, Neigung und Rahmen im
selben Blatt fehlt im Prototyp noch; Mehr oeffnet dort ein separates Menue.
Keine Veroeffentlichung oder Bereitstellung.

## F96: Konsequente Umsetzung in Angebot und Design

| Aufgabe | Arbeit / Abnahme | Abhaengigkeit |
|---|---|---|
| GF208 | Interaktives, aufloesungsabhaengiges Abnahme-Mockup fuer den neuen Styleguide erstellen; Blatt dynamisch bis maximal 50 % waechst, Bereichs-Chips unten fixieren, kompakte Transformationsfelder in Eigenschaften statt schwebender Leiste, Zoom aus Motivflaeche nehmen; bei 320x480/375x667/500x800 pruefen; explizite Freigabe einholen; keine Produktions-UI vor Freigabe | F96 Spec |
| GF204 | Gemeinsamen Auswahlzustand, erreichbaren Mehrfachschalter, Shift-/Touch-Toggle und Eigenschaften-Isolation fuer alle Aktionsziele umsetzen; TC-F96-01/04 | F96 Spec/Plan |
| GF209 | Nach Freigabe gemeinsame UI-Tokens und Shell-Komponenten fuer Angebot/Design implementieren und visuell abgleichen; TC-F96-03 | GF208 |
| GF205 | Mobile Designer-Huelle nach vorhandener Referenz fuer Wochen, Getraenke, Waage und Homepage integrieren; Mehrfachauswahl auch bei Waage/Homepage; TC-F96-02/03 | GF204, GF209 |
| GF206 | Live-Transformationsfelder und kompakte gemeinsame Eigenschaften vollstaendig nachfuehren; TC-F95-11, TC-F96-04 | GF204, GF209 |
| GF207 | TC-F95/96 und gekoppelte Auswahl-/Eigenschaftenregressionen auf vier Zielansichten sowie 320x480 pruefen; reale Screenshots mit Referenz vergleichen und Anwenderhilfe nachfuehren | GF205, GF206, GF209 |

GF204..207 sind erst nach bestandenem zugeordnetem Testnachweis abgeschlossen.
