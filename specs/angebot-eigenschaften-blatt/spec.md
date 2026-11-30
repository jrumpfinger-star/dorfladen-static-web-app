# Angebot Gestaltung: Kontextmenü, Eigenschaften-Blatt, freie Bildbreite — Specification

**Status:** Entwurf — Umsetzung erst nach Mockup-Abnahme

**Owner:** Dorfladen Oberornau

## Overview

In der Gestaltung dieser Ausgabe liegen zwei Knöpfe („Auswählen und ausrichten",
„Eigenschaften") über der Vorschau und decken das Motiv ab. Der Dialog „Bild
einstellen" verdeckt die Vorschau, sodass man beim Anpassen nicht sieht, was
sich ändert. Bilder lassen sich nur proportional skalieren, nicht in der
Breite allein.

Entschieden (30.11.2026): Kontextmenü + „⋯" in der Zoomleiste; Eigenschaften
als andockbares Blatt mit live wirkenden Reglern; seitliche Griffe +
Verhältnis-Schloss. Mockup: [mockups/angebote-eigenschaften-blatt-mockup.html](../../../mockups/angebote-eigenschaften-blatt-mockup.html)

**Vom Nutzer entschieden: Das neue Verhalten gilt identisch für ALLE Bereiche** —
Aktions-Editor und jede Designvorgabe.

## Die Bereiche (Gesamtbild) — überall identisch

Dieselben Bausteine werden an allen Stellen benutzt; die Änderung gilt
überall gleich:

| Bereich | Heute | Nachher |
| --- | --- | --- |
| **Aktions-Editor → 2 · Gestaltung** (z. B. Sonderangebote KW 49, Waage) | Knöpfe über dem Motiv; „Bild einstellen" als Dialog | Kontextmenü/Langdruck + „⋯"; Blatt rechts gedockt (Handy: unten); seitliche Griffe |
| **Design → Wochenplan**: Homepage-Layout, Flyer / Druck, Waage groß, Waage klein | Knöpfe über der Vorschau | gleich wie Aktions-Editor |
| **Design → Plakate & Flyer**: Plakat, Einzelflyer, Getränkeflyer, Getränke-Einzelflyer, Waage groß, Waage klein, Gemeinsame Einstellungen | Knöpfe über der Designvorschau | gleich wie Aktions-Editor |
| **Design → Homepage**, **Design → HP-Sonderangebote** | Knöpfe über der Vorschau | gleich wie Aktions-Editor |
| **Waage-Design → Reiter Werkzeuge** („Element in der Vorschau", Elementbreite %/Elementhöhe %) | „Eigenschaften"-Knopf über der Vorschau; Griffe nur proportional | Kontextmenü + „⋯"; Blatt rechts gedockt; seitliche Griffe zusätzlich zu den %-Feldern |

Gemeinsame Bausteine (werden einmal geändert, wirken dadurch überall):
Eigenschaften-Leiste und Objekt-Dialog (`angebote-design.js`), Auswahl-Griffe
(`angebote-vorschau-editor.js`), Zoomleiste (`pictureViewport`). Sollte ein
Bereich eine dieser Bausteine nicht nutzen, erbt er das Verhalten nicht — das
wird in T006 je Bereich geprüft (Checkliste in TC-F1-04).

## Goals

- Nichts liegt mehr über dem Motiv; die Vorschau bleibt uneingeschränkt sichtbar.
- Eigenschaften lassen sich öffnen, während die Vorschau sichtbar bleibt, und
  wirken sofort auf das Gesamtmotiv.
- Bilder sind in der Breite allein einstellbar.
- Aktions-Editor und alle Designvorgaben verhalten sich identisch.

## Non-Goals

- Keine neuen Gestaltungs-Regler: Die Felder/Gruppen bleiben dieselben
  (Schrift · Preisschild · Bild); „Elementbreite %/Elementhöhe %" im
  Waage-Design bleiben zusätzlich bestehen.
- Keine Änderung an Speichern, Veröffentlichen, Drucken, Waagenversand, an
  „Als Standard speichern", an den Designvorlagen und an der Auswahl der
  Vorgaben (Homepage, Wochenplan, Plakate & Flyer, HP-Sonderangebote).
- Die Live-Detailvorschau im Dialog entfällt ersatzlos (Gesamtmotiv ist live) —
  Freigabepunkt.

## Entschiedene Zusatzentscheidung (30.11.2026, geändert nach Funktionsprüfung)

Die **Objekt-Eigenschaften-Leiste** („Schrift · Preisschild · Bild") **bleibt
erhalten**: Sie trägt die Design-Herkunft („Aus Vorlage", „Individuell
angepasst" …) und ist ein Öffner für die Blätter — ersatzloses Entfernen hätte
eine Funktion verloren. Sie liegt in der Werkzeugspalte (nicht über der
Vorschau) und wird ruhiger dargestellt. Die zwei schwebenden Knöpfe über der
Vorschau („Auswählen und ausrichten", „Eigenschaften") entfallen; ihre
Funktionen liegen im Kontextmenü bzw. in der Werkzeugspalte.

## Requirements

### F1: Kontextmenü statt Knöpfe über der Vorschau

- Rechtsklick (Maus) bzw. Langdruck ab ~0,5 s (Touch) auf ein Element öffnet
  ein Menü am Element: Ausrichten (links/mitte/rechts), Eigenschaften öffnen,
  Duplizieren, Ebene nach vorn/zurück, Entfernen (mit Rückfrage).
- „⋯" in der Zoomleiste öffnet dasselbe Menü für das gewählte Element (immer
  sichtbarer Anker; ohne Auswahl deaktiviert).
- Die Knöpfe über der Vorschau entfallen in allen Bereichen.
- Menü schließt per Außenklick, Escape und Android-Zurück; Trefferflächen ≥ 44 px.

### F2: Eigenschaften-Blatt statt Dialog

- Desktop: das Blatt dockt rechts neben die Vorschau (Arbeitsansicht „Geteilt"
  bleibt; „Nur Motiv"/„Nur Eingaben" unverändert).
- Handy/Kiosk: das Blatt überlagert unten die Vorschau mit Rastpunkten
  Peek/Halb/Voll (F73-Muster); die Vorschau behält ihre Größe.
- Alle Regler wirken sofort live auf das Gesamtmotiv; Abbrechen (verwirft) und
  Übernehmen (nimmt in die Historie auf) bleiben als Funktionen erhalten —
  Funktionsverlust ist ausgeschlossen (F4).
- Android-Zurück schließt zuerst Kontextmenü, dann Blatt-Rastpunkt Richtung Peek.

### F3: Bildbreite allein

- Zusätzliche Griffe an den seitlichen Mitten eines Bildes ändern nur die Breite.
- Verhältnis-Schloss im Blatt: fest ⇒ Eckgriff skaliert proportional,
  offen ⇒ Eckgriff ändert Breite und Höhe getrennt.
- „Bildbreite %" (Objekt-Blatt) sowie „Elementbreite %/Elementhöhe %"
  (Waage-Design) bleiben als Felder bestehen.

### F4: Funktionserhalt (Vorher/Nachher)

| Funktion | Vorher | Nachher |
| --- | --- | --- |
| Auswählen und ausrichten (Knopf) | über der Vorschau | Kontextmenü / „⋯" |
| Eigenschaften (Knopf) | über der Vorschau | Kontextmenü / „⋯" |
| Schrift/Preisschild/Bild-Leiste (drei hervorgehobene Kästchen) | zweite Kopie der Reiter-Werte | bleibt als ruhige Zeile in der Werkzeugspalte (trägt die Design-Herkunft); nichts mehr über der Vorschau |
| Bild einstellen (Dialog) | modal, verdeckt Vorschau | Blatt, live |
| Live-Detailvorschau im Dialog | ja | entfällt (Gesamtmotiv live) |
| Bild skalieren | nur proportional | proportional, Breite allein, Schloss |
| Elementbreite/Höhe % (Waage-Design) | Felder | unverändert, zusätzlich Griffe |
| Rückgängig/Wiederholen, Speichern | — | unverändert |

## Prüfbreiten

375×667, 768×1024, 1280×800, 686×1095.

## Test Cases

| ID | Prüfung |
| --- | --- |
| TC-F1-01 | Rechtsklick/Langdruck öffnet Menü am Element; „⋯" öffnet es für die Auswahl; ohne Auswahl deaktiviert |
| TC-F1-02 | Menü-Aktionen wirken (Ausrichten, Duplizieren, Ebene, Entfernen mit Rückfrage); die alten Knöpfe existieren nicht mehr |
| TC-F1-03 | Menü schließt per Außenklick, Escape, Android-Zurück |
| TC-F1-04 | Identisches Verhalten in allen Bereichen: Aktions-Editor + jede Vorgabe (Homepage, Homepage-Layout, Flyer/Druck, Plakat, Einzelflyer, Getränkeflyer, Getränke-Einzelflyer, Waage groß, Waage klein, Gemeinsame Einstellungen, HP-Sonderangebote) — je Bereich geprüft; die Kästchen-Leiste bleibt als ruhige Zeile, nichts liegt mehr über der Vorschau |
| TC-F2-01 | Blatt dockt rechts (Desktop) bzw. überlagert unten mit Rastpunkten (Handy) |
| TC-F2-02 | Regler wirken sofort live auf das Gesamtmotiv; Rückgängig erfasst sie |
| TC-F2-03 | Android-Zurück: zuerst Menü, dann Blatt-Rastpunkt Richtung Peek |
| TC-F3-01 | Seitliche Griffe ändern nur die Breite; Schloss steuert den Eckgriff |
| TC-F4-01 | Kein horizontaler Überlauf, Trefferflächen ≥ 44 px auf allen vier Breiten |

## Traceability

| Requirement | Test Cases |
| --- | --- |
| F1 | TC-F1-01…04 |
| F2 | TC-F2-01…03 |
| F3 | TC-F3-01 |
| F4 | TC-F4-01 |
