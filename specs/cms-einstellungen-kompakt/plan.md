# CMS-Einstellungen kompakt + „Nur Dev“ — Implementation Plan

Spec: [spec.md](./spec.md) · Mockup: [feature-einstellungen-mockup.html](../../mockups/feature-einstellungen-mockup.html)

## Constitution Check

- Spec first: Spec liegt vor, keine offenen `[NEEDS CLARIFICATION]`.
- Tests sind der Vertrag: Playwright-Spezifikationen decken F1–F7 in allen vier Ansichten ab.
- Keine Geheimnisse; keine Build-Artefakte.
- Nutzermeldungen auf einfachem Deutsch, bestehende Toasts werden weiterverwendet.
- Vier Ansichten (375×667, 768×1024, 1280×800, 686×1095 Touch/DPR 1.75).
- Deployment nur auf dev/TEST.

## Technical Approach

1. **Gemeinsame Normalisierung** in `static-site/js/theme.js` (auf allen betroffenen
   Seiten bereits geladen): `window.dlIstTestUmgebung()` und
   `window.dlFlagOn(flags, key, defaultOn)`. Wert `"dev"` zählt nur auf Testhosts als an.
   `theme.js` führt die eigene Dark-Mode-Prüfung (`fromFlags`) darüber aus.
2. **Verbraucher umstellen** (nur die Auswertung, kein Verhaltenswechsel für `true/false`):
   `index.html`, `kiosk.html`, `kiosk-neu.html`, `kiosk-klassisch.html`, `js/kontakt.js`,
   `js/app.js`, `js/pwa.js`, `js/social.js` (soweit Flags gelesen werden), `cms.js`
   (Wochenplan-Bilder). Die vorläufigen Hostprüfungen aus dem Commit „Shop nur auf TEST“
   (`isStaging`, `TEST_UMGEBUNG`) werden durch die gemeinsame Funktion ersetzt;
   `js/nur-test.js` wertet für beide Shop-Seiten ebenfalls `orders` über
   `dlFlagOn` aus, statt Live unabhängig vom CMS zu sperren. Während des Ladens
   bleibt der Inhalt verborgen; bei Fehlern erscheint ein ausdrücklicher
   Hinweis. `theme.js` wird dafür vor diesem Skript geladen.
   Die vorhandene Konfigurationsabfrage in `theme.js` stellt ihre Flags samt
   Bereitschafts-Promise auch Push/Scanner auf Unterseiten und dem
   Social-Modul bereit. CMS-Laden und -Speichern aktualisieren die gemeinsame
   Flag-Quelle. Vor dem Social-Vorschaurendern wird die erste Abfrage
   abgewartet; bestehende synchrone Teilen-Abläufe bleiben unverändert.
3. **Einstellungsseite neu aufbauen** in `cms.html`: dieselben Eingabe-IDs, neue
   Struktur aus `<details>`-Gruppen; Feature-Zeilen als wiederholte Struktur
   (Checkbox `feat-*` bleibt als Eingabe, visuell als Schalter; ein zusätzliches
   Checkbox `feat-*-dev` für „Nur Dev“).
4. **Laden/Speichern** in `cms.js`: `loadFeatureFlags`/`saveFeatureFlags` lesen und schreiben
   über eine Tabelle (Schlüssel ↔ Element-ID ↔ Standardwert). Zusätzlich: Dirty-Zähler,
   „Verwerfen“, Live-Modus-Ausblendung. Unbekannte Schlüssel und `"dev"`-Werte, die in der
   Live-CMS nicht sichtbar sind, bleiben beim Speichern erhalten.
5. **Lieferanten-Reiter**: vier bestehende Kartenkörper werden in Reiter-Panels
   verschoben (IDs, Handler und `data-action` bleiben). Kleiner Reiter-Umschalter
   im Stil der Designer-Reiter; Test-/Scharf-Hinweise bleiben je Panel.
6. **Stil**: neues `static-site/css/cms-einstellungen.css` (Tokens aus `dl-design.css`,
   Dunkelmodus), eingebunden in `cms.html` nach `angebote.css`. Altes `.feat-slider`-CSS
   in `cms-base.css` bleibt unangetastet (andere Stellen könnten es nutzen).

## Key Decisions

- **„Nur Dev“ wirkt clientseitig über den Hostnamen**, weil TEST und Live denselben
  `cms-config`-Speicher teilen (geprüft). Kein Backend-Umbau.
- **Ein/Aus-Schalter bleibt**, „Nur Dev“ ist ein zusätzlicher Haken (Nutzerentscheidung).
- **Live-CMS blendet Dev-Zeilen vollständig aus** (Nutzerentscheidung).
- Lieferanten als Reiter in einer Gruppe (Nutzerfreigabe). Keine Wertezusammenlegung.
- Wert-Semantik rückwärtskompatibel: nur `true/false/"dev"`.

