# CMS-Einstellungen kompakt + „Nur Dev“ — Specification

**Status:** Implemented (dev/TEST) — Mockup `mockups/feature-einstellungen-mockup.html`, Freigabe 2026-12-22

**Owner:** Josef Rumpfinger

**Last updated:** 2026-12-22

## Overview

Der CMS-Reiter „Einstellungen“ (`#cms-panel-settings` in `static-site/cms.html`)
besteht aus sieben untereinander stehenden Karten: Features, Funktionen
freischalten (Homepage & Kiosk), Kontaktdaten & Laden-Info sowie je eine Karte
für Bäcker, Metzger Mair, Getränke und Drax. Die Seite ist lang, Beschriftungen
und Bedienelemente sind groß, das Aussehen folgt nicht dem Stil der
überarbeiteten Designer.

Diese Änderung macht die Seite kompakter, gleicht sie an das gemeinsame
Designschema (`dl-design.css`, `docs/ui-designstandard.md`) an und führt den
Haken **„Nur Dev“** ein: Eine Funktion kann nur für die Dev-/TEST-Umgebung
aktiviert werden. Auf der Live-Seite ist sie dann unsichtbar und in der
Live-CMS nicht auswählbar.

Technik: Vanilla HTML/CSS/JS (`cms.html`, `cms.js`, neues `css/cms-einstellungen.css`),
Azure Static Web App. Speicherung unverändert in `cms-config` (Schlüssel
`feature_flags`).

## Goals

- Alle bisherigen Einstellungen, Felder, Hinweise, Speicherwege und IDs bleiben
  erhalten (vollständiger Funktionserhalt, Designstandard §2.8).
- Kompakte, einheitliche Darstellung in drei Gruppen-Kategorien, einklappbar.
- Funktionen lassen sich „nur für Dev“ aktivieren; Live verhält sich dann wie „Aus“.
- Vier bisher nicht einstellbare Kiosk-Reiter werden auffindbar.

## Non-Goals

- Keine neuen Datenfelder für die Lieferanten, keine Änderung an Validierung,
  Test-/Scharf-Umschaltung oder an den Speicher-APIs der Lieferanten.
- Kein Umbau anderer CMS-Reiter, kein Umbau des Designers.
- Keine Änderung von Dataverse-Schema oder Backend (`cms-config`).
- Kein Deployment auf PROD/main.

## Requirements

### F1: Gruppierte, einklappbare Darstellung

#### F1 Description

Die Seite zeigt fünf Gruppen als native `<details>`-Akkordeons: **Allgemein**,
**Homepage**, **Kiosk**, **Laden & Kontakt**, **Lieferanten & Bestellwege**.
Allgemein, Homepage und Kiosk sind geöffnet; Laden & Kontakt und Lieferanten
sind eingeklappt. Der Zustand wird beim Speichern nicht verändert. Auf Desktop
stehen Allgemein und Homepage nebeneinander, die übrigen Gruppen über die
volle Breite; auf dem Handy eine Spalte.

#### F1 Behaviour / Acceptance

- Jede Gruppe zeigt in der Kopfzeile Titel, Icon (Lucide, kein Emoji) und eine
  Kurzzusammenfassung (z. B. „3 an · 1 nur Dev“).
- Mindestens 44 px hohe Kopfzeilen, Tastaturbedienung (Enter/Leertaste) über
  natives `<details>`.
- Kein horizontaler Überlauf bei 375, 686, 768 und 1280 px Breite.

#### F1 Test Cases

- TC-F1-01: Fünf Gruppen vorhanden, Standard-Öffnungszustand wie oben.
- TC-F1-02: Kein horizontaler Überlauf in allen vier Ansichten.
- TC-F1-03: Gruppe lässt sich per Klick auf die Kopfzeile ein-/ausklappen.

### F2: Feature-Zeilen mit Schalter und Haken „Nur Dev“

#### F2 Description

Jede der 16 bisherigen Funktionen plus vier neue Kiosk-Reiter wird als Zeile
mit Icon, Titel, Beschreibung, Ein/Aus-Schalter und Haken „Nur Dev“ dargestellt.
Die bisherigen Element-IDs der Eingabefelder (`feat-push`, `feat-scanner`,
`feat-wp-images`, `feat-post-images`, `feat-tagesinfo-immer`, `feat-darkmode`,
`feat-hp-shop`, `feat-hp-mittag`, `feat-hp-fleisch`, `feat-hp-tagesinfo`,
`feat-k-shop`, `feat-k-mittag`, `feat-k-fleisch`, `feat-k-tagesinfo`,
`feat-k-kontakt`, `feat-k-baecker`) bleiben als `<input type="checkbox">`
erhalten. Neu: `feat-k-metzgerbest`, `feat-k-getraenke`, `feat-k-drax`,
`feat-k-werbebilder`.

