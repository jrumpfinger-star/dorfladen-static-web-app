# Tasks: Designer-Angleichung

## Kontextnavigation korrigieren – TC-H19/H20

1. Doppelte Handy-/Desktopnavigation und Pfeile am Artikeltext reproduzieren.
2. Vorhandene Handler und Zähler zielabhängig synchronisieren; Handy-Leiste
   nur auf dem Telefon, Artikel nur bei mehreren Einzelmotiven, Seiten nur
   beim mehrseitigen Sammelflyer anbieten.
3. Gemeinsame Pfeilgestaltung, Touchziele und wirksames `hidden` herstellen.
4. Ein-/Mehrartikel, Ein-/Mehrseiten und Zielwechsel auf vier Ansichten
   mit echten Klicks, Zähler-/Sperrzuständen und Schreibfreiheit prüfen.

**Status:** umgesetzt und lokal abgenommen. TC-H19/H20 bestehen auf allen vier Zielansichten;
Touch-/Mausmaße, gemeinsame Chevron-Symbole und Dokumentüberlauf sind geprüft.
TC-H17, TC-F70-01..03 und TC-F71-01/02 bestehen ebenfalls. Screenshots zeigen
genau die passende Navigation ohne doppelte Leiste.
Die zusätzliche Flächenprüfung TC-AEA-F1-01/F2-01 scheitert unverändert auch
mit den HEAD-Assets: Motivanteil 64,9 % statt höchstens 40,1 %. Diese bestehende
Flächenabweichung wird durch die Navigationskorrektur nicht behoben.

## Handy-Korrektur – TC-H01/H02

1. Smartphone-Vorschau wieder nativ scrollbar machen; Zoom, Einpassen und
   vorhandene Griffgesten erhalten.
2. 4/6-Auswahl zweispaltig anordnen; native Controls und Handler erhalten.
3. Echte Touchgesten, erreichbare Motivränder, Einpassen und funktionierenden
   Dichtewechsel gezielt prüfen; lokale Live-Daten-Version abgleichen.
4. Gemeinsamen Objekt/Seite-Schalter im CMS-Angebotseditor verwenden;
   Aktionsgruppen und sämtliche Feldtypen auf reale Größen prüfen (TC-H03/H05).
5. Übersicht auf volle verfügbare Breite und zwei Aktionszeilen verdichten;
   Schriftgrößen und Funktionserhalt prüfen (TC-H04).
6. Wochenplan mit den gemeinsamen Schrifttokens und kompakteren Karten/
   Ausgaben darstellen; vier Ansichten und bestehende Bedienung prüfen (TC-H06).
7. Unnötige Höhenabzüge entfernen, ohne die ausdrückliche 50-%-Grenze
   zu überschreiten; sichtbare Preisfelder, Speicheraktionen und beide
   Handy-Blätter bei 375×667 und 320×480 prüfen (TC-H07).
8. Ghost/Duplikat funktional prüfen und auf Bild-Objekte beschränken; einheitliches
   Kachel-/Button-System für Objekt-Panel und Seiten-Reiter; „Position und
   Größe“ auch für Eigenes Bild; Scroll-Platzhalter der Wochenflyer-Vorschau
   als volle Zeile (TC-H08 bis TC-H12).
9. Reiterumbruch, volle Blattbreite, ausgeblendete redundante Objektauswahl
   und gleich hohe Eigenschaftskacheln bei 320/375 CSS-px absichern
   (TC-H13 und TC-H14).
10. Akkordeon mit Rahmen für alle Gruppen, Label-oben, einmaliger
    Proportionsschalter und Icon-Reiter in einer Zeile (TC-H15 und TC-H16).

## T015 – Ghost-Erstellung und Löschschutz

**Abhängigkeiten:** T014; direkte Nutzeraufträge R45/R46.
**Testfälle:** TC-F5-17/18 sowie TC-F5-14/16.

1. Ghost-Erstellung bei Produktbild und Logo im Homepage-/Kioskziel
   reproduzieren. Funktion bestätigt; laut Nutzer war die eingeklappte
   Aktion nur nicht gefunden worden. Keine Verlagerung der Aktion.
2. Persistente `added`-Markierung für neue Elemente und Kopien ergänzen;
   API-Erhalt und strenge boolesche Validierung testen.
3. Standard-/Altobjekte an allen Löschwegen schützen; eindeutige
   Wochenplan-Zusatzobjekte weiter über ihren Adapter entfernen.
4. Canvas-/History-/Save-/Reload-Isolation auf vier Ansichten prüfen.

**Status:** umgesetzt und geprüft. TC-F5-14/16/17/18 bestehen auf allen vier
Zielansichten, einschließlich Ghost- und Herkunfts-Roundtrip. Unklare Altobjekte
werden auf ausdrücklichen Nutzerwunsch geschützt. Ghost bleibt unverändert
unter „Objektaktionen“.

## T014 – Look-Wirkung und direkte Designeraktionen korrigieren

**Abhängigkeiten:** T013; ausdrücklicher Nutzerauftrag zur Korrektur und zum direkten Entfernen.
**Testfälle:** TC-F5-15/16, TC-F9-04 sowie TC-F5-07/14.

1. Fehler mit freier Sammelflyer-Anordnung und realer schmaler Werkzeugspalte über isolierte Fixtures reproduzieren.
2. Gemeinsame Radio-/Sichtbarkeitskomponenten korrigieren, bestehende Schrift-/Treffermaße und alle Aktionen erhalten.
3. Strukturelle Look-Änderungen sicher auf den tatsächlichen Flyer anwenden; Abbruch, History und andere Ziele erhalten.
4. Expliziten Entfernen-Adapter an den sichtbaren Objektkontext anbinden; keine Ableitung aus übersetzten Menütexten.
5. Pixel, Geometrie, History, Layout und Schreibfreiheit auf vier Zielansichten prüfen und Screenshots beurteilen.

**Status:** abgeschlossen und nach Freigabe auf `dev` veröffentlicht. TC-F5-15/16 und TC-F9-04 bestehen mit 24/24 Fällen über sechs Playwright-Ansichten; TC-F5-14 besteht mit 12/12, die read-only Proxytests mit 4/4. Der mobile Entfernen-Button ist an die tatsächliche Sheet-Zeile gebunden. Commit `0e48e88f` und TEST-Workflow 50336034679 sind erfolgreich; die TEST-Seite und das ausgelieferte JavaScript antworten mit HTTP 200 und enthalten den korrigierten Selektor. Keine Live-Schreibzugriffe; `main`/PROD blieben unverändert.

