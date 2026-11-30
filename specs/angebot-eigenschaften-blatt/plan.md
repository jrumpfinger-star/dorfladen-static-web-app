# Angebot Gestaltung: Kontextmenü, Eigenschaften-Blatt, freie Bildbreite — Plan

**Spec:** [spec.md](./spec.md) · **Mockup:** [mockups/angebote-eigenschaften-blatt-mockup.html](../../../mockups/angebote-eigenschaften-blatt-mockup.html)

## Architektur

- **Einmal bauen, überall wirken:** Die drei Bausteine (Objekt-Dialog in
  `angebote-design.js`, Auswahl-Griffe in `angebote-vorschau-editor.js`,
  Zoomleiste in `pictureViewport`) teilen alle Bereiche. Die Änderung erfolgt
  in diesen Bausteinen, sodass Aktions-Editor und jede Designvorgabe
  (Homepage, Wochenplan, Plakate & Flyer, HP-Sonderangebote) identisch
  bedient wird. Die Objekt-Eigenschaften-Leiste (`data-object-properties`)
  bleibt als ruhige Zeile in der Werkzeugspalte — sie trägt die
  Design-Herkunft („Aus Vorlage / Individuell angepasst / Gespeicherte
  Gestaltung"); ihre Knöpfe und die Kontextmenü-Aktion „Eigenschaften
  öffnen" rufen denselben Dialog auf.
- **Kontextmenü (F1):** Die über der Vorschau liegenden Knöpfe entfallen. Ein
  Menü (`role="menu"`, Einträge ≥ 44 px) öffnet per `contextmenu`-Ereignis und
  Langdruck-Timer (500 ms; `pointerdown`/`pointerup`/`pointercancel`; Griffe
  ausgenommen, damit Verschieben nicht kollidiert). Position am Element, im
  Arbeitsbereich geklemmt. „⋯" sitzt in der bestehenden Zoomleiste. Verlauf
  wie bei Dialogen (`history.pushState`; popstate schließt zuerst Menü, dann
  Blatt-Rastpunkt).
- **Eigenschaften-Blatt (F2):** Der Objekt-Dialog (`open()`) wird zum Blatt:
  Desktop = rechts neben `.an-split-picture` gedockt (Arbeitsansichten
  „Geteilt/Nur Eingaben/Nur Motiv" bleiben), Handy = Overlay unten mit
  Rastpunkten (F73-Muster, `data-sheet-rest` peek/half/full). Inhalt bleibt
  die Gruppenlogik (Schrift · Preisschild · Bild); Regler binden direkt an
  die vorhandenen Felder und wirken live; Abbrechen/Übernehmen bleiben
  erhalten (Funktionserhalt); `undo`/`redo` bleibt.
- **Griffe (F3):** In `sizeHandles`/`handlePoints` kommen zwei seitliche
  Griffe (nur Bild) hinzu; der Eckgriff respektiert das Verhältnis-Schloss
  (Zustand im Dokument). „Bildbreite %" und die Waage-Felder
  „Elementbreite %/Elementhöhe %" bleiben.

## Dateiänderungen

| Datei | Änderung |
| --- | --- |
| `static-site/js/angebote-design.js` | Knöpfe entfernen, Kontextmenü, Blatt statt Dialog, „⋯" in Zoomleiste, Schloss |
| `static-site/js/angebote-editor.js` | Blatt-/Langdruck-Integration, popstate-Reihenfolge |
| `static-site/js/angebote-vorschau-editor.js` | seitliche Griffe |
| `static-site/css/angebote.css` | Menü-, Blatt-, Griff-Styles (auch im CMS-Kontext prüfen) |
| `tests/angebot-eigenschaften-blatt.spec.js` | neue Tests TC-F1…F4 |
| `specs/angebot-eigenschaften-blatt/*` | Spec, Plan, Tasks |

## Risiken

- Bereichsabdeckung: Ein Bereich könnte die Bausteine nicht nutzen und das
  Verhalten nicht erben — TC-F1-04 prüft jeden Bereich einzeln.
- Touch-Kiosk: Langdruck nur auf dem Element, nicht auf Griffen.
- Verlauf: Menü und Blatt als Ebenen im Browserverlauf (Muster existiert).
