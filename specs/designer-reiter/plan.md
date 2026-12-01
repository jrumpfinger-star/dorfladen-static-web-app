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