## T013 – Objektbezogene Angebotsgestaltung nach freigegebenem Mockup

**Abhängigkeiten:** T004, T011 und T012; Nutzerfreigabe „approve-implement“.
**Testfälle:** TC-F5-14, gemeinsame Inspector- und Angebotsregression.

1. Gemeinsamen Inspector mit explizitem Angebotsadapter verwenden; fremde Felder und doppelte Köpfe vermeiden.
2. Allgemeine Vorgaben und Originalaktionen über die gemeinsamen Bereichsreiter erreichbar erhalten.
3. Getränke-/Wochenangebote, Objektwechsel, Wirkung/History und vier Zielansichten mit isolierten API-Fixtures prüfen.

**Status:** abgeschlossen. TC-F5-14 besteht mit 8/8 Tests für Getränke-/Wochenangebote auf Mobile, iPad mini, Desktop und Hochformat-Tablet. Geprüft sind objektbezogene Bild-/Text-/Preis-/Flächenfelder, geschlossene Geometrie, gestapelte Gruppen, mindestens 180 px breite Objektregler, Feldinventur, Mehrfachwahl, alle fünf Ausgabeziele sowie tatsächliche Canvas-/Trefferflächenwirkung und Undo/Redo der unterstützten Sichtbarkeit ohne Reiterwechsel. TC-F5-10 und TC-F5-13 bestehen erneut mit 8/8 Tests; die Flächen-/Textgrößenregression TC-F5-11/12 besteht auf allen vier Ansichten. Live-Eingaben mit erhaltener Feldidentität/Fokus und Artikel-/Einzelausgabe-Regressionsfälle TC-F66-03 sowie TC-F67/68/69 bestehen mit 4/4 Tests. JavaScript-Syntax und Diff-Prüfung sind fehlerfrei. Nur lokale, isolierte API-Fixtures; kein Commit, Push, Deployment oder Live-Schreibzugriff.

## T012 – Bereichsauswahlliste durch direkte Reiter ersetzen

**Abhängigkeiten:** bestehender gemeinsamer Tab-/Panel-Host aus T004.
**Testfälle:** TC-F5-13 und TC-F5-10.

1. R37, Testfälle und UI-Standard für direkte Reiter auf jeder Breite nachführen.
2. Bestehende Tabs im objektbasierten CMS-Workspace auf schmalen Spalten statt der alternativen Auswahlliste zeigen; Funktionen und Schlüssel vollständig erhalten.
3. Vier Zielansichten auf Bedienmaße, lokale Scrollbarkeit, Klick-/Tastaturwechsel, Feldinventur, Arbeitsfläche und Schreibfreiheit prüfen.

**Status:** abgeschlossen. TC-F5-13 und TC-F5-10 bestehen mit 8/8 Tests auf Mobile, iPad mini, Desktop und Hochformat-Tablet. Geprüft sind sechs Designerbereiche je Ansicht, direkte Reiter oberhalb der Felder, 44-px-Trefferflächen, lesbare Schrift, Klick-/Tastaturwechsel, unveränderte Feldinventur, Arbeitsfläche und isolierte Daten. Kein Deployment und keine Live-Schreibzugriffe.

Status: T000 und T001 abgeschlossen; T002 Baseline dokumentiert; T003
abgeschlossen; T004 und T005 in Arbeit. Die globale Homepage ist in die
gemeinsame Workspace-Shell eingebunden; die Wochenplan-Waage und weitere
Designerbereiche bleiben offen.
Tasks sind geordnet; Abhängigkeiten sind ausdrücklich angegeben.

## T000 – Lokalen Dev-Arbeitsbereich vorbereiten

**Abhängigkeiten:** keine  
**Bereiche:** Git-Worktree und Planungsdateien

- Branch `dev` als Entwicklungsbasis verwenden und einen lokalen Arbeits-Worktree dafür vorbereiten.
- Die aktuelle Mockup-Arbeitskopie ist detached und enthält uncommittete/untracked Dateien; nichts davon verwerfen oder überschreiben.
- Spec, Plan und Tasks in den `dev`-Arbeitsbereich übernehmen bzw. dort zugänglich machen und Branch/Worktree-Zustand prüfen.
- Keine Dateien deployen und keine Änderungen auf `main` übernehmen.

**Abnahme:** Entwickler-Worktree ist auf `dev`; vorherige Mockup-/Dokumentationsänderungen sind erhalten; es fand kein Deployment statt.

**Status:** abgeschlossen (lokaler Worktree `C:\Source\dl-designer-blueprint-dev`, Branch `dev`; keine Anwendungscodeänderung, kein Deployment).

## T001 – Inventarisierung der CMS-Felder und Speicherziele

**Abhängigkeiten:** T000  
**Bereiche:** `static-site/cms.html`, `static-site/cms.js`, `static-site/js/wochenangebote-renderer.js`, `field-matrix.md`; ergänzender Altbericht im detached Worktree (`origin/main` `85a3fec1`)
- Alle Ziele und Unteransichten erfassen: Homepage, Wochenplan (Homepage, Flyer, Waage), HP-Sonderangebote und Plakate/Flyer einschließlich Getränke-/Einzelflyer.
- Die initiale statische ID-Inventur (210 Controls) und der aktuelle Komponenten-/Persistenzbefund stehen in `field-matrix.md`.
- Für jedes statische oder dynamische Feld ID/Datenpfad, Beschriftung, Typ, Wertebereich, Einheit, Standard-/Leerwert, Geltungsbereich, Vorschauwirkung und Speicherziel vervollständigen; dynamische Felder nach Mount erfassen.
- Vorlagen, Stilfamilien, Farbpaletten/Verläufe, 4/6-Auswahl, Auswahl-/Alignment-Werkzeuge, History, Zoom, Vollbild, Speichern und Zurücksetzen als erreichbare Funktionen zuordnen.
- Vorher-/Nachher-Ziel und einen passenden Testfall pro Feld/Funktion ergänzen; keine unzugeordnete Eigenschaft offenlassen.
- Befunde des Altberichts gegen `dev` abgleichen; insbesondere den Fallback bei fehlender gespeicherter Vorlage fachlich klären, bevor das Verhalten geändert wird.

**Abnahme:** Vollständige Feld-/Verhaltensmatrix in `field-matrix.md`; nach Mount keine unerklärten fehlenden Controls, jede Zeile mit Speicherziel und Nachweis.  
**Testfälle:** Vorbereitung für TC-F2-01, TC-F4-01, TC-F9-01/02 bis TC-F15-01.

