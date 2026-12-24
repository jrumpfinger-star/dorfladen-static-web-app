# Shop, Artikelfreigabe und Kundenkonto — Aufgaben

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md)

## Reihenfolge und Abhängigkeiten

| ID | Aufgabe | Abhängigkeit | Abnahme/Tests |
|---|---|---|---|
| T001 | Bestehende Shop-, Konto-, CMS-, Kiosk- und API-Funktionen erfassen und Vorher-/Nachher-Mapping erstellen | — | TC-F1-01; Mapping geprüft vor Code |
| T010 | Fail-closed gemeinsame JWT-/Adminauth-/IBAN-Helfer implementieren und Schlüssel-Fallbacks entfernen | T001 | TC-F4-04, TC-F9-01..03 |
| T020 | Dataverse-Schemaerweiterung und eindeutige Schapfl-Zuordnung als geschützte, idempotente Migration vorbereiten | T010 | TC-F5-04..05, TC-F10-01 |
| T030 | `shop-account` Self-Service-, Antrag-, Personal-, Mailstatus-, Widerruf- und Löschabläufe implementieren | T020 | TC-F4-01..05, TC-F5-01..05, TC-F6-01..04, TC-F7-01..05 |
| T040 | Register/Login/Verify/Profil/Reset und Shopbestellberechtigung auf aktuellen Kontostatus abstimmen | T010,T030 | TC-F3-01..06, TC-F7-02, TC-F9-02..03 |
| T050 | `shop-order`, `shop-admin`, Pack-/CMS-Modi und Artikelfreigabe-Endpunkte konsequent schützen | T010,T030 | TC-F2-02..03, TC-F3-01..05, TC-F8-04, TC-F9-01,TC-F9-04 |
| T060 | Kundenkonto, Kiosk-Onlinekonten und gemeinsame CMS-/Kiosk-Artikelfreigabe gestalten | T030,T040,T050 | TC-F1-02..03, TC-F5-01..06, TC-F6-03..04, TC-F7-01, TC-F8-01..03 |
| T070 | Kompakte Shopoberfläche aus dem Mockup umsetzen, ohne Bestell-/Historienfunktionen zu entfernen | T001,T040,T050 | TC-F1-02..04, TC-F2-01..04 |
| T080 | Alte Konto-ohne-Bank-Spezifikation und eng betroffene Benutzer-/Betriebsdoku angleichen | T030,T040 | TC-F3-01, TC-F10-03..04 |
| T090 | Offline-API-/E2E-/Viewport-Regression ausführen, alle Testfälle mappen, Änderungen nacharbeiten | T020,T030,T040,T050,T060,T070,T080 | TC-F1-01..04 bis TC-F10-01..04 |
| T100 | Diff/Tests/Gitstatus prüfen und Rollout-Sperren dokumentieren; keine Veröffentlichung oder Dataverse-Ausführung | T090 | TC-F10-02..04 |
| T113 | Mandatssnapshot beim Antrag vervollständigen und geschützte Detail-/Druckabrufe mit getrennter IBAN-Freigabe implementieren | T030 | TC-F5-09..10, TC-F9-06 |
| T114 | Onlinekonten exakt nach Variante A mit drei Reitern, Desktop-Zweispalten, eigener Handy-Kontoseite und Basiskontenanzeige umsetzen; Kundenprofil-Barcode und eindeutige Kontonavigation ergänzen | T060,T113 | TC-F5-07..08a, TC-F5-11..12 |
| T115 | API- und Playwright-Regression der neuen Reiter, Druckansicht, Zugriffsschutz, Basiskonten und Bestandsaktionen auf vier Viewports ausführen | T113,T114 | TC-F1-02..03, TC-F5-07..11, TC-F9-06 |
| T116 | Projektweite Vollbreiten-Vorgabe dokumentieren und die spezifischere 860-px-Begrenzung der Onlinekonten ohne Funktionsänderung beheben | T114 | TC-F5-13 |
| T117 | Alle Lastschrift-Einstellungen in einen gemeinsamen modalen Dialog mit Zahnrad-Einstieg, verwerfbarem Entwurf und explizitem Speichern verschieben | T114 | TC-F5-14..16 |
| T118 | Breitengeometrie, Einstellungen, Lade-/Speicherfehler, Fokus und bestehende Variante-A-Abläufe auf vier Ansichten prüfen | T116,T117 | TC-F5-07..08a, TC-F5-10, TC-F5-13..16 |

