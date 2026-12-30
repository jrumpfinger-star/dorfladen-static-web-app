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

### Durchgängiger optionaler Lastschriftantrag

| ID | Aufgabe | Abhängigkeit | Abnahme/Tests |
|---|---|---|---|
| T140 | Gemeinsame Konfiguration/Vorprüfung und sichere Mandatsübermittlung aus der Registrierung verwenden; Teilergebnisse ausdrücklich behandeln | T030,T040 | TC-F4-09..12 |
| T141 | Antrag vor E-Mail-Bestätigung von Kopienversand/Freigabe trennen; bestätigten Empfänger vor einmaligem Kopienversand erneut prüfen | T140 | TC-F4-11,14 |
| T142 | Optionale Lastschriftwahl in bestehender Registrierung mit gemeinsamem Konfigurationsabruf, Formularerhalt und Basiskonto-Fallback bei technischer Nichtverfügbarkeit ergänzen | T140 | TC-F4-09,12..13 |
| T143 | Isolierte API- und Vier-Ansichten-Regression für Registrierung, Antrag, E-Mail, Kopie und Personalentscheidung ausführen | T140,T141,T142 | TC-F4-09..14 |
| T144 | Mandatsnachweis von Blob/WORM auf getrennten verschlüsselten Dataverse-Nachweis umstellen; fehlende Setup-/Auditing-/App-User-Voraussetzungen fail-closed prüfen | T030,T140,T141 | TC-F4-15..17; kein Live-Dataverse-Write |
| T145 | Idempotente Nachweistabelle, sensible Felder, aktiven Alternativschlüssel und Dataverse-Concurrency im geschützten Setup vorbereiten und prüfen | T144 | TC-F4-17 |
| T146 | Dataverse-Nachweisspeicher mit verschlüsseltem Dokument, Hash, Create-only, ETag und identischem Retry-Reconcile implementieren | T145 | TC-F4-15 |
| T147 | Konto-/Registrierungs-/Bestätigungs-/Personal- und Druckwege auf persistierten Dataverse-Nachweis umstellen; keine Roh-IBAN außerhalb des autorisierten Druckwegs | T146 | TC-F4-10..16 |
| T148 | Auditstatus, Rechte, Fehler-/Konfliktpfade und Vier-Viewport-Registrierungs-/Freigaberegression offline validieren | T145,T146,T147 | TC-F4-15..17, TC-F10-02..04 |

Die vorherige lokale Validierung von T140–T143 bleibt ein Regression-Baseline;
T144–T148 ersetzen ausschließlich den Evidence-Storage, nicht den Kunden-
Antrags-, E-Mail- oder Personalfreigabevertrag.

Die Dataverse-Setupmigration wird in Tests nur mit HTTP-Fixtures ausgeführt.
TEST/dev und PROD/main können denselben Dataverse-Bestand verwenden. Setup,
Auditaktivierung, App-User-Rechte und echte Datensatzschreibproben werden
nicht automatisch oder in diesem Implementierungsschritt ausgeführt. Eine
gezielte spätere Live-Migration erfordert eine getrennte Freigabe.

### CMS-Zugang zum Kundenshop

| ID | Aufgabe | Abhängigkeit | Abnahme/Tests |
|---|---|---|---|
| CMS-SHOP-1 | Reiter und erhaltenes iframe in der Quelle ergänzen, gemeinsame Tablogik und Generatorzuordnung erweitern | T134 | TC-F5-29 |
| CMS-SHOP-2 | Beide CMS-Ausgaben erzeugen; Menü, Arbeitsfläche und Entwurfserhalt auf vier Ansichten prüfen | CMS-SHOP-1 | TC-F5-29 |

### Reservierungs- und Scrollkorrektur