Die Beschreibungstexte der bisherigen Funktionen bleiben inhaltlich erhalten.

#### F2 Behaviour / Acceptance

- Schalter = Funktion aktiv. Haken „Nur Dev“ ist nur bei aktivem Schalter
  bedienbar; bei ausgeschaltetem Schalter ist er deaktiviert und nicht gesetzt.
- Wird der Schalter ausgeschaltet, wird auch „Nur Dev“ zurückgesetzt.
- Geänderte, noch nicht gespeicherte Zeilen sind markiert; die feste
  Speicherleiste zeigt „N Änderung(en) nicht gespeichert“, „Verwerfen“ und
  „Features speichern“ (`#settings-save`, `data-action="settingsSave"`).
- „Verwerfen“ setzt alle Zeilen auf den zuletzt geladenen/gespeicherten Stand zurück.
- Nach erfolgreichem Speichern erscheinen die bisherige Rückmeldung
  (`#settings-saved-hint`) und der Toast „Feature-Einstellungen gespeichert!“.
- Mindest-Bedienmaße: Schalter 48×28 px, Zeile ≥ 48 px, Haken-Label ≥ 32 px hoch.
- Handy: Schalter und Haken stehen unter dem Text über die volle Breite.

#### F2 Test Cases

- TC-F2-01: Alle 20 Eingabe-IDs sind im DOM vorhanden und vom Typ checkbox.
- TC-F2-02: „Nur Dev“ ist bei ausgeschaltetem Schalter deaktiviert; Ausschalten
  entfernt den Haken.
- TC-F2-03: Änderung markiert Zeile und aktiviert „Verwerfen“/„Speichern“;
  Verwerfen stellt den Ausgangszustand wieder her.
- TC-F2-04: Speichern sendet `feature_flags` mit korrekten Werten (siehe F4).
- TC-F2-05: Beschreibungstexte der 16 bisherigen Funktionen unverändert vorhanden.

### F3: Umgebungslogik „Nur Dev“ (Sichtbarkeit)

#### F3 Description

„Nur Dev“ gilt für die Dev-/TEST-Umgebung. Eine Funktion mit Wert `"dev"` ist
dort aktiv und auf der Live-Seite deaktiviert (wie `false`). Die Umgebung wird
am Hostnamen erkannt (`witty-island`, `proud-dune`, `dorfladen-test`,
`localhost`, `127.0.0.1`), wie bereits in `js/nur-test.js` und `js/env-banner.js`.

#### F3 Behaviour / Acceptance

- Gemeinsame Hilfsfunktion `window.dlFlagOn(flags, key, defaultOn)` in
  `js/theme.js` (auf allen Seiten geladen), die aus einem Flag-Wert `true`/`false`/`"dev"`
  ein Boolean für die aktuelle Umgebung liefert. Fehlt das Flag, gilt `defaultOn`.
- Alle Stellen, die bisher `flags.xyz===true` prüfen (Homepage, Kiosk, Kontakt-Chat,
  PWA/Push, Scanner, Wochenplan-Bilder, TagesInfo, Dark Mode, Social-Poster),
  verwenden die Hilfsfunktion bzw. eine gleichwertige lokale Normalisierung.
- Bestehende Werte `true`/`false` verhalten sich unverändert.
- Der Schalter `orders` steuert Shop- und Bestellverwaltungslinks auf Desktop
  und Mobil sowie die Sichtbarkeit beider Shop-Seiten: `true` erlaubt die
  jeweilige Umgebung, `false` sperrt sie, `"dev"` erlaubt nur TEST. Frühere
  fest eingebaute TEST-Sperren dürfen eine ausdrückliche Freigabe nicht
  übersteuern. Bei Ladefehlern zeigen die Shop-Seiten einen Fehlerhinweis
  statt Shop-Inhalte. Bestehende Anmeldung und API-Berechtigungen bleiben.
- Auf Live ist ein `"dev"`-Flag in keiner Oberfläche wirksam; Menüpunkte,
  Kiosk-Reiter und Links erscheinen dort nicht.