**Status:** abgeschlossen auf Inventur-/Fixture-Ebene. 210 statische Felder stimmen exakt mit `cms.html` überein; `fieldInventory` bestätigt sechs Mounts und GF102 alle erwarteten `dataKey`-Pfade. Datenpfade, Code-Defaults, Preview-Adapter und Save-Ziele sind in `field-matrix.md` zugeordnet. Repräsentative Preview-Fixtures bestehen für Homepage-Hero, HP-Sonderangebote und Wochenplan Homepage/Flyer. Offene Ist-Befunde bleiben sichtbar dokumentiert: globaler `priColor`-Verlauf und `showTopbar=false` werden beim ersten API-Homepage-Laden nicht angewendet; beim Plakat ändert `vorratColor` trotz aktualisiertem Theme-Wert keine Pixel. Live-Defaults/Overrides und Read-only-Live-Abgleich sind in späteren Tasks eingeordnet; es gab keine Anwendungscodeänderung oder Live-Datenzugriffe.

**vorratColor-Nachtrag:** Der gemeinsame Magenta-Testwert wird von der Kontrastkorrektur neutralisiert. Mit einem kontrastreichen Testwert wirkt die Farbe im Flyer; beim Plakat bleibt die Pixelwirkung trotz aktualisiertem Theme-Wert aus (Details siehe `field-matrix.md`).

## T002 – Bestehendes Verhalten als Baseline sichern

**Abhängigkeiten:** T001  
**Bereiche:** `tests/angebote-flyer.spec.js`, passende `tests/cms-*.spec.js`, Designer-Dataverse-Adapter

- Bestehende gezielte Playwright-Tests ausführen und Ergebnisse dokumentieren.
- Für jedes CMS-Ziel erwartete Save-/Load-/Reset-/Preset-Payloads aus Code und isolierten Test-Fixtures erfassen; keine Payloads in den Live-Dienst schreiben.
- Lokale interaktive Live-Prüfung auf lesendes Laden begrenzen; Änderungen als lokalen Entwurf ausführen.
- Bestehende Funktionalität ohne Testabdeckung identifizieren und Tests ergänzen, bevor die gemeinsame Komponentenschicht verändert wird.

**Abnahme:** Baseline der betroffenen Angebots- und CMS-Fälle ist reproduzierbar; bestehende Fehler sind von neuen Regressionen unterscheidbar.  
**Testfälle:** TC-F11-01, TC-R6-01, TC-R7-01, TC-R8-01, TC-R14-01, TC-R15-01, TC-R16-01.

**Status:** in Arbeit. Der gezielte Desktop-Baseline-Lauf umfasste 15 Tests aus `angebote-flyer.spec.js`, `angebote-paletten.spec.js` und `cms-waage-design.spec.js`: 13 bestanden, 2 bestehende Befunde bleiben rot (`TC-F16-01/04`: verstecktes Element-Select; `TC-F61-04`: `vorratColor` ändert keine Plakat-/Flyer-Pixel). `TEST_URL` zeigte ausschließlich auf den lokalen Server; Tests nutzten isolierte API-Fixtures. Kein Live-Datenzugriff oder Live-Schreibzugriff. Auf ausdrücklichen Nutzerwunsch werden der vollständige Angebots-Regressionslauf und der separate Live-Lesecheck zurückgestellt; noch offene Payload-/No-write-Abdeckung bleibt vor der späteren Abnahme zu ergänzen.

## T003 – Vorhandene gemeinsame UI und Lücken nachweisen

**Abhängigkeiten:** T001 und die dokumentierte Fixture-Baseline aus T002; vollständige Angebotsregression und Live-Lesecheck sind nach Nutzerentscheidung zurückgestellt.  
**Bereiche:** `static-site/js/angebote-design.js`, `static-site/js/angebote-editor.js`, `static-site/js/angebote-vorschau-editor.js`; bei belegter Lücke ein gemeinsames UI-Modul

- Bestehende Funktionen, CMS-Mounts und Zuständigkeiten der vorhandenen Module dokumentieren; tatsächliche Lücken gegenüber der Matrix benennen. Nicht vorhandene `angebote-ui.js`/`AngeboteUI`-Referenzen nicht als vorhandene API voraussetzen.
- API für Arbeitsrahmen, Navigation, Gruppen, Controls, Vorschauwerkzeuge, Splitter, Zoom/Vollbild, History und Aktionen festlegen.
- Daten-/Aktionsadapter so definieren, dass gemeinsame Komponenten CMS-Schlüssel oder Angebotsdaten nicht direkt kennen.
- Tastatur-, Touch- und Fokusverhalten sowie Zugänglichkeitsverträge festhalten.

**Status:** abgeschlossen. Die tatsächlichen API-Grenzen und die Shell-Lücke sind in `field-matrix.md` §9 dokumentiert. Auf Nutzerfreigabe wurde als erster Schritt die bestehende CMS-Shell ohne sichtbare Verhaltensänderung in `AngeboteUI.workspace()` extrahiert; ihre Helfer werden über einen Adapter übergeben, der Shell-Code kennt weder `AngeboteModel` noch CMS-/Angebots-Speicherziele. Der Angebotseditor verwendet weiterhin seinen eigenen `editorWorkspace()`; dessen Anbindung ist ein nachgelagerter Umsetzungsschritt.

**Abnahme:** Jede gemeinsame Komponente hat genau eine Quelle; Angebots- und CMS-Adapter behalten getrennte Datenzustände und Speicheraktionen.  
**Testfälle:** TC-F1-01, TC-F3-01, TC-F4-01, TC-F7-01, TC-F8-01.

## T004 – Nur belegte Lücken gemeinsamer Komponenten schließen

**Abhängigkeiten:** T003  
**Bereiche:** `static-site/js/angebote-ui.js`, `static-site/js/angebote-design.js`, `static-site/js/angebote-editor.js`, CMS-HTML-Einstiegspunkte

- Die bestehende CMS-Shell in ein modellfreies gemeinsames UI-Modul verschieben; CSS, DOM-Struktur, Navigation, Events und Aktionen unverändert halten.
- CMS-Designseiten laden das Modul vor dem CMS-Mount; `AngeboteDesign` übergibt bestehende Preview-/Splitter-/Control-Helfer als Adapter.
- Gemeinsamen Tab-/Panel-Host für CMS und Angebotseditor bereitstellen; bestehende Bereiche/Workflows behalten und Tastaturnavigation vereinheitlichen.
- Den Angebotseditor schrittweise an dieselben Shell-Bausteine anbinden, ohne Aktionsablauf, Editorzustand oder Save-/Publish-Wege zu ändern.
- Keine zweite Implementierung parallel belassen; keine neue Bibliothek einführen.