| ID | Aufgabe | Abhängigkeit | Abnahme/Tests |
|---|---|---|---|
| T119 | Aktiven Nummernschlüssel vor atomischer POST-Anlage prüfen; Idempotenz und Schutz vor Fremdzuordnung erhalten | T030 | TC-F5-17 |
| T120 | Kontoinhalt statt der Detailspalte scrollen; Reiter und Zurückweg außerhalb halten | T116 | TC-F5-18 |
| T121 | Offline-API-/Vier-Ansichten-Tests, ausdrücklich erlaubte gezielte Nummernreservierung und TEST-Veröffentlichung prüfen | T119,T120 | TC-F5-17..18 |
| T122 | Freigabe und vollständigen Mandatsnachweis in vier bestehende, zugängliche Reiter aufteilen; neue Anträge direkt zur kompakten Freigabe führen | T120 | TC-F5-07..11, TC-F5-19 |
| T123 | Vorhandenen Antragsmerker auf tatsächlich neue Anträge vereinheitlichen und an Filter, Kiosk- und CMS-Einstieg sichtbar halten; Fehler und Aktualisierung prüfen | T122 | TC-F5-01, TC-F5-20 |
| T124 | Kundensuche über der Liste festhalten; Listen-Scrollfläche und mobile Zustandswiederherstellung erhalten | T120 | TC-F5-21 |
| T125 | Aktionsbuttons auf natürliche Textbreite begrenzen; Listen-/Reiterbreiten und Bedienmaße erhalten | T122 | TC-F5-22 |
| T126 | Kontotyp-/Statusfilter mit Suche und bestätigtem Alle-Kunden-Wechsel ergänzen; tatsächliche Einkaufsberechtigung für korrekte Statusanzeige liefern | T124 | TC-F5-23 |
| T127 | Rechte Freigabe-Warengruppen nativ klappbar machen und ihren Zustand erhalten; Karten bei tatsächlicher Breite mehrspaltig und offene Editoren vollbreit darstellen | T060 | TC-F8-05..06 |
| T128 | Gruppen-/Entwurfserhalt, Karten-/Editor-Geometrie, TEST-Banner und bestehende Artikel-/Bild-/Speicherwege auf vier Ansichten prüfen | T127 | TC-F8-01..06 |
| T129 | Neu aktivierte Entwürfe bis zur Einzel-Speicherbestätigung separat gruppieren und Sonderregeln beidseitig sichtbar kennzeichnen | T127 | TC-F8-07..08 |
| T130 | Kombinierbaren Kriterienfilter mit gemeinsamen Prädikat, Modalbedienung, Aktivitätszähler und Zurücksetzen ergänzen | T129 | TC-F8-09 |
| T131 | Neue Gruppe, Sammelfreigaben, Teil-/Gesamtfehler, Regel-Badges, kombinierte Filter und Bestandswege auf vier Ansichten prüfen | T129,T130 | TC-F8-01..09 |
| T132 | Zugänglichen Pointer-/Tastatur-Splitter mit Mindestbreiten und dynamischer Anpassung ohne Zustandsverlust ergänzen und prüfen | T127,T130 | TC-F8-10 |
| T133 | Asynchron geladene Produktbilder unverzerrt auf Thumbnail-/Zeilenrahmen begrenzen; Hoch-/Querformat und Spaltenänderung prüfen | T127,T132 | TC-F8-11 |
| T134 | Eigene CMS-Menüs und erhaltene Editor-Einbettungen aus der gemeinsamen Quelle generieren; Auth, Badge, volle Fläche und Entwürfe prüfen | T126,T132,T133 | TC-F5-24 |
| T135 | Beanstandete Einzelartikelgruppen nebeneinander und geschlossene Artikel kompakt anordnen; volle Editorfläche und echte Symbolgeometrie auf vier Ansichten prüfen | T127,T132,T134 | TC-F8-12 |
| T136 | Ausdrücklich abgenommenen kompakten Kundenentwurf mit beiden genehmigten Anzeigen-Zusammenführungen umsetzen; Felder, Aktionen, Info/Fokus und Null-Scroll-Ziel eigenständig/im CMS prüfen | T134 | TC-F5-25 |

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
| Aktueller gesamter `shop-kundenworkflow.spec.js`, vier Projekte nach Verdichtung | 140 bestanden | TC-F5-17..25, TC-F8-01..12 und bestehende Shop-/Konto-/Bild-/Dialogwege |
| Aktueller `test_shop_account.py` | 33 Tests und 23 Unterfälle bestanden | atomare, geschützte Nummernreservierung und verbindliche Einkaufsberechtigung |
| CMS-Funktionserhalt | Betriebsstand vor Änderung gegen neue Betriebsseite sowie gemeinsame Quelle gegen neue Vorschau: jeweils 0 Fehlstellen | TC-F5-24; neue Menüs ohne Verlust bestehender Funktionen |