- In der Live-CMS werden Zeilen mit Wert `"dev"` nicht angezeigt und der Haken
  „Nur Dev“ nicht angeboten. Beim Speichern in der Live-CMS bleiben `"dev"`-Werte
  unverändert erhalten (werden nicht überschrieben).

#### F3 Test Cases

- TC-F3-01: `dlFlagOn` liefert für `true`→true, `false`→false, `"dev"`→true auf
  TEST-Host und false auf Live-Host; Fehlend→`defaultOn`.
- TC-F3-02: Startseite mit `orders:"dev"`: auf TEST sind Shop-Links sichtbar, auf Live nicht.
- TC-F3-03: Kiosk mit `kiosk_shop:"dev"`: Reiter „Abholung“ auf TEST sichtbar, auf Live nicht.
- TC-F3-04: Live-CMS zeigt keine Zeile mit Wert `"dev"` und keinen Haken „Nur Dev“;
  Speichern in der Live-CMS lässt `"dev"`-Werte unverändert.
- TC-F3-05: Shop-Links und beide Shop-Seiten folgen auf TEST und Live den
  Werten `true`, `false` und `"dev"`; eine fehlgeschlagene Konfigurationsabfrage
  zeigt einen ausdrücklichen Fehler ohne Shop-Inhalt.
- TC-F3-06: Alle 20 Feature-Schlüssel werden auf TEST und Live mit
  `true`/`false`/`"dev"` und ihrem Standardwert geprüft. Die zehn Kiosk-Reiter
  werden in allen drei Kiosk-Varianten geprüft. Homepage-Verbraucher,
  Kontakt-Chat, Push/Scanner, Dark Mode, Wochenplan- und Social-Bilder werden
  mit kontrollierten API-Antworten geprüft.
- Push/Scanner müssen die geladenen Flags auch auf Seiten ohne den
  Startseiten-Loader verwenden. Das gemeinsame Social-Modul muss die
  aktuellen Flags im CMS und Kiosk erhalten; ein CMS-Speichern aktualisiert
  diese Quelle unmittelbar. Bestehende Geräte-/Browserbeschränkungen und
  Zeitregeln bleiben zusätzlich wirksam.

### F4: Speicherformat und Rückwärtskompatibilität

#### F4 Description

`feature_flags` bleibt ein JSON-Objekt unter dem Schlüssel `feature_flags` in `cms-config`.
Werte sind `true`, `false` oder neu `"dev"`. Standardregeln bleiben erhalten:
`push`, `scanner`, `post_images` standardmäßig an; `kiosk_baecker`,
`kiosk_metzgerbest`, `kiosk_getraenke`, `kiosk_drax`, `kiosk_werbebilder`
bleiben an, solange nicht ausdrücklich `false`; alle übrigen standardmäßig aus.
Unbekannte Schlüssel im gespeicherten Objekt bleiben beim Speichern erhalten.

#### F4 Test Cases

- TC-F4-01: Ein bestehendes Objekt mit nur `true/false` wird unverändert gelesen
  und erzeugt dieselben Schalterstellungen wie bisher.
- TC-F4-02: Speichern mit „Nur Dev“ schreibt `"dev"`, ohne unbekannte Schlüssel zu verlieren.
- TC-F4-03: Die neuen Kiosk-Reiter sind ohne gespeicherten Wert eingeschaltet.

### F5: Laden & Kontakt

#### F5 Description

Die Kontaktdaten (13 Felder) werden im Raster in der Gruppe „Laden & Kontakt“
dargestellt. IDs (`kontakt-name` … `kontakt-kopie-an`), Hinweise, Speichern
(`data-action="kontaktSave"`) und Rückmeldung bleiben unverändert.

#### F5 Test Cases

- TC-F5-01: Alle 13 Feld-IDs und der Speichern-Button sind vorhanden.
- TC-F5-02: Speichern schreibt wie bisher in `shop_kontakt`.

### F6: Lieferanten & Bestellwege

#### F6 Description