**Abnahme:** Bestehende CMS-Shell bleibt visuell/funktional stabil; Angebotsoberfläche und Datenverhalten entsprechen der Baseline; beide Bereiche verwenden dieselbe Shell.
**Testfälle:** TC-F1-01, TC-F3-01, TC-F4-01, TC-F7-01, TC-F8-01, TC-R6-01.

**Status:** in Arbeit. Die CMS-Shell wurde nach `AngeboteUI.workspace()` verschoben und das Modul wird vor den CMS-Mounts geladen. `AngeboteDesign` bleibt Fachadapter. CMS und Angebotseditor verwenden nun `AngeboteUI.tabbedPanels()` für gemeinsame Tab-/Panelstruktur, ARIA-Status und Tastaturnavigation; `angebote.html` lädt das Modul vor dem Angebotseditor. Lokal bestanden: alle sechs CMS-Designer auf Desktop, `TC-DR-F1-01/02 F2-01 F3-01` für `sec-drinks` auf 375×667, 768×1024, 1280×800 und 686×1095 (Objektliste, Bild-/Preispanel, Vorschauinteraktion), GF102-Feldinventur, Waagen-Designer-Einstieg und `TC-F16-02` einschließlich Editor-Tastaturnavigation. `TC-F10-01..04` und `TC-F52-04` verwenden den veralteten Selektor `[data-object-properties=…]`; aktuell gilt `[data-preview-properties-for]`. `TC-F38-01/05/06` erwartet ebenfalls sechs alte nummerierte Tabs, während der aktuelle Objekt-Workspace absichtlich vier Bereiche (`Look`, `Vorlagen`, `Elemente`, `Ansicht`) bietet. Diese Testfehler belegen keine Regression der Extraktion. Der Angebotseditor verwendet für seine übergeordnete Aktions-/Schrittstruktur weiterhin `editorWorkspace()`; T004 bleibt offen, bis die gemeinsame äußere Shell und die Angebotsbaseline geprüft sind. Der breite Angebotslauf wurde nach frühen Fehlern abgebrochen und ist kein vollständiges Regressionsergebnis.

## T005 – Verbleibende CMS-Legacybereiche anbinden

**Abhängigkeiten:** T004  
**Bereiche:** `static-site/cms.html`, `static-site/cms.js`, gemeinsame Komponenten

- Globale Homepage-Einstellungen und Wochenplan-Waage an vorhandene gemeinsame Komponenten/Adapter anbinden; bestehende Mounts nicht duplizieren.
- Zielwechsel und Vorschau-Layout implementieren, ohne fachliche Bereiche oder deren Ein-/Ausstiege zu vermischen.
- Globale Homepage-Einstellungen in klar als global gekennzeichnete Gruppen integrieren; keine Vermischung mit Objekt-Properties.
- Alle bisherigen CMS-Felder an den passenden gemeinsamen Controls darstellen.

**Abnahme:** Alle CMS-Kontexte und Felder bleiben erreichbar; Zielwechsel ändert keine Konfigurationswerte.  
**Testfälle:** TC-F1-01, TC-F2-01, TC-F3-01, TC-F4-01, TC-F12-01, TC-F13-01, TC-F14-01, TC-F15-01.

**Status:** teilweise abgeschlossen. Die 28 globalen Homepage-Controls sind in vier Gruppen des gemeinsamen Workspaces eingebunden. Die lokale Vorschau lädt `/index.html?cmsPreview=1`, synchronisiert Entwürfe ohne Speichern und bietet Phone-, Tablet-, Desktop- und Portrait-Viewport-Presets. Die bisherigen Abschnitts-, Standard- und Reset-Aktionen bleiben erhalten. Die isolierten Homepage-Tests bestehen mit 8/8 Tests über vier Playwright-Viewports und prüfen Previewwirkung sowie getrennte `hp_design_config`-Payloads. Noch offen: Read-only-Live-Leseprüfung, Wochenplan-Waage und vollständiger Abschluss der CMS-Kontexte.

### T005a – Homepage-Farben kompakt und mehrspaltig darstellen

**Abhängigkeiten:** bestehender Homepage-Slice aus T005  
**Bereiche:** `static-site/js/angebote-design.js`, `static-site/css/angebote.css`, `tests/cms-homepage-design.spec.js`

- Die fünf bestehenden Farbfelder mit ihren Labels über gemeinsame Farbzeilen darstellen; vier Verlaufsschalter mit zweiter Farbe, Richtung, Farbstopp und Vorschau vollständig erhalten.
- Ein bis drei Spalten nach Werkzeugcontainerbreite statt pauschal einer Zeile pro Farbe verwenden; auch Splitterbewegungen berücksichtigen.
- Dauerhaft sichtbare Hexausgaben aus gemeinsamen Farbzeilen entfernen, ohne Farbwerte oder native Auswahlmöglichkeiten zu verändern.
- Kompaktheit, Trefferflächen, Labelzuordnung, Spaltenwechsel, Verlaufswirkung und unveränderte Save-Payloads auf vier Ansichten mit isolierten Fixtures prüfen; Screenshots ansehen.

**Abnahme:** TC-F4-02 und TC-F4-03 bestehen; vorhandene Homepage-Fälle bleiben grün. Kein Deployment, keine Live-Schreibzugriffe.

**Status:** abgeschlossen für diesen Darstellungsschritt. Die Homepage-Suite besteht mit 16/16 Tests über alle vier Zielansichten, einschließlich gemessener Spaltenwechsel am Splitter, maximal 300 px Farbfeld-Inhaltshöhe und 14-/16-px-Beschriftung. Die Screenshots aller Zielansichten wurden geprüft. Der gemeinsame Farb-/History-Test über sechs Designer und drei gezielte Wochenplan-Waagenfälle bestehen zusätzlich auf Desktop. Die übrigen T005-Arbeiten bleiben offen; kein Deployment und keine Live-Schreibzugriffe.

### T005b – Gemeinsame Reiter und nutzbare Homepage-Gruppen

**Abhängigkeiten:** gemeinsamer Tab-/Panel-Host aus T004 und Homepage-Slice aus T005  
**Bereiche:** `angebote-ui.js`, `angebote.css`, `cms.js`, bestehende Homepage-/Designer-Tests

