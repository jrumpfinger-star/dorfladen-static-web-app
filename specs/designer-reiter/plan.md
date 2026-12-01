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
