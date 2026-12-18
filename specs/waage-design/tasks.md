# Waagen-Design unter „Design" — Tasks

> Abgeleitet aus [plan.md](./plan.md). Reihenfolge von oben nach unten, sofern
> nicht `[P]`. Eine Aufgabe ist erst erledigt, wenn ihre Testfälle laufen.

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md)
**Mockup:** [waage-design-mockup.html](../../mockups/waage-design-mockup.html) (abgenommen)

## Aktueller Einprofil-Rückbau (F7)

Status: T060–T063 umgesetzt und geprüft. Historische erledigte Aufgaben unten
beschreiben den früheren Zweiprofil-Stand und werden durch F7 ersetzt.
T064 wird über den TEST-Workflow des dev-Commits und ausgelieferte Assets nachgewiesen.

1. T060 Zentrale Legacy-Bereinigung an Modell-/API-Grenzen, ein Ziel und
   erhaltene Standards implementieren — TC-F7-02/03.
2. T061 CMS-Quelle, Designer, Editor, Wochenplan und feste Übertragungsmaße
   umstellen; CMS-Seiten generieren — TC-F7-01/04.
3. T062 Aktive Dokumentation, Mockups und bestehende Tests anpassen.
4. T063 API-/Legacy-/Transfer- und UI-Regressionen auf vier Zielansichten,
   Syntax und CMS-Abgleich prüfen — TC-F7-01…04.
5. T064 Ausschließlich dev/TEST veröffentlichen und Deployment/Assets prüfen.

### Prüfnachweis des Rückbaus

- 128 gezielte Playwright-Fälle bestanden auf mobile, ipad-mini, desktop und
  tablet-hoch: Waagen-UI, Altdaten, Wochenplanausgabe, Kiosk-JPEG/POST-Bytes,
  Objektschutz, Ghost, Undo/Redo und Save/Reload.
- 64 Angebotsvertrags- und 21 Dataverse-API-Tests bestanden.
- JavaScript-Syntax, `git diff --check` und CMS-Funktionsabgleich ohne Fehlstellen.
- Kein vollständiger grüner Gesamtsuiten-Nachweis: Ein breiterer Probelauf
  enthielt ältere F80-Tests mit abgelösten Werkzeugselektoren bzw. ohne
  Canvas-Dokument im Node-VM-Adapter und einen alten CMS-Aktionslistenpfad.
  Diese liegen außerhalb des Rückbaus; die Abnahme verwendet die aktuellen,
  gezielten Bedien-/Ausgabepfade.

## Setup

- [x] T001 Mockup erstellen und abnehmen lassen —
  `TC-F6-01` (Mockup-Variante `TC-WDM-01…04`)
- [x] T002 Zielmodell-Analyse (`targetSizes`, `target !== 'scale'`, Backend-
  Validierungen) — Ergebnis in Plan „Risks"

## Backend

- [x] T010 `api/shared/angebote.py`, `api/angebote/__init__.py`: Ziel `scale_small`
  (800 × 280) in allen Ziel-Mengen, Maßen und Provenienz zulassen;
  `design()` / `save_design()` nehmen optionale `scale_large`, `scale_small` an —
  `F3`, `F4`
- [x] T011 [P] Backend-Test: altes Designdokument ohne `scale_*` lesbar, neues
  mit `scale_*` gespeichert, ungültige Ziele abgelehnt — `TC-F3-01`

## Modell

- [x] T020 `angebote-modell.js`: Ziel `scale_small`, Geometrie in
  `targetTemplate`, `isScale()` statt `target !== 'scale'`, Zielnamen, leere
  Ziele über Hilfsfunktion — `F2`
- [x] T021 `angebote-modell.js`: `blank(kind, defaults, scaleStandards)` belegt
  `target_styles.scale` / `scale_small` nur bei vorhandenem Standard — `F4`
- [x] T022 `scaleImages`: kleines Profil nutzt Ziel `scale_small` — `F2`, `F4`
- [x] T023 `cms-angebote.js`, `angebote-editor.js`: Neuanlage reicht
  Waagen-Standards weiter; Ausgabeziel „Waage klein“; „Designstandards
  übernehmen“ je Ziel — `TC-F4-01`, `TC-F4-02`

## Oberfläche Design

- [x] T030 `angebote-design.js`: `mount` auf Art-Konfiguration verallgemeinern
  (`drinks`, `scale_large`, `scale_small`), Vorschau je Profil, nicht anwendbare
  Felder ausblenden — `F1`, `F2`, `F3`
- [x] T031 `cms-klassisch.html`, `cms.js`: Reiter „Waage groß/klein“ in
  `cfg-section-nav`, Container, `cfgSwitchSection`; Generator + Abgleich —
  `F1`, `TC-F1-01`, `TC-F1-02`
- [x] T032 Wochenplan-Design: Abschnitte `wp-sec-waage-large/-small`
  (Farben, Schriftgröße, Schriftart, Live-Vorschau, Speichern in
  `cms-config wp_waage_design`) — `F5`
- [x] T033 `waageWochenplan` liest `wp_waage_design`; ohne Schlüssel unverändert —
  `TC-F5-01`, `TC-F5-02`
- [x] T034 „Aktion im Querformat“ (`waageAktionBilder`) liest den Standard
  lesend — `F4`

## Tests

- [x] T040 `tests/cms-waage-design.spec.js`: TC-F1…TC-F6 mit gemockter API,
  vier Zielgrößen
- [x] T041 Regression: `cms-angebote-ablauf`, `cms-wochenplan`,
  `cms-waage-werbung`, Backend-Tests

## Validierung & Rollout

- [ ] T050 Build `tools/build-cms-neu.js`, `node tools\pruef-cms-abgleich.js`
- [ ] T051 Nachführung Spec/Plan/Tasks, Abnahmenachweise
- [ ] T052 Commit/Push/Preview nur nach ausdrücklicher Freigabe

## Traceability

| Task | Requirement | Test Cases |
| --- | --- | --- |
| T010, T011 | F3, F4 | TC-F3-01 |
| T020–T023 | F2, F4 | TC-F2-01, TC-F4-01, TC-F4-02 |
| T030, T031 | F1, F2, F3 | TC-F1-01, TC-F1-02, TC-F2-01, TC-F2-02, TC-F3-01, TC-F3-02 |
| T032, T033 | F5 | TC-F5-01, TC-F5-02 |
| T034 | F4 | TC-F4-01 |
| T040, T041 | F6 | TC-F6-01, TC-F6-02 |