- Die bestehende kompakte Capsule-Navigation gemeinsam verwenden; Punkt-Raster und abweichende Designer-Unterstriche entfernen.
- Alle Fachreiter und die schmale Werkzeugauswahl samt Tastatur-/ARIA-Verhalten erhalten.
- Homepage-Gruppenköpfe oberhalb der vollen Feldfläche darstellen; sieben Sichtbarkeitsschalter bei Platz mehrspaltig und mit lesbarer Schrift anordnen.
- Gemeinsame Styles, vier Zielansichten, echte Geometrie, Vorschau und unveränderte Speicherwege prüfen.

**Abnahme:** TC-F2-02 und TC-F13-02 sowie die vorhandenen betroffenen Tests bestehen; Screenshots prüfen.

**Status:** in Arbeit.

### T005c – Vorschauen immer automatisch aktualisieren

**Abhängigkeiten:** vorhandene automatische Preview-Trigger  
**Bereiche:** `cms-klassisch.html`, generierte CMS-Einstiege, `cms.js`, bestehende Designer-Tests

- Aktualisierungsbuttons und Auto-Schalter ausschließlich für Designer-Vorschauen entfernen.
- Entprellte Input-/Change-Vorschau ohne schaltbare Sperre verwenden; Ziele und Speicherwege getrennt halten.
- Alle vier Vorschauziele ohne manuelle Aktion und ohne Live-Schreibzugriff testen.

**Abnahme:** TC-F9-03 und vorhandene Preview-/Payloadtests bestehen.

**Status:** abgeschlossen. TC-F5-11/12 bestehen auf allen vier Zielansichten (8/8); TC-F5-10 besteht auf Desktop und die Angebots-API-Suite besteht mit 63/63 Tests. Keine Live-Schreibzugriffe und kein Deployment.

### T005d – Gemeinsame Orientierung mit Schema-Farben stärken

**Abhängigkeiten:** T005b  
**Bereiche:** gemeinsame Regeln in `angebote.css`, bestehende Homepage-/Designer-Tests

- Gruppenköpfe, aktive Reiter und Informationskontext mit bestehenden semantischen Tokens betonen.
- Keine neue Palette, keine Funktionsänderung und keine Gestaltung des Druckmotivs verändern.
- Kontrast in Hell/Dunkel sowie bestehende Geometrie und Interaktion auf vier Ansichten prüfen.

**Abnahme:** TC-F4-04 und die vorhandenen betroffenen Tests bestehen; Screenshots prüfen.

**Status:** in Arbeit.

### Verbindliche Nacharbeit zu T005b/T005d: Angebote-Akkordeons (R21)

**Bereiche:** gemeinsame UI-Fabrik, Gruppen-CSS, vorhandene CMS-Tests  
**Status:** in Arbeit.

1. Referenzstruktur aus Angebote in der gemeinsamen UI-Quelle nutzen; keine neue CMS-Eigenschaftsauswahl.
2. Bestehende Gruppen und alle Feld-/Aktionszuordnungen als native Akkordeons erhalten.
3. Bereichssprünge, genau eine offene Gruppe und unveränderte Vorschau-/Speicherpfade auf vier Ansichten prüfen.

**Abnahme:** TC-F2-02, TC-F3-02 und betroffene Feld-/Preview-/Payloadregressionen bestehen.

### T005e – Controls und Beschriftungen bündig ausrichten (R22)

**Abhängigkeiten:** T005a  
**Bereiche:** gemeinsame Farbzeilen in `angebote.css`, bestehender Homepage-Farbtest

- Kontrollspalte und Textabstand für Farbfelder und Verlaufsschalter gemeinsam verwenden; Checkboxen darin zentrieren.
- Umbruch, Spaltenraster, Trefferflächen und bestehende Farb-/Verlaufsfunktionen erhalten.
- Echte Kontrollmitten und Textkanten auf vier Ansichten sowie in einer schmalen zweispaltigen Splitterposition messen; Screenshots prüfen.

**Abnahme:** TC-F4-05, TC-F4-02 und TC-F4-03 bestehen.

**Status:** in Arbeit.

### T005f – Undo/Redo in jedem Designziel und nach Speichern erhalten (R23)

**Abhängigkeiten:** T005 und gemeinsame History aus T004  
**Bereiche:** `angebote-design.js`, `cms.js`, vorhandene Homepage-/Waagen-/Designer-/Angebotstests

- Fehlende History-Adapter für globale Homepage, gemeinsame Einstellungen und beide Wochenplan-Waagenprofile ergänzen.
- Zielbezogene Snapshots, bestehenden Vorschauadapter und kompakte gemeinsame History-Aktionen verwenden.
- Historie bei Speichern und späterem Laden/Verwerfen erhalten; nur initiales Laden setzt die Baseline.
- Feldänderungen vor/nach Speichern, schreibfreies Undo/Redo, explizite Rückspeicherung, Profiltrennung, Reset/Verwerfen und neuen Schritt nach Undo prüfen.

**Abnahme:** TC-F7-02/03 und vorhandene History-/Vorschau-/Speicherregressionen bestehen; vier Zielansichten bleiben nutzbar.

**Status:** in Arbeit.

### Aktuelle Layoutkorrektur: Preisschild-Eigenschaften (R24)

**Status:** in Arbeit. **Abnahme:** TC-F4-06 und bestehende Preis-/Marker-/History-Tests.

- Vorhandene Eigenschaftsgruppen mit mindestens 220 px breiten Feldspalten ausrichten.
- Bestehende CMS-/Modellslider auf dieselbe Beschriftungs-/Wertzeile und Sliderzeile normalisieren; Originalcontrols und Handler erhalten.
- Vollständige Farbtexte, gemeinsame lesbare Schrift und tatsächliche Geometrie auf vier Ansichten prüfen.

### Aktuelle Fehlerkorrektur: eigene Stattpreis-Gruppe (R25)

**Abhängigkeiten:** bestehender Objektrahmen und Preisgruppen aus T004  
**Bereiche:** `angebote-design.js`, `angebote-modell.js`, bestehende Preis-/Objekttests

- Fehler mit einem isolierten UI-Test reproduzieren; fremde Preisfelder im Stattpreis-Rahmen nachweisen.
- Sichtbarkeit, Herkunft und Reset auf die eigene Preis-Untergruppe begrenzen; Originalfelder und vollständige Preisschildgestaltung erhalten.
- Gruppenwechsel, Vorschau, Undo/Redo, Feldinventur und Reset-Isolation prüfen.

**Abnahme:** TC-F5-02 sowie vorhandene Preis-/Marker-/History-Fälle bestehen auf vier Zielansichten.

**Status:** in Arbeit.

### Aktuelle Fehlerkorrektur: Vorschau-/Property-Synchronisierung (R26)