## Implementierungsnotizen

### Gezielte Korrektur der Antragsübermittlung

| ID | Aufgabe | Abhängigkeit | Abnahme/Tests |
|---|---|---|---|
| T110 | Fehlenden TEST-Schlüssel mit bestehendem identischen PROD-/Shop-Schlüssel ergänzen, andere Einstellungen erhalten | bestehende Betriebsfreigabe zur Fehlerbehebung | Konfiguration erneut lesen; Verschlüsselungs-Roundtrip ohne Schlüsselausgabe |
| T111 | Technischen Antragsfehler verständlich benennen und bestätigte Übermittlung sichtbar fokussieren; Statusladefehler getrennt behandeln | T030,T060 | TC-F4-06..08 |
| T112 | Gezielte API-/Browserfälle auf vier Ansichten prüfen und TEST-Veröffentlichung kontrollieren | T110,T111 | TC-F4-06..08; keine echten Kundenanträge als Test |

T110 ist durch erneutes Lesen der TEST-Konfiguration und einen
Verschlüsselungs-Roundtrip geprüft; der bestehende Schlüssel wurde
beibehalten. T111 ist lokal durch 27 API-Tests mit 14 Unterfällen sowie
16 gezielte Browserfälle auf allen vier Zielansichten geprüft. Darunter
sind erfolgreiche Übermittlung, Fehler beim nachfolgenden Statusabruf,
Erhalt der Eingaben bei Antragsfehlern und der bestehende Freigabeablauf.
Dabei wurden keine echten Kundenanträge übermittelt.

### Variante A: Onlinekonten mit Mandatsnachweis

1. **Specify:** `spec.md` legt die desktop-/mobile Struktur,
   Basiskonten, Mandatssnapshot, Druckausgabe, sensible IBAN-Grenze und
   Testfälle fest.
2. **Plan:** `plan.md` begrenzt die Arbeit auf die ausgewählte Variante A,
   vorhandene API/Kontoaktionen und Offlineprüfung. Keine Änderung an anderen
   Shop-/Kiosk-Arbeitsabläufen oder Dataverse-Schema.
3. **Tasks:** T113–T115 liefern getrennte, testbare API-, UI- und
   Validierungsschritte.
4. **Implementierung:** Vor dem Code wird `function-map.md` um eine
   Vorher-/Nachher-Zuordnung jeder Onlinekontenaktion ergänzt. Keine
   bestehende Profil-, Auth-, Freigabe-, Schapfl-, Mail-, Widerruf- oder
   Löschfunktion wird aus dem UI entfernt.

- T020 darf Metadatenobjekte beschreiben, aber keine lokale/verbundene
  Dataverse-Umgebung aufrufen. Schemaänderungen bleiben in diesem Auftrag
  unausgeführt.
- T040 verändert den Shop-Checkout, nicht die Berechtigung der
  Mittagessen-, Gerätebestellungs- oder unabhängigen Abhol-APIs.
- T050 erhält Kunden-eigene Bestellabfragen und Kundenaktionen, verlangt
  aber Personalauth für `mode=cms`, Packen, Scannen und Adminpflege.
- T060 verwendet dieselbe Artikelfreigabe in CMS und Kiosk; kein separater
  zweiter Daten-/Editorpfad.
- T090 prüft die vier CSS-Viewports 375×667, 768×1024, 1280×800 und
  686×1095 sowie mobile Grobzeigerbedienung.
