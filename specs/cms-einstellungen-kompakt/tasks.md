# CMS-Einstellungen kompakt + „Nur Dev“ — Tasks

Spec: [spec.md](./spec.md) · Plan: [plan.md](./plan.md)

## Conventions

- Kein Task ist „done“, bevor seine Testfälle (`TC-…`) grün sind.
- Nur Dateien dieser Änderung committen (kein `git add -A`).
- Deployment nur nach dev/TEST.

## Setup

- [ ] T01 Branch `dev` aktuell (`git pull --ff-only`), lokaler Server `http://127.0.0.1:8107`. (—)

## Core Implementation

- [ ] T02 `theme.js`: `dlIstTestUmgebung()` und `dlFlagOn(flags,key,defaultOn)`; Dark-Mode-Auswertung darüber. (TC-F3-01)
- [ ] T03 Verbraucher umstellen: `index.html`, `kiosk.html`, `kiosk-neu.html`, `kiosk-klassisch.html`, `js/kontakt.js`, `js/app.js`, `js/pwa.js`; vorläufige Hostprüfungen entfernen. (TC-F3-02, TC-F3-03, TC-F4-01)
- [ ] T04 `cms.html`: `#cms-panel-settings` neu aufbauen (Gruppen, Feature-Zeilen mit allen 20 IDs plus `-dev`-Haken, Speicherleiste, Lucide-Icons). (TC-F1-01, TC-F2-01, TC-F2-05)
- [ ] T05 `cms.html`: Kontaktdaten im Raster, alle 13 IDs und Texte erhalten. (TC-F5-01)
- [ ] T06 `cms.html`: Lieferanten-Gruppe mit vier Reitern; Karteninhalte unverändert verschieben. (TC-F6-01, TC-F6-02)
- [ ] T07 `css/cms-einstellungen.css`: Tokens, Schalter, Haken, Gruppen, Raster, Reiter, Dunkelmodus, vier Ansichten; Einbindung in `cms.html`. (TC-F1-02, TC-F7-01, TC-F7-02)
- [ ] T08 `cms.js`: `loadFeatureFlags`/`saveFeatureFlags` tabellengesteuert (inkl. neuer Flags und `"dev"`), Dirty-Zähler, Verwerfen, Live-Modus-Ausblendung, Erhalt unbekannter Schlüssel und `"dev"` in Live-CMS. (TC-F2-02, TC-F2-03, TC-F2-04, TC-F3-04, TC-F4-02, TC-F4-03)
- [ ] T09 `cms.js`: Reiterumschaltung der Lieferanten (`role=tab`, `aria-selected`), Gruppen-Öffnungszustand. (TC-F1-03, TC-F6-02)

## Tests

- [ ] T10 `tests/cms-einstellungen.spec.js` anlegen (F1, F2, F5, F6, F7 in vier Ansichten). (TC-F1-*, TC-F2-*, TC-F5-*, TC-F6-01, TC-F6-02, TC-F6-04, TC-F7-*)
- [ ] T11 `tests/nur-dev-flags.spec.js` anlegen (F3, F4: Normalisierung, Startseite/Kiosk auf Test- und Live-Host, Live-CMS). (TC-F3-*, TC-F4-*)
- [ ] T12 `tests/kiosk-getraenke.spec.js`: Schritte „Gruppe und Reiter öffnen“ ergänzen. (TC-F6-03)
- [ ] T13 Regression: `dark-mode-setting`, `kiosk-getraenke`, Specs mit `cmsTab('settings')`. (TC-F6-03)

## Validation & Rollout

- [x] T17 Veraltete Host-Sperren in Startseitenlinks und Shop-Seiten durch die
  gespeicherte `orders`-Freigabe ersetzen; Matrix `true/false/"dev"` auf beiden
  Umgebungen und Fehlerpfad testen. (TC-F3-05)
- [x] T18 Alle 20 Verbraucher einschließlich drei Kiosk-Varianten prüfen;
  fehlende Flag-Weitergabe an Unterseiten und Social-Modul korrigieren und
  automatisiert testen. (TC-F3-06)

Lokale Nachprüfung: 52 Verbrauchertests in vier Ansichten grün; zusätzlich
136 Einstellungs-/Nur-Dev-/Dark-Mode-Regressionstests, fünf
Desktop-Social-Vorschautests und acht API-Isolationstests grün.
Rollout von T17/T18 nach gesonderter Nutzerfreigabe auf Dev/TEST und Main/Live.

Die drei gefundenen Weitergabefehler betreffen Shop-Sichtbarkeit,
Push/Scanner ohne Startseiten-Lader und Social-Poster-Bilder. Die übrigen
Verbraucher verwenden die zentrale Auswertung. Der klassische Kiosk enthält
bereits zuvor keine Drax-/Werbebilder-Reiter; dort wurden die acht
vorhandenen Feature-Reiter geprüft, in beiden aktuellen Varianten alle zehn.

- [ ] T14 Vier Ansichten sichtbar prüfen (Screenshots), kein Überlauf.
- [ ] T15 Commit, `git push origin dev`, TEST-Workflow erfolgreich, geänderte Dateien auf TEST per Abruf bestätigt.
- [ ] T16 Status in Spec auf „Implemented (dev)“ setzen.

## Traceability

| Task | Anforderung | Testfälle |
| --- | --- | --- |
| T02, T03 | F3, F4 | TC-F3-01..03, TC-F4-01 |
| T04, T08 | F2, F4, F3 | TC-F2-01..05, TC-F3-04, TC-F4-02..03 |
| T05 | F5 | TC-F5-01..02 |
| T06, T09 | F1, F6 | TC-F1-01, TC-F1-03, TC-F6-01..04 |
| T07 | F1, F7 | TC-F1-02, TC-F7-01..02 |