**Abhängigkeiten:** gemeinsamer Objektrahmen und vorhandene Vorschau-/History-Adapter  
**Bereiche:** `angebote-vorschau-editor.js`, `angebote-design.js`, `angebote-editor.js`, `cms.js`, gemeinsame Styles und vorhandene UI-Tests

- Ist-Zustand mit isolierter Fünf-Objekt-/Sechs-Designer-Matrix nachweisen; keine Live-Schreibzugriffe.
- Gemeinsamen Objektwerte-Block an die bestehenden Auswahl- und Änderungsadapter binden; Originalgrundwerte erhalten.
- Bidirektionale Feld-/Vorschausynchronisierung, Auswahlwechsel, Undo/Redo, Zieltrennung und Feldinventur prüfen.

**Abnahme:** TC-F5-03 und betroffene Preis-/Property-/History-Fälle bestehen auf vier Zielansichten.

**Status:** abgeschlossen für diese Fehlerkorrektur. Die Sechs-Designer-/Fünf-Objekt-Matrix prüft Vorschauwerkzeuge, direkte Eingaben, unterstützte Maße, unveränderte Grundwerte und History. Freie Elemente und Wochenaktionen verwenden denselben Block; die Wochenaktions-Exaktfelder bleiben synchron. Der mobile Öffnungsadapter klappt das Eigenschaftenblatt zuverlässig auf. Der gemeinsame Vier-Ansichten-Lauf bestand zunächst mit 43/46 Fällen; die drei übrigen Fälle deckten den falschen Menühost der Wochenaktion auf. Nach dessen Korrektur besteht der gezielte Wochenaktionslauf auf allen vier Ansichten mit 4/4, ohne zusätzliche PUTs oder Browserfehler. Damit sind alle 46 ausgewählten Prüffälle nach gezielter Nachprüfung bestanden; dies ist keine vollständige Angebots-Gesamtregression. Kein Deployment.

### Aktuelle Fehlerkorrektur: Kompakte Eigenschaftsraster (R27)

**Abhängigkeiten:** gemeinsamer Objektrahmen und vorhandene responsive Raster  
**Bereiche:** `angebote.css`, gemeinsame Objektfelder und vorhandene Designer-/Angebotstests

- Platznutzung in allen Designerbereichen und Objektgruppen messen; übergroße Abstände und verschachtelte Scrollbereiche erfassen.
- Gemeinsame Layoutursachen korrigieren, kurze Zahlenfelder mehrspaltig und ohne geerbte Flexdehnung anordnen.
- TC-F4-07 auf vier Zielansichten und beim Splitterwechsel prüfen; keine Feld-/Funktionsentfernung und keine Live-Schreibzugriffe.

**Status:** abgeschlossen für diesen Darstellungsschritt. Die isolierte Platzprüfung über zwölf Designerbereiche besteht in 324 Gruppen-/Objektkontexten auf vier Zielansichten ohne Layoutauffälligkeit, Schreibanfrage oder Browserfehler. Der sechs Felder umfassende Geometrieblock benötigt bei 526 px Breite 118 statt 585 px Höhe; bei 274 px Handybreite sind zwei Spalten mit 225 px Inhaltshöhe nutzbar. Die beiden TC-F4-07-Fälle bestehen auf allen vier Zielansichten einschließlich Splitter, Labelachsen, Feldmaßen, erreichbaren Eingaben und sichtbaren Speicheraktionen. Aktuelle Screenshots wurden geprüft; Preis-, Stattpreis- und History-Fälle bleiben nach gezielter Nachprüfung grün. Übergeordnete Shell-/Designabnahme bleibt offen. Kein Deployment.

### Aktuelle Fehlerkorrektur: getrennte Reiter und Objektgruppen (R28–R32)

**Bereiche:** `angebote-ui.js`, `angebote-design.js`, `angebote-vorschau-editor.js`, `angebote-editor.js`, `cms.js`, `angebote.css`, importierte `angebote-ui.css` und bestehende Playwright-Dateien

1. TC-F2-04: vorhandenen Tabmodus für die vier objektbasierten Bereiche verwenden; Originalfeldgruppen nach Look/Vorlagen/Elemente/Ansicht zuordnen und Auswahl erhalten.
2. TC-F5-04: Geometrie atomar in eine eigene, zunächst geschlossene native Gruppe überführen; Auswahlkontext und bestehende Änderungs-/History-Adapter erhalten.
3. TC-F4-08: responsives Objektfeldraster und vollständige Slider-/Farb-/Checkboxzeilen korrigieren; echte Bedienbarkeit und Geometrie statt nur Inputwerte prüfen.
   TC-F5-05: Nutzerfreigabe „unified“ umsetzen: genau eine Geometriegruppe mit synchronen Reglern/Zahlenfeldern und bisherigen Transformationsaktionen; allgemeine Versatz-/Skalierungswerte nur unter Look.
4. TC-F2-04, TC-F5-04, TC-F4-08 sowie betroffene F5-03/F81-Fälle auf vier Zielansichten mit isolierten Daten prüfen und Screenshots sichten; erst danach auf dev veröffentlichen.

**Status:** erste lokale Abnahme mit 28/28 Vier-Ansichten-Fällen und vier Angebotsfällen bestanden, auf dev veröffentlicht. Nachfolgende lokale Nachprüfung abgeschlossen: asynchronen Vorschauaufbau vor der Feldinventur abwarten, den Elemente-Panelhost eindeutig bevorzugen und abhängige Bestandsfälle an die freigegebene Geometriebedienung anpassen. Keine Funktion oder Speicherzuordnung entfernt; keine Live-Schreibzugriffe. Der nachfolgende lokale Stand ist nicht veröffentlicht.

### Aktuelle Fehlerkorrektur: Marker vollständig in der Property-Gruppe (R33)

**Abhängigkeiten:** gemeinsame Objektgruppen R28–R32
**Bereiche:** `angebote-design.js`, `angebote.css`, bestehender TC-F5-02 mit TC-F5-06

1. Marker-Picker, Originalselects und zugehörige Felder als vorhandene Einheit in die Marker-Property-Gruppe übernehmen.
2. Doppelte Selectdarstellung und redundante Zwischenüberschrift vermeiden; Optionen, Originalnodes und Handler erhalten.
3. TC-F5-06 mit Form/Farbwelt, History, Wiederöffnen, Feldinventur und Schreibfreiheit auf vier Ansichten prüfen; aktuelle Screenshots sichten.