- Wenn ein Test eine nicht mockbare Liveverbindung oder echte Nachricht
  herstellen könnte, wird der Test ersetzt/isoliert, nicht ausgeführt.

## Traceability

| Aufgabe | Anforderungen | Testfälle |
|---|---|---|
| T001 | F1,F2,F8 | TC-F1-01; Funktionsmapping |
| T010 | F4,F9 | TC-F4-04; TC-F9-01..03 |
| T020 | F5,F10 | TC-F5-04..05; TC-F10-01 |
| T030 | F4,F5,F6,F7 | TC-F4-01..05; TC-F5-01..05; TC-F6-01..04; TC-F7-01..05 |
| T040 | F3,F7,F9 | TC-F3-01..06; TC-F7-02; TC-F9-02..03 |
| T050 | F2,F3,F8,F9 | TC-F2-02..03; TC-F3-01..05; TC-F8-04; TC-F9-01,04 |
| T060 | F1,F5,F6,F7,F8 | TC-F1-02..03; TC-F5-01..06; TC-F6-03..04; TC-F7-01; TC-F8-01..03 |
| T070 | F1,F2 | TC-F1-02..04; TC-F2-01..04 |
| T080 | F3,F10 | TC-F3-01; TC-F10-03..04 |
| T090 | F1..F10 | all spec test cases |
| T100 | F10 | TC-F10-02..04 |
| T113 | F4,F5,F9 | TC-F5-09..10; TC-F9-06 |
| T114 | F1,F5,F7 | TC-F1-02..03; TC-F5-07..08a, TC-F5-11..12 |
| T115 | F1,F5,F9 | TC-F1-02..03; TC-F5-07..12; TC-F9-06 |
| T116 | F1,F5 | TC-F5-13 |
| T117 | F1,F5 | TC-F5-14..16 |
| T118 | F1,F5 | TC-F5-07..08a, TC-F5-10, TC-F5-13..16 |

## Lokaler Implementierungs- und Prüfnachweis

T001–T080 und T113–T115 sind lokal umgesetzt. T090/T100 beziehen sich auf die nachfolgend
benannten isolierten Prüfungen und die dokumentierte Rolloutgrenze, nicht auf
eine Produktiv- oder rechtliche Freigabe. Der frühere veröffentlichte
Shop-Teilstil ist kein Nachweis für diesen Gesamtworkflow.

### Ausgeführte Automatisierungen

| Prüfbereich | Ergebnis | Zugeordnete Anforderungen |
|---|---|---|
| Offline-API-Regressionsauswahl unten | 79 Tests und 49 Unterfälle bestanden | F3–F9; F2-Serverpreise, Slot-/Tageskonflikte, atomarer Checkout; F10-Schemavorbereitung |
| `shop-kundenworkflow.spec.js` + `shop-redesign.spec.js`, vier Projekte | 64 bestanden | F1/F2-Geometrie und Shopbedienung; F3/F4 Registrierung/Antrag; F5–F8 durchgängiger Kunden-/Personal-/Artikelprozess |
| Vier bestehende Konto-Testdateien, Desktop | 45 bestanden | bestehende Registrierung, Login-/Dienstausfallbehandlung, Profil, Historie, Nachrichten und Storno |
| `test_shop_account.py` nach Mandatssnapshot-/Druckabruf | 30 Tests und 16 Unterfälle bestanden | Zahler-Momentaufnahme, maskierter Detailabruf, Druck-only-IBAN und Staff-Auth vor Dataverse |
| `shop-kundenworkflow.spec.js`, Variante A und Onlinekonto-/Kundenkartenablauf, vier Projekte | 8 bestanden | F5-07..12, F9-06; Basiskonto, Desktop-/Handy-Navigation, Personal-Druckweg und Profilbarcode mit führenden Nullen |
| `konto-profil-bearbeiten.spec.js` + `mein-konto.spec.js`, Desktop | 26 bestanden | Profilnavigation, gespeicherte Profilfunktionen, Login/Logout und bestehende Kontowege |
| Vollbreite, Einstellungsdialog und Variante-A-/Freigabeablauf, vier Projekte | 24 bestanden | TC-F5-07..08a, TC-F5-10, TC-F5-13..16; dynamische Breite/Höhe, Fenstergrößenwechsel, lange Kundenliste, erreichbare Detailaktionen, Dialogspeicherung/-abbruch, Fokus und Lade-/Speicherfehler |
| Snapshot-Sichtprüfung | 36 lokale Screenshots, 52 Snapshot-Artikel, keine JavaScript-Laufzeitfehler | Shop/Konto/Personal/Artikel in Hell/Dunkel auf vier Ansichten; freigegebene Shopreferenz |

