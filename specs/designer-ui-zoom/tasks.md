# Designer-Ansichtsmaßstab — Aufgaben

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md)

## Aktueller Auftrag: nur F4

### P001 – Isolierten Versuch spezifizieren

**Abhängigkeiten:** keine

**Testfälle:** Vorbereitung TC-F4-01..05

**Status:** abgeschlossen.

Zwei echte Beispiele (Sammelflyer und Getränkeangebot), manuelle
100/90/80/70 %, flüchtige Entwürfe und Schutz der Originale definieren.
F1–F3 bleiben ausdrücklich nicht zur allgemeinen Integration freigegeben.

### P002 – Separate Spielwiese und lokale Adapter bauen

**Abhängigkeiten:** P001

**Testfälle:** TC-F4-01..04

**Status:** abgeschlossen.

Bestehenden Editor über eigene Seite und In-Memory-Adapter starten;
Beispielartikel und Bilder mitliefern, keine Authentifizierung oder
Live-Schreibzugriffe. Originalmodule und vorhandene fremde Änderungen nicht
bearbeiten.
Maßstabssteuerung nur unter 600 CSS-Pixeln äußerer Fensterbreite aktivieren;
ab 600 Pixeln ausblenden und ohne Zustandsverlust auf 100 % zurücksetzen.

### P003 – Layout, Livewirkung und Isolation prüfen

**Abhängigkeiten:** P002

**Testfälle:** TC-F4-01..05

**Status:** abgeschlossen (lokale automatisierte Abnahme).

Echte Feld-/Objektänderungen, Canvas-Pixel, Undo/Redo, Beispielwechsel,
lokales Speichern, Reset und Netzwerk-/Speicherisolation auf vier Ansichten
prüfen. Zusätzliche schmale Simulation getrennt von echten Androidtests
ausweisen. Desktop und Tablets ohne Zoom-Schalter bei 100 % sowie die
599/600-Pixel-Grenze mit bearbeitetem Entwurf prüfen. Lokalen Einstieg
öffnen; Deployment nur nach neuer Freigabe.

**Prüfergebnis:** 14 Playwright-Tests bestanden auf `mobile`, `ipad-mini`,
`desktop` und `tablet-hoch`. Darin enthalten sind echte Canvas-Änderungen,
Undo/Redo, flüchtiges Speichern, gesperrte API-/Fremdzugriffe, die zusätzliche
300×534-Simulation und der 599/600-Pixel-Wechsel ohne Entwurfsverlust.
Auf Desktop und Tablets bleiben Auswahl/Reset ausgeblendet und der
Editorfaktor bei 100 %. Beide mobilen Beispiele bei 100/70 % sowie Desktop
visuell geprüft; der lokale Einstieg ist im integrierten Browser geöffnet.
Eine echte Android-Systemzoom-Abnahme ist damit nicht erfolgt. Kein
PROD-Deployment und keine allgemeine Designerintegration.

### P004 – Getrennte Spielwiese auf dev/TEST veröffentlichen

**Abhängigkeiten:** P002, P003

**Testfälle:** TC-F4-01..05 gegen TEST

**Status:** abgeschlossen, ausdrücklich freigegeben.

Nur eigene Spielwiese-Einstiege, JS/CSS, Test und SDD-Dokumente gezielt
committen und über den bestehenden dev-Workflow veröffentlichen. Das alte
abstrakte Mockup, Originaldesigner und PROD nicht verändern. Erfolgreiches
Deployment und ausgelieferte Ressourcen prüfen; die lokale Testmatrix gegen
TEST wiederholen. Keine Live-Datenänderung.

**Prüfergebnis:** Commit `3e37741c` über den
[erfolgreichen TEST-Lauf](https://github.com/jrumpfinger-star/dorfladen-static-web-app/actions/runs/50365149693)
veröffentlicht. [Spielwiese auf TEST](https://proud-dune-05a8bb803.7.azurestaticapps.net/designer-spielwiese.html)
im integrierten Browser geöffnet. Alle 14 Playwright-Tests auch direkt auf
TEST bestanden. Die vier neuen Seitenressourcen und die unveränderten
Originaldateien `cms.js`, `angebote.css` und `angebote-editor.js` stimmen
bytegenau mit dem freigegebenen Git-Commit überein. Das alte Mockup wurde
nicht mit veröffentlicht; keine Änderung an main/PROD oder Live-Daten.

## Zurückgestellter allgemeiner Integrationsentwurf

## Aufgaben

### T001 – Mockup und Maßstabsgrenzen abnehmen

**Abhängigkeiten:** keine

**Testfälle:** — (Gestaltungsfreigabe)

- Mockup mit dem bisherigen Designeraufbau und dem neuen UI-Maßstab prüfen.
- Geltungsbereich, Maßstabstufen, Standard und browserlokale Speicherung
  bestätigen.
- Explizit bestätigen, dass der manuell gewählte kleinere Maßstab eine
  Ausnahme vom UI-Designstandard sein darf.

**Status:** wartet auf Nutzerfreigabe.

### T002 – Gemeinsamen Maßstabsschalter integrieren

**Abhängigkeiten:** T001

**Anforderungen/Testfälle:** F1, TC-F1-01..03

- Bestehende gemeinsame Designer-Hilfe und Workspace-Mounts im aktuellen
  `dev`-Stand verifizieren.
- Zugängliche Maßstabsauswahl, browserlokale Persistenz und Zurücksetzen
  ergänzen.
- Keine Änderung an Fachmodell, API oder Speicherwegen.

**Status:** nicht begonnen.

### T003 – Preview und Fachzustand isolieren

**Abhängigkeiten:** T001, T002

**Anforderungen/Testfälle:** F2, TC-F2-01..03

- Vorhandenen Resize-/Fit-Pfad der Vorschau verwenden.
- Belegen, dass Skalieren weder Feldwerte, Auswahl, History noch Exportdaten
  verändert.
- Live-Vorschau sowie Fokus und Gruppenzustand nach Maßstabwechsel prüfen.

**Status:** nicht begonnen.

### T004 – Vier Viewports und Android-Systemanzeige abnehmen

**Abhängigkeiten:** T002, T003

**Anforderungen/Testfälle:** F3, TC-F3-01..03

- Alle vier Maßstäbe und Projekt-Viewports auf Überlauf, Abschneidung und
  Bedienbarkeit prüfen.
- Mit real erhöhter Android-Anzeigegröße und Bildschirmtastatur testen.
- Betroffene Designerregressionen ausführen und Ergebnisse dokumentieren.

**Status:** nicht begonnen.

## Rückverfolgbarkeit

| Aufgabe | Anforderungen | Testfälle |
| --- | --- | --- |
| T001 | Mockup-Abnahme | — |
| T002 | F1 | TC-F1-01..03 |
| T003 | F2 | TC-F2-01..03 |
| T004 | F3 | TC-F3-01..03 |