**Status:** lokal abgeschlossen. TC-F5-02/06 einschließlich atomarer Markergruppe, Originalselects, History und Feldinventur besteht auf vier Zielansichten.

### Aktuelle Bedienkorrektur: auswahlgebundener Inspector (R34–R35)

**Abhängigkeiten:** getrennte Kontextreiter R28–R32
**Bereiche:** gemeinsame Vorschauauswahl, Objektpanel, Workspace-Styles und bestehende Playwright-Datei

1. Checkbox-/Vorschau-Einzelwahl unmittelbar an den vorhandenen Property-Adapter anbinden; keine neuen Fachwerte oder Speicherwege.
2. Auswahlgruppe unabhängig erreichbar halten und X/Eigenschaften-Umweg nur im freigegebenen CMS-Modus entfernen.
3. TC-F5-07 mit keiner, einer und mehreren Auswahlen, Kontextwechsel und vier Zielansichten prüfen; bisherige Geometrie-/Marker-/History-Fälle erhalten.
4. R35/TC-F5-08: Flächen vom Text-Fallback trennen, eindeutig benennen und ihre Geometrie/History ohne Textfelder prüfen.

**Status:** lokal abgeschlossen. TC-F5-07/08, Kontextwechsel, Geometrie und History bestehen auf vier Zielansichten; keine visuelle Nutzer-Endabnahme behauptet.

### Sichtbarkeit je Getränke-Designvorgabe (R36)

**Abhängigkeiten:** getrennte Auswahl und direkter Inspector R34
**Bereiche:** `angebote-modell.js`, `angebote-design.js`, `angebote-vorschau-editor.js`, `angebote.css`, `api/shared/angebote.py`, bestehende Tests

1. Optionale boolesche Sichtbarkeit in zielgebundenen Anpassungen erhalten und API-Vertrag mit Positiv-/Negativfällen prüfen.
2. Eigenen Sichtbarkeitsreiter mit wiederherstellbaren Listeneinträgen und Ausschluss aus Auswahl/Hitflächen integrieren; Geometrie, History und ausdrückliche Speicherwege erhalten.
3. TC-F5-09 auf vier Ansichten sowie Renderer-/Pflichtfeld-/Vererbungsfälle isoliert prüfen; Screenshots sichten, keine echten Daten schreiben.

**Status:** lokal abgeschlossen, Platzierung gemäß R37 ersetzt. TC-F5-09 besteht auf vier Zielansichten einschließlich Verbleib im Sichtbarkeitsreiter, Canvas-Ausgabe, Undo/Redo, Zieltrennung und isoliertem Speichern/Neuladen. API-Positiv-/Negativfälle bestehen.

### Freigegebener Alternativentwurf lokal (R37–R38)

**Abhängigkeiten:** R34–R36; Mockup-Freigabe „approve-local“
**Bereiche:** gemeinsame Workspace-/Vorschau-/Inspector-Komponenten, Styles und bestehende Tests

1. Eigenen Sichtbarkeitsreiter mit separater Liste integrieren; Bearbeiten von Statusaktionen trennen, aktiven Kontext beim Rendern erhalten.
2. Schmale Bereichsauswahl, eindeutigen Objektkopf und semantische Preisgruppen einbinden; Originalfelder und separate Grundwerte erhalten.
3. TC-F5-09/10 und betroffene Inspector-/Auswahl-/History-Fälle auf vier Zielansichten mit isolierten Daten prüfen und Screenshots sichten. Kein Deployment.

**Status:** lokal umgesetzt und geprüft. Die 72 ausgewählten UI-Fälle sind nach gezielter Nachprüfung bestanden, dazu 62 API-Tests. Der größere Hauptlauf bestand mit 54 Fällen; ein veralteter Exakthöhenvergleich auf dem Touch-Tablet wurde auf die vorgeschriebene Mindesthöhe korrigiert. Danach bestehen die restlichen 17 Tablet-Fälle und 15 erneute Sichtbarkeits-/Gruppen-/History-Prüfungen auf Handy, iPad und Desktop, einschließlich des zuvor unterbrochenen Desktop-Falls. Nach der abschließenden Schrifttoken-Korrektur bestehen zusätzlich 16 Auswahl-/Sichtbarkeits-/Preisgruppenfälle und acht Mehrfachauswahl-/Alignment-/History-Fälle auf allen vier Zielansichten. Aktuelle Screenshots wurden auf allen vier Zielansichten gesichtet. Kein Commit, Push, Deployment oder Live-Schreibzugriff; visuelle Nutzer-Endabnahme bleibt offen.

**Abgrenzung:** Keine vollständige Testsuite. Der zusätzlich angestoßene ältere TC-F60/63/F83-01 scheitert bereits mit unveränderten HEAD-Assets: Eine unsichtbare Palette liefert `repeat(2, minmax(0px, 1fr))`; der Test zählt per Leerzeichen drei statt zwei Spalten. Dieser unabhängig reproduzierte Altfehler wurde nicht mit dieser Änderung behoben.

## T006 – Flyer-Objektbearbeitung und Mehrfachauswahl anbinden

**Abhängigkeiten:** T004, T005  
**Bereiche:** `static-site/js/angebote-vorschau-editor.js`, `static-site/js/angebote-design.js`, `static-site/cms.js`

- Motivklick öffnet das passende Eigenschafts-Panel mit vollständigen Feldern.
- Den direkten Klick/Touch auf jedes geprüfte Vorschauelement testen; ein erfolgreicher Listen-/Checkboxaufruf zählt nicht als Nachweis für die Vorschauinteraktion.
- Navigations- und Ansichtsbuttons in der Desktop- und Touch-Ansicht mit dem gemeinsamen kleinen Radius statt Pillenrundung darstellen und messen.
- Gemeinsame Mehrfachauswahl, Alignment, Undo/Redo, Zoom und Vollbild an den Flyer-Kontext anschließen.
- Mehrfachauswahl auf Touch ohne Shift erreichbar machen.
- Die Mehrfachausrichtung exakt wie Angebote über dieselbe aufklappbare „Gemeinsam ausrichten“-Bedienung, gleiche Aktionen/Reihenfolge und Checkbox-Alternative bereitstellen; sichtbare Mehrfachmodus-Schalter entfernen.
- Gruppen müssen zuverlässig öffnen, schließen und bei Überlauf im vorgesehenen Panel scrollen.
- Keine Funktion durch Ausblenden von Auswahlwerkzeugen oder Properties entfernen.

**Abnahme:** Maus, Tastatur und Touch bedienen dieselben fachlichen Funktionen; wiederholte Mehrfachauswahl erzeugt weder Freeze noch Observer-Schleife.  
**Testfälle:** TC-F3-01, TC-F5-01, TC-F6-01, TC-F6-02, TC-F7-01, TC-F8-01.

