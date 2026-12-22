# Feature-Flags nach Umgebung trennen — Specification

**Status:** Implemented and deployed to Dev/TEST and Live

## Overview

Dev/TEST und Live verwenden derzeit denselben Dataverse-Eintrag
`cms-config.feature_flags`. Dadurch können in Dev gespeicherte Änderungen die
Live-Website beeinflussen. Die Umgebungslogik `"dev"` blendet Dev-only-Features
auf Live aus, trennt aber den gespeicherten Zustand nicht.

Diese Änderung trennt ausschließlich die Feature-Flags. Andere
`cms-config`-Werte bleiben weiterhin gemeinsam. Live verwendet weiterhin
`feature_flags`; Dev/TEST verwendet einen eigenen Eintrag `feature_flags_dev`.
Falls dieser noch nicht existiert, liest Dev zunächst den bisherigen
`feature_flags`-Wert. Beim ersten Speichern wird der aus der Dev-Oberfläche
gesendete Stand unter `feature_flags_dev` gespeichert, ohne `feature_flags` zu
ändern.

## Goals

- Speichern von Feature-Flags in Dev/TEST darf den Live-Flag-Eintrag nicht
  verändern.
- Live und Dev erhalten nach der ersten Dev-Speicherung unabhängige
  Feature-Flag-Werte.
- Bestehende CMS-Clients verwenden weiterhin das API-Feld `feature_flags`.
- Der bisherige Dev-Stand bleibt als Ausgangsbasis erhalten.

## Non-Goals

- Keine Trennung anderer CMS-Konfigurationen oder Dataverse-Daten.
- Keine Änderung des bestehenden Feature-Flag-Formats (`true`, `false`,
  `"dev"`).
- Kein automatisches Kopieren oder Ändern von Dataverse-Daten außerhalb des
  normalen ersten Speicherns aus Dev.
- Kein Live-Deployment ohne ausdrückliche Nutzerfreigabe; die Freigabe für
  diesen Release wurde erteilt.

## Requirements

### F1: Serverseitige Umgebungserkennung

Die API bestimmt die Umgebung anhand des von Azure Static Web Apps
weitergereichten öffentlichen Request-Hosts (`X-Forwarded-Host`, ersatzweise
`Host`/Request-URL), nicht anhand eines vom Browser gesendeten Query- oder
Body-Felds.
Die bekannten Dev/TEST-Hosts entsprechen der vorhandenen Erkennung:
`witty-island`, `proud-dune`, `dorfladen-test`, `localhost` und `127.0.0.1`.
Unbekannte Hosts gelten standardmäßig als Live, damit Dev-Werte nicht durch
eine unerkannte Umgebung verwendet werden.

**Testfälle**

- TC-F1-01: Bekannte Dev/TEST-Hosts werden als Dev erkannt.
- TC-F1-02: Live- und unbekannte Hosts werden als Live erkannt.
- TC-F1-03: Ein vom Client übermittelter Umgebungswert ändert die serverseitige
  Zuordnung nicht.

### F2: Getrennte Lese- und Schreibpfade

- Live liest und schreibt intern `feature_flags`.
- Dev/TEST liest und schreibt intern `feature_flags_dev`.
- Solange `feature_flags_dev` noch nicht existiert, liefert Dev den bestehenden
  Wert von `feature_flags` als Ausgangsbasis.
- Nach der ersten Dev-Speicherung liest Dev ausschließlich
  `feature_flags_dev`.
- Die API liefert für beide Umgebungen denselben öffentlichen Feldnamen
  `data.feature_flags`; der interne Dev-Schlüssel wird nicht offengelegt.
- GET mit `full=true` muss denselben umgebungsspezifischen Flag-Wert liefern,
  ohne den internen Dev-Schlüssel als separate CMS-Einstellung anzuzeigen.
- POSTs für andere `cms-config`-Schlüssel bleiben unverändert gemeinsam.

**Testfälle**

- TC-F2-01: Live-GET liefert `feature_flags`; Live-POST ändert ausschließlich
  `feature_flags`.
- TC-F2-02: Dev-GET ohne Dev-Eintrag fällt auf `feature_flags` zurück.
- TC-F2-03: Erster Dev-POST speichert unter `feature_flags_dev` und lässt
  `feature_flags` unverändert.
- TC-F2-04: Nach der ersten Dev-Speicherung liefert Dev ausschließlich den
  Dev-Eintrag, auch wenn Live-Flags später geändert werden.
- TC-F2-05: Dev- und Live-POSTs anderer CMS-Schlüssel behalten das bisherige
  gemeinsame Speicherverhalten.
- TC-F2-06: Normaler GET und `full=true` geben keine interne
  `feature_flags_dev`-Einstellung aus.

### F3: Rückwärtskompatibilität und Datenintegrität

- Bestehende Aufrufer dürfen unverändert `feature_flags` lesen und schreiben.
- Der JSON-Wert, unbekannte Feature-Schlüssel und Werte `true`, `false` sowie
  `"dev"` bleiben unverändert erhalten.
- Fehler beim Speichern oder Lesen müssen als API-Fehler sichtbar bleiben; ein
  fehlgeschlagener Schreibvorgang darf nicht als Erfolg gemeldet werden.

**Testfälle**

- TC-F3-01: Bestehende Flag-Objekte einschließlich unbekannter Schlüssel werden
  unverändert zurückgegeben.
- TC-F3-02: Ein fehlgeschlagener Dev-POST verändert den Live-Eintrag nicht und
  wird als Fehler zurückgegeben.

## Acceptance

- Alle Testfälle TC-F1-01 bis TC-F3-02 bestehen.
- Bestehende CMS- und Feature-Flag-Tests bleiben grün.
- Kein Test schreibt in ein echtes Dataverse.
- Die Änderung wurde zuerst auf Dev/TEST und nach gesonderter Freigabe auch auf
  Live veröffentlicht. Es wurde keine Dataverse-Migration ausgeführt.