Die vier Lieferantenkarten werden zu einer Gruppe mit vier Reitern (Bäcker,
Metzger Mair, Getränke, Drax Mühle). Jeder Reiter enthält unverändert alle
bisherigen Felder, Hinweise, Test-/Scharf-Hinweise samt Umstellen-Button und
den eigenen Speichern-Button. Alle Element-IDs (`bkcfg-*`, `mbcfg-*`, `gkcfg-*`,
`dxcfg-*`) und `data-action`-Werte bleiben erhalten. Die Formularfelder stehen
im Raster (mehrere Felder je Zeile, wo Platz ist). Die Reiter wechseln nur die
Sichtbarkeit; Eingaben gehen beim Reiterwechsel nicht verloren.

#### F6 Behaviour / Acceptance

- Standardreiter: Bäcker. Reiter sind echte Tab-Elemente (`role="tab"`,
  `aria-selected`).
- Alle Lade-/Speicherfunktionen (`loadBaeckerConfig`, `loadMetzgerBestConfig`,
  `loadGetraenkeConfig`, `loadDraxConfig` usw.) arbeiten unverändert, auch wenn
  ihr Reiter nicht sichtbar ist.
- Bestehender Test `tests/kiosk-getraenke.spec.js` (TC-F12-*) öffnet
  `cmsTab('settings')` und wartet auf `#gkcfg-empfaenger`. Da die Gruppe
  „Lieferanten“ eingeklappt startet, öffnet der Test künftig wie ein Nutzer
  zuerst die Gruppe und den Reiter „Getränke“ (reine Anpassung der Testschritte;
  Prüfungen und erwartete Werte bleiben unverändert).

#### F6 Test Cases

- TC-F6-01: Alle `bkcfg-*`, `mbcfg-*`, `gkcfg-*`, `dxcfg-*`-IDs sind im DOM.
- TC-F6-02: Reiterwechsel zeigt jeweils nur den Inhalt des gewählten Lieferanten;
  eingegebene Werte bleiben beim Zurückwechseln erhalten.
- TC-F6-03: `tests/kiosk-getraenke.spec.js` TC-F12-01 bleibt grün.
- TC-F6-04: Je Lieferant speichert der eigene Button nur dessen Daten.

### F7: Darstellung, Dunkelmodus, Ansichten

#### F7 Behaviour / Acceptance

- Umsetzung mit Tokens aus `dl-design.css` (`--gr`, `--line`, `--mut`, `--r-s`, `--r-m`
  usw.), keine hartkodierten Sonderfarben. Dunkelmodus (`html[data-theme=dark]`)
  lesbar.
- Alle Icons Lucide (`data-lucide`), keine Emoji.
- Vier Ansichten: 375×667, 768×1024, 1280×800, 686×1095 (Touch, DPR 1.75):
  kein horizontaler Überlauf, nichts abgeschnitten.
- Nutzermeldungen (Fehler, Erfolg) in einfachem Deutsch ohne technische Details.

#### F7 Test Cases

- TC-F7-01: Kein horizontaler Überlauf von `#cms-panel-settings` in den vier Ansichten.
- TC-F7-02: Schalter und Haken erfüllen die Mindestmaße.

## Data & Contracts

- `GET/POST /api/cms-config` — unverändert; Schlüssel `feature_flags`:
  `{ "<flag>": true | false | "dev", … }`.
- Neue Flags: `kiosk_metzgerbest`, `kiosk_getraenke`, `kiosk_drax`, `kiosk_werbebilder`
  (bisher bereits im Kiosk-Code ausgewertet, aber nicht einstellbar).
- Hostliste für „Nur Dev“: `witty-island|proud-dune|dorfladen-test|localhost|127.0.0.1`.
- TEST und Live teilen sich denselben `cms-config`-Speicher (geprüft 2026-12-22:
  identische `feature_flags`). „Nur Dev“ wirkt deshalb **clientseitig** über den Hostnamen,
  nicht über getrennte Datenbestände.

## Open Questions

- Keine. Entschieden: Ein/Aus-Schalter bleibt, zusätzlich Haken „Nur Dev“; Gruppen
  einklappbar; Dev-Funktionen in der Live-CMS vollständig ausgeblendet;
  Lieferanten als Reiter in einer Gruppe.

## Traceability

| Anforderung | Mockup | Tests |
| --- | --- | --- |
| F1–F2, F6 | `mockups/feature-einstellungen-mockup.html` | `tests/cms-einstellungen.spec.js` |
| F3, F4 | — | `tests/cms-einstellungen.spec.js`, `tests/nur-dev-flags.spec.js` |
| F5, F7 | `mockups/feature-einstellungen-mockup.html` | `tests/cms-einstellungen.spec.js` |