T119–T120 und T122–T136 sind implementiert und durch die genannten Fälle
lokal geprüft. Insbesondere bleiben fehlgeschlagene neue Freigaben als
Entwurf gruppiert, während nur individuell bestätigte Änderungen wechseln.
Die Mobilprüfung enthält das tatsächliche TEST-Banner-Platzbudget; dabei
wurde die zuvor leicht abgeschnittene Freigabeaktion korrigiert, ohne Schrift
oder Bedienflächen zu verkleinern. Screenshots der CMS-Editoren wurden auf
allen vier Ansichten geprüft; lange neue Menünamen und der Antragsmerker
bleiben innerhalb der Navigation.

Die gesondert abgenommene mobile Kundenverdichtung zeigt alle sieben
Stammdatenfelder, Kontoschalter und beide Profilaktionen ohne Scrollen,
auch im CMS und beim TEST-Banner-Platzbudget. Die Messung des
Konto-Scrollüberschusses beträgt 0 px. Zusätzlich wurden beide CMS-Editoren
mit der echten Lucide-Bibliothek und ausschließlich lokalen Testdaten auf
allen vier Ansichten gerendert und bildlich geprüft, nicht nur mit
geometrischen SVG-Platzhaltern. Einzelartikelgruppen teilen sich die
nutzbare Breite; geöffnete Editoren bleiben vollbreit.
Die CMS-Rahmenprüfung bildet zusätzlich das 28-px-TEST-Banner ab.
`border-box` am CMS-Body verhindert dabei, dass dessen Innenabstand
zur vollen Fensterhöhe addiert und die iframe-Fußkante abgeschnitten wird.

Die ausdrücklich einmal erlaubte echte Nummernreservierung wurde mit der
korrigierten Funktion erfolgreich bestätigt (HTTP 204 und Rücklesen).
Konto-, Mandats-, Freigabe- und Mailprozessfelder blieben dabei unverändert.
Diese Einmalfreigabe ist verbraucht. Alle Browser-Schreibwege bleiben gemockt.

Die Betriebsseite besitzt bereits vor dieser Änderung sachfremde
Abweichungen zur generierten Vorschau. Deshalb wurde ausschließlich das
generierte Menü-/Panel-Delta übernommen, statt diese Unterschiede ungefragt
zu überschreiben. Fremde Änderungen am Basis-CSS und Stilbericht bleiben
unverändert.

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

### Schapfl-Nummer korrigieren (TC-F5-26..28)

Zusatzaufgaben: Vererbungsfehler der Feldtypografie korrigieren (TC-F5-29);
Kundenkarte direkt in Übersicht mit Fehler-/Widerrufsprüfung und lokal
decodierbarem Barcode darstellen (TC-F6-05).

1. Personalaktion mit ETag, Löschsperre, Nummernvalidierung, bestehenden
   Reservierungen und isoliertem Audit-PATCH ergänzen.
2. „Ändern“ und vorhandenen Entscheidungsdialog inklusive Prüfvermerk anbinden.
3. API-Fehler-/Nebenwirkungsprüfungen und vier responsive UI-Prüfungen ausführen.
   Keine echten Kundenänderungen oder Nummernreservierungen zu Testzwecken.

Lokal bestanden: 36 API-Tests mit 37 Subtests sowie 12 gezielte Browserfälle
an vier Ansichten. Nummerndialog und direkte Übersichtskarte an allen vier
Größen als Screenshot geprüft; führende Nullen im Barcode lokal decodiert.

### Konto-Kopf ohne schwebendes X (TC-KM-07)

1. Eigenen Textbutton „Schließen“ nur eingebettet anzeigen und vorhandenen
   Schließablauf wiederverwenden; äußeres X nur für Konto-URLs ausblenden.
2. Gemeinsamen Buttonstil, Titelabstand und vier Ansichten in Hell/Dunkel
   prüfen; direktes Konto, andere Popups und Browser-Zurück erhalten.