## T007 – CMS-Vorlagen, Zielauswahl und getrennte Speicherwege anbinden

**Abhängigkeiten:** T001, T005  
**Bereiche:** `static-site/cms.js`, `static-site/cms.html`, gemeinsame Aktions-/Status-Komponenten

- Stilfamilien, Farbpaletten und Vorlagen über gemeinsame Auswahlkomponenten abbilden.
- 4/6-Auswahl als eigene Segment-Auswahl nur für fachlich passende Sammelflyer zeigen.
- Speichern je Bereich, Standard speichern, Vorlagenaktionen und Zurücksetzen als getrennte Aktionen beibehalten.
- Bestehende Dataverse-Schlüssel/Objekte und Fehlerbehandlung unverändert über den CMS-Adapter verwenden.

**Abnahme:** Speichern/Neuladen/Zurücksetzen in einem Ziel ändert keine anderen Ziele; alle bisherigen Optionen bleiben wählbar.  
**Testfälle:** TC-F9-01, TC-F10-01, TC-F11-01, TC-F15-01, TC-R7-01, TC-R8-01, TC-R10-01.

## T008 – Besprochene Mockup-Konzepte in der Anwendung verifizieren

**Abhängigkeiten:** T005, T006, T007  
**Bereiche:** lokale CMS-Anwendung, `field-matrix.md`; Mockup-Referenz bleibt im detached Worktree

- Kompakte linke Eingaben, gruppierte Properties, Vorschau rechts, klare Werkzeugnavigation und gemeinsame Controls gegen die echte Anwendung prüfen.
- Keine Inline-UI-/Style-/Observer-Patchschicht aus dem Mockup kopieren; dessen Dateien sind nicht Teil des `dev`-Branches.
- Bei Bedarf einen dünnen Review-Einstieg bauen, der dieselben Komponenten/Adapter lädt.
- Interaktives lokales Review nutzt Live-Daten ausschließlich lesend; automatisierte Tests verwenden getrennte Fixtures/Adapter.
- Lokale Save-/Reset-Aktionen bleiben im lokalen Entwurf und dürfen keine Live-Schreibantwort vortäuschen.

**Abnahme:** Besprochene Konzepte sind in der echten Anwendung verifiziert; kein Patch versteckt oder verschiebt produktive Felder.  
**Testfälle:** TC-F1-01, TC-F3-01, TC-F6-02, TC-F11-01, TC-R13-01.

## T009 – Integration, Responsive- und Accessibility-Prüfung

**Abhängigkeiten:** T004, T005, T006, T007, T008  
**Bereiche:** betroffene `tests/*.spec.js`, UI auf vier Zielansichten

- Angebots- und CMS-E2E-Suiten gemeinsam ausführen.
- Alle Zielansichten 375×667, 768×1024, 1280×800 und 686×1095 prüfen.
- Nutzbare Feldfläche, Panel-/Vorschauverteilung, Scrollbereiche, horizontales Überlaufen und echte Trefferflächen messen.
- Tastatur, Fokus, Labels, Kontraste, Touch, Dunkelmodus und reduzierte Bewegung prüfen.
- Payloads und Vorschauen nach Speichern/Neuladen mit der Baseline vergleichen.

**Abnahme:** Alle zugeordneten Testfälle bestehen; keine unzugeordnete Eigenschaft, Konsolenfehler oder bekannten Freeze-Risiken.  
**Testfälle:** TC-R5-01, TC-R6-01, TC-R7-01, TC-R8-01 sowie alle betroffenen TC-F*-Fälle.

## T010 – Lokale Live-Leseprüfung und Nutzerabnahme

**Abhängigkeiten:** T009

- Lokale CMS-Anwendung mit Live-Daten im Lesemodus ausführen und visuell/funktional gegen die vollständige Matrix prüfen.
- Nachweisen, dass lokale Eingaben, Speichern, Verwerfen und Reset keine Live-Schreibanfrage auslösen.
- Fortschritt lokal dem Nutzer zur iterativen Prüfung und Freigabe bereitstellen.
- Kein Dev-/CERT-/PROD-Deployment in dieser Iterationsphase; Remote-Bereitstellung benötigt eine separate spätere Entscheidung.

**Abnahme:** Lokaler Teststand ist freigegeben, Live-Daten wurden ausschließlich gelesen und Änderungen blieben lokal.  
**Testfälle:** TC-R5-01, TC-R13-01, TC-R14-01, TC-R15-01, TC-R16-01 und abschließende fachliche Abnahme der Spezifikation.

## T011 – Objektbezogene Flächen- und Textwerte wirksam machen

**Abhängigkeiten:** T004, bestehender `adjustments`-Adapter und Preview-/History-Integration
**Bereiche:** `angebote-modell.js`, `angebote-design.js`, `angebote-vorschau-editor.js`, `api/shared/angebote.py`, `tests/angebote-paletten.spec.js`, `tests/test_angebote.py`

- Grafikflächen dürfen keine globalen Karten-/Preisfarben als scheinbar individuelle Felder zeigen. Ergänze optionale, pro Flächenobjekt gespeicherte Farbe und Form in `adjustments`; der Renderer wendet die Werte nach Vorlagen-/Preis-Presets an.
- Ergänze für Name, Gebinde, Beschreibung, Pfand und Literpreis einen pro Objekt gespeicherten `font_size`-Override. Die vorhandenen allgemeinen Größenwerte bleiben als Grundwerte unter Look.
- Im Inspector nur die Eigenschaften des gewählten Typs anzeigen: Flächenfarbe/-form, oder eigene Textgröße. Gemeinsame Schriftart/Textfarbe bleiben erreichbar und erhalten einen klaren Geltungshinweis.
- Erweiterungen von API-Normalisierung, Änderungshistorie, Undo/Redo, Vorlagen-/Kachelvererbung und Preview-Adapter erhalten; bestehende IDs und Speicherpfade nicht ersetzen.
- API-Positiv-/Negativtests, tatsächliche Canvas-Pixelisolation für Flächen und Text, Speichern/Neuladen sowie vier Zielansichten für die Textgröße abdecken.

**Abnahme:** TC-F5-11 und TC-F5-12 bestehen; keine anderen Flächen oder Textobjekte ändern sich; der bestehende Preis-/Geometrie-/History-Regressionslauf bleibt grün. Keine Live-Schreibzugriffe und kein Deployment.

**Status:** in Arbeit.