T116–T118 sind lokal umgesetzt und mit den 24 genannten Browserfällen
geprüft. Vor der Korrektur belegte der neue Geometrietest bei 1280 px eine
zusätzliche linke Einrückung von 198 px durch die 860-px-Begrenzung.
Nach der Korrektur werden Breite und Höhe bis auf höchstens 1 px
Rundungsabweichung genutzt. Screenshots von Arbeitsbereich und Dialog
wurden auf allen vier Zielansichten sowie der Dialog zusätzlich im
Dunkelmodus geprüft. Alle Schreibwege dieser Tests sind gemockt.

Nach dem letzten Header-/Druckabgleich wurden die 28 betroffenen Shop-,
Checkout- und Kontonavigationsfälle auf allen vier Ansichten erneut bestanden.

Die Browserfälle prüfen insbesondere die tatsächlich aus CMS und Kiosk
geöffneten gemeinsamen Seiten, führende Nullen durch unabhängiges Decodieren
des erzeugten Barcodes, Erhalt von Antragseingaben/Entwürfen/Notizen bei
Fehlern, Teilfehler beim Sammelspeichern, Datei/Paste/Drop/Bildlöschung,
mindestens vier vollständige Anfangskacheln bei 375×667, sichtbare aktive
Artikelfeldfläche sowie Tastatur-/Touch- und Druckzustände.

```powershell
python -m pytest tests\test_shop_account.py tests\test_shop_order_validation.py tests\test_shop_freigabe.py tests\test_shop_setup_schema.py tests\test_konto_profil.py tests\test_konto_ohne_bank.py tests\test_auth_runtime.py tests\test_meine_bestellungen.py tests\test_registrierung_herkunft.py -q

$env:TEST_URL='http://127.0.0.1:8099'
npx.cmd playwright test shop-kundenworkflow.spec.js shop-redesign.spec.js --project=desktop --project=mobile --project=ipad-mini --project=tablet-hoch
npx.cmd playwright test mein-konto.spec.js mein-konto-stornieren.spec.js konto-profil-bearbeiten.spec.js konto-dienstfehler.spec.js --project=desktop
```

Diese Auswahl ist keine Behauptung, die vollständige Repository-Suite oder
sämtliche historischen Dialoge pixelweise abgenommen zu haben. API-Schreib-,
Mail- und Pushwege sind gemockt; echte Kunden-, Bank- und Bestelldaten werden
nicht für Schreibtests verwendet.

### Unausgeführte Betriebsabnahme

Weiter gesperrt bleiben Schemaausführung, Bestandsumstellung, Azure-
Konfigurationsänderung, Commit/Push/Merge und Deployment. Freigegebene
Rechtstexte/Gläubigerdaten, Aufbewahrung, Schlüsselkonfiguration, aktive
Dataverse-Indizes/ETags/Changesets und die kontrollierte echte Scanner-/
Mail-/Kundenabnahme sind die separaten Gates aus [spec.md](./spec.md).
Angegebene Umgebungsvariablen oder vorbereitete Setup-Objekte bedeuten
ausdrücklich nicht, dass die gemeinsame TEST-/PROD-Umgebung bereits bereit ist.
