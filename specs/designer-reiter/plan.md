# Umsetzung

1. `angebote-design.js`: vier semantische Navigationsziele um die bisherigen
   Feldgruppen legen. Bestehende Felder/Handler und Feldinventur erhalten;
   Objektfelder aus globalen Farben in Elemente umordnen. Interne alte
   Gruppennummern bleiben fuer Feldaufbau und Refresh, nicht als UI-Reiter.
   Eine interne Feldbibliothek bewahrt die Originalknoten ausserhalb des
   aktiven Rahmens auf; Refresh stellt offene Rahmen ohne Feldverlust wieder her.
2. `angebote-vorschau-editor.js`: vorhandene Auswahlliste auch im
   Plakat/Einzelflyer verwenden, Eigenschaften aus jeder Zeile oeffnen.
   Dropdown nur in den umgestellten Designern entfernen; intern Auswahl
   weiter synchronisieren. Geometriefelder gemeinsam einrasten.
3. `angebote.css`: containerabhaengige einzeilige Reiter und kompakte
   Elementwerkzeuge mit bestehenden Tokens/Touchmassen. Geteilte Ansicht
   auf 60/40 starten; Originalnavigation anderer Arbeitsbereiche beibehalten.
4. `tests/angebote-paletten.spec.js`: bestehende Helfer an semantische
   Navigation anpassen; fokussierte Navigation/Felderhaltung/Geometrie-
   und vier Ansichten-Tests. Bestehende F78-Klicktests weiter ausfuehren.
5. Bedienhilfe nachfuehren. Auf `dev` committen/pushen, TEST-Workflow
   pruefen und dieselben gezielten Tests gegen TEST ausfuehren.
6. `angebote-editor.js`: Aktionseditor ebenfalls mit vier Reitern,
   Artikelpflege unter Elemente, Gesamtvorlagenauswahl unter Vorlagen.
   `angebote-design.js` partitioniert die vorhandenen Objekt-/Look-Felder
   ohne neue Daten. Telefon-Motivblatt bleibt erhalten.

Keine API-/Datenmigration, kein Produktionsdeploy. Keine entfernten oder
zusammengelegten fachlichen Eigenschaften ausser der explizit freigegebenen
doppelten Elementauswahl.

## Ziehfehler unter Angebote

1. Hohe Testfotos und echte, langsame Maus-Ziehfolgen im bestehenden
   Aktionsablauf reproduzieren; Sonder-/Getraenkeaktion mit Sammel-/Einzelflyer.
2. Gemeinsamen Griff-Start und Einpassung gegen die gerenderten Masse pruefen.
   Nur die betroffenen Pfade korrigieren; Ausgangswerte bleiben kompatibel.
3. Fuer CMS-Artikelbilder getrennte Breite/Hoehe mit neutralem Standard
   erhalten und durch Modell, Renderer, Griffe, Reset und Speichern fuehren.
   Native Getraenkeelemente verwenden weiterhin ihre vorhandenen w/h-Werte.
4. Vier Ansichten, hohe/gedrehte Fotos, beide Ziehrichtungen, freie/feste
   Proportion sowie Undo/Redo und Speicherruecklauf abnehmen.
   Bestehende Standarddesigner nur regressionspruefen; kein neuer UI-Umbau.
5. Korrektur auf dev/TEST deployen und dieselben Mauspfade live verifizieren.

## Eigenschaftenrahmen nach Mockup (F5)

1. Freigegebenes Mockup `mockups/preisschild-panel-mockup.html` umsetzen:
   Gruppen mit Zwischenueberschriften, Hex nur als Quickinfo, Farbzeilen als
   Knoepfe, Slider-Wert rechts in der Beschriftungszeile, Vorlage als Dropdown.
2. Dieselben Regeln auf alle geoeffneten Objekt-Rahmen anwenden (Schrift,
   Bild, Stattpreis, Ersparnismarker); Preis-Rahmen zeigen das gruppierte
   Panel komplett, andere Rahmen behalten ihre Felder.
3. Kompakte Feldnamen und ein responsives Raster fuer kurze Eigenschaften
   sicherstellen; lange Auswahlwerte behalten die benoetigte Zeilenbreite.
4. Verwaiste Testpfade des alten Werkzeuge-Dialogs auf den vier-Reiter-Ablauf
   fuehren (Preisschild-Struktur, Feldbesitz, Preisbild-Farben) und die
   Hex-Assertions auf Quickinfo umstellen. Vorhandene rote Basistests
   (u. a. visuelle Referenzmatrix, alte Dialogpfade) bleiben unberuehrt.
5. Vier Ansichten ohne Ueberlauf pruefen; bestehende Klick-, Zieh- und
   Speicherregressionen muessen gruen bleiben.
6. Commit/Push dev, TEST-Deployment und Live-Abnahme.

Betroffene Dateien: `angebote-design.js` (Panelgruppen, Farb-/Slider-Aufbau,
Panel-im-Rahmen), `angebote.css` (Rahmen- und Farbzeilenregeln),
`angebote-flyer.spec.js`, `angebote-paletten.spec.js`, Dokumentation.

Vorher/nachher: Hex-Zeilen und verstreute Farbfelder entfallen; alle
Feldschluessel, Werte, bedingten Ausblendungen (Radius je Form,
Durchstreichung je Stil) und Schreibvorgaenge bleiben identisch. Das
eigenstaendige Panel bleibt in der Werkzeugsicht ausgeblendet und erscheint
nur im geoeffneten Preis-Rahmen. Es entfaellt keine Funktion.

Betroffene Dateien: gemeinsamer Vorschaueditor (Griffabstand, Breitenstart),
Aktionseditor (seitliche Kante, Reset), Angebotsmodell und Wochenrenderer
(Bildmasse), API-Validierung der neuen optionalen Artikelwerte sowie vorhandene
Aktions-/API-Tests und die Angebotsdokumentation.

Vorher/nachher: Wochenbilder behalten imgScale und Drehung, erhalten neutrale
imgWidth/imgHeight=100; die Einpassung wird vor bewusster Skalierung ausgefuehrt.
Native Getraenkebilder behalten w/h und proportionale Einpassung in die
Bildflaeche; beide Seitengriffe halten die gegenueberliegende Kante.
Auswahlklicks, Touch-Scrollen, Felder, Ausgabeziele, Historie und Speichern
bleiben erhalten. Kleine Auswahlrahmen behalten ihre echte Groesse; nur die
Griffe bekommen einen Mindestabstand gegen gegenseitige Ueberdeckung.
Es entfaellt keine Funktion.