## Architecture

```text
cms-config (feature_flags: true|false|"dev")
        │ GET
        ▼
 theme.js: dlFlagOn(flags,key,default)  ← Hostprüfung (TEST/Live)
        │
 ┌──────┼───────────────┬───────────────┐
 ▼      ▼               ▼               ▼
index  kiosk*.html   kontakt.js/app.js  cms.js (Einstellungen)
                                         └ Live-CMS: Dev-Zeilen ausgeblendet
```

## File-Level Change Map

| Datei | Änderung |
| --- | --- |
| `static-site/js/theme.js` | `dlIstTestUmgebung`, `dlFlagOn`; Dark-Mode-Lesen darüber |
| `static-site/index.html` | Flag-Auswertung über `dlFlagOn` (orders, mittagstisch, fleisch_home, tagesinfo_*) |
| `static-site/kiosk.html`, `kiosk-neu.html`, `kiosk-klassisch.html` | Tab-Freigabe über `dlFlagOn`; vorläufige Hostprüfung entfällt |
| `static-site/js/kontakt.js` | `kiosk_kontakt` über `dlFlagOn` |
| `static-site/js/app.js`, `js/pwa.js` | Flags `push`, `scanner`, `wp_images` über `dlFlagOn` |
| `static-site/cms.js` | `loadFeatureFlags`, `saveFeatureFlags`, Reiter-Logik, Dirty/Verwerfen, Live-Modus |
| `static-site/cms.html` | Neuaufbau `#cms-panel-settings` (Gruppen, Zeilen, Reiter), neue IDs |
| `static-site/css/cms-einstellungen.css` | neu |
| `tests/cms-einstellungen.spec.js` | neu (F1–F7, vier Ansichten) |
| `tests/nur-dev-flags.spec.js` | neu (F3, F4 Normalisierung und Wirkung auf Startseite/Kiosk) |
| `tests/kiosk-getraenke.spec.js` | Testschritte: Gruppe und Reiter öffnen |
| `tests/dark-mode-setting.spec.js` | ggf. nur falls Selektor betroffen (ID bleibt) |

## Test Strategy

- Playwright mit gemockter `/api/**` (keine Live-Daten, keine Schreibzugriffe).
- Hostabhängiges Verhalten: Host-Auflösung per `--host-resolver-rules` oder Aufruf über
  `127.0.0.1` (Test) bzw. simuliertem Live-Hostnamen (Live).
- Projekte mobile / ipad-mini / desktop / tablet-hoch; Geometrieprüfungen
  (Überlauf, Schaltergröße) pro Projekt.
- Regression: `tests/dark-mode-setting.spec.js`, `tests/kiosk-getraenke.spec.js`,
  weitere Specs, die `cmsTab('settings')` öffnen.

## Risks & Mitigations

| Risiko | Gegenmaßnahme |
| --- | --- |
| Eine übersehene Flag-Auswertung behandelt `"dev"` als „aus“ oder „an“ | Zentrale Suche nach `feature_flags`/`_dlFeatureFlags`; Test mit `"dev"` auf Live-Host für alle Verbraucher |
| Lieferanten-Felder werden durch Reiter unsichtbar (Tests) | IDs bleiben, Reiter nur `hidden`; Test-Schritte angepasst |
| `"dev"`-Wert geht beim Speichern in Live-CMS verloren | Werte aus `_featureFlags` bleiben Basis; Dev-Zeilen werden nicht überschrieben (TC-F3-04) |
| Alte Browser-Caches der Kiosk-Geräte (`k-tab-flags`) | Cache speichert bereits normalisierte Werte; Version-Query an JS-Dateien erhöhen |
| Live liest versehentlich neuen Wert `"dev"` mit altem Code | Live-Code wird erst bei Freigabe aktualisiert; bis dahin wird `"dev"` nicht gespeichert, weil nur Dev-CMS es setzen kann und Dev-Flags geteilt sind — **Hinweis**: Wert `"dev"` im gemeinsamen Speicher ist für alten Live-Code „nicht true“ = aus (gewünscht) |

## Rollout

1. Umsetzung im Worktree `dl-designer-blueprint-dev`, Branch `dev`.
2. Lokale Prüfung der vier Ansichten, gezielte Playwright-Läufe.
3. Commit (nur eigene Dateien), Push `origin dev`, TEST-Workflow abwarten, Dateien auf TEST prüfen.
4. Kein main/PROD ohne ausdrückliche Freigabe.