Lokal: 12 Button-/Layout-/Direktaufruf-Prüfungen und 12 weitere Konto-
Regressionen bestanden. Drei vorhandene TC-KM-03d-Außenklickfälle für
Bestellstatus scheitern; derselbe Desktop-Fall scheitert nachweislich
auch mit unverändertem HEAD. Kein neuer Fehler des Schließen-Buttons;
dieses fremde Popup-Verhalten bleibt unverändert. Mobile überspringt
TC-KM-03d wie bisher wegen fehlender Außenfläche.

Die erste TEST-Abnahme zeigte eine Überlagerung durch das übergeordnete
TEST-Banner. Der Rahmen berücksichtigt nun dessen gemessene Unterkante
und die verbleibende Höhe. 16 gezielte lokale Prüfungen an vier Ansichten
bestanden, einschließlich Zeiger-Erreichbarkeit, Größenwechsel ohne Banner
und Anmeldung. Vor Freigabe ist zusätzlich dieselbe Live-Abnahme auf TEST
erforderlich.

### Vertikale Warengruppen und sichtbare Artikelspalten

1. TC-F8-06/12 und Funktionserhalt auf die ausdrücklich gewünschte vertikale
   Gruppenfolge nachführen; „Neu hinzugefügt“ ebenso vollbreit erhalten.
2. Gruppenraster einspaltig setzen; innerhalb der Gruppen responsive
   Artikelspalten und vollbreite Editoren unverändert erhalten. Sichtbare
   Trennlinien im Spaltenabstand verwenden, nicht zusätzliche Kartenrahmen.
3. Bestehende Geometrieprüfungen für Gruppenfolge und sichtbare Linien in
   Hell/Dunkel ergänzen; vier Zielansichten sowie Aufklappen, Entwürfe,
   Speichergrenzen, Bilder und Splitter prüfen.

Lokal: acht Layoutprüfungen einschließlich Trennlinien in Hell/Dunkel sowie
20 abhängige Regressionen bestanden, jeweils über alle vier Zielansichten.
Geprüft sind Gruppenfolge, vollbreite Editoren, unabhängiges Einklappen,
neue/ungespeicherte Artikel, Filter, Splitter und begrenzte Bilder.
Alle Schreibwege bleiben lokale Fixtures.

### Shop-Abholzeiten, Einkaufsfreigabe und Kontoaufruf

1. Öffnungszeitabfragen auf Dorfladen begrenzen und die öffentlich belegte
   Dorfladen-/Postfilialen-Konstellation als Regression prüfen (TC-F2-05).
2. Gemeinsamen Freigabestatus aus `shop-account` laden; alle Warenkorb-
   Eingänge einschließlich Wiederbestellung sperren, Fehler und Konto-
   Aktion sichtbar machen; keine Entwürfe löschen (TC-F3-07).
3. Verwaltungslinks nur aus dem Kunden-Shop entfernen (TC-F3-08).
4. Bestehende Kontoseite im zentrierten nativen Shop-Dialog öffnen;
   Schließen, Fokus, History, Bannerfläche und frische Berechtigung danach
   prüfen (TC-F3-09).
5. API-Regression und gezielte Browserfälle an vier Ansichten ausführen;
   nur gemockte Bestellungen verwenden.


### Unausgeführte Betriebsabnahme

Weiter gesperrt bleiben nicht ausdrücklich freigegebene Schemaausführung,
Bestandsumstellung, Azure-Konfigurationsänderung, Merge und Produktivdeployment.
Commit/Push nach `dev` und anschließendes TEST-Deployment dieser Änderungen
sind nach bestandener Prüfung ausdrücklich beauftragt. Freigegebene
Rechtstexte/Gläubigerdaten, Aufbewahrung, Schlüsselkonfiguration, aktive
Dataverse-Indizes/ETags/Changesets und die kontrollierte echte Scanner-/
Mail-/Kundenabnahme sind die separaten Gates aus [spec.md](./spec.md).
Angegebene Umgebungsvariablen oder vorbereitete Setup-Objekte bedeuten
ausdrücklich nicht, dass die gemeinsame TEST-/PROD-Umgebung bereits bereit ist.
