# Konto: Rückfragen und Rücknavigation

## Umfang

Gezielte Korrektur von TC-KM-08 bis TC-KM-11 der bestehenden
[Spezifikation](./spec.md). Keine fachliche Lösch-, Lastschrift- oder
Authentifizierungsregel wird geändert.

## Ansatz und Dateien

- `static-site/js/dl-confirm.js`: vorhandene Dialogkomponente für
  einaktige Hinweise und optional verwaltete Verlaufseinträge erweitern.
  Abbrechen/Zurück führt niemals die destruktive Bestätigung aus.
  Ein per Button entfernter Eintrag wird vor dem Folgeaufruf abgebaut.
- `static-site/mein-konto.html`: Browser-Rückfragen durch diese Komponente
  ersetzen; gemeinsame Tokens und natürliche Aktionsbreiten verwenden.
  Die interne aufrufende Seite im aktuellen History-Eintrag bewahren,
  eingebettet weiterhin den vorhandenen Schließkanal benutzen.
- `static-site/shop.html`: Konto-Dialog an den vorhandenen Overlay-Verlauf
  anschließen; beim Schließen nur den eigenen Eintrag entfernen.
- `tests/konto-modal.spec.js`, `tests/shop-kundenworkflow.spec.js`:
  Rückfragen, Fehler, Rücksprung, echte Zeigergeometrie und Browser-Zurück
  mit simulierten APIs auf allen vier Zielansichten prüfen.

## Funktionserhalt

| Vorher | Nachher |
|---|---|
| Rückfrage vor `delete_request` mit `confirm:true` | Gleiche Anfrage erst nach ausdrücklicher Bestätigung |
| Abbrechen ohne Kontoänderung | Beibehalten, zusätzlich Android-Zurück auf der Rückfrage |
| Erfolg entfernt die lokale Sitzung und verlässt das Konto | Beibehalten, ein gestalteter Hinweis wird quittiert |
| Eingebettetes Konto meldet Schließen an seinen Aufrufer | Beibehalten, keine Umleitung der aufrufenden Seite |
| Direktaufruf führt immer zur Startseite | Ausdrücklich geändert: vorhandenen internen Aufrufer wiederherstellen |
| Widerruf, Profil, Bestellungen, Kundenkarte | Fachlich unverändert |
