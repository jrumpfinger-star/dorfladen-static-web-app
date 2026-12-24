# Shop und Bestellabwicklung — Implementierungsplan

**Spec:** [spec.md](./spec.md)
**Funktionsmapping:** [function-map.md](./function-map.md)

> **Status:** Fachanforderungen sind abgestimmt. Die serverseitige Status- und
> Packlogik sowie die Statusfolge in Shop-Admin, Kiosk und CMS sind teilweise
> umgesetzt. Barcode- und SEPA-Gates, gemeinsame interne Komponente,
> Restumfang/Regression und vollständige Viewport-Abnahme sind noch offen.

### Abgegrenzter TEST-Stand

- Statusfolge, finale Packpositionen/Summe, Null-Lieferungsstorno und
  bestätigte Schapfl-Korrektur sind in beiden Status-APIs angebunden.
- Shop-Admin, CMS und Kiosk verwenden dieselbe Statusfolge, aber noch nicht
  dieselbe eingebettete Arbeitskomponente.
- Fakturierte Bestellungen bleiben auch im Kundenshop offen. Beide
  Fortschrittsanzeigen verwenden die fachliche statt der numerischen Folge;
  Nachrichten bleiben möglich, die Kundenselbststornierung bleibt gesperrt.
- Fehlmengen umfassen vollständige Ausfälle und Teilmengen. Für die
  Kundenübersicht werden die tatsächlich gespeicherten Serverpositionen und
  die Serversumme verwendet, nicht ein zweites Browser-Rechenergebnis.
- Versandfehler können im aktuellen Browserablauf bewusst erneut ausgelöst
  werden. Eine persistente Outbox über Seitenneuladen hinweg fehlt weiterhin.
- Der Nutzer hat das TEST-Deployment ausdrücklich freigegeben. Keine
  Produktionsfreigabe, Schapfl-Testscan-/Barcodefreigabe oder SEPA-Freigabe
  ist damit verbunden. Live-Prüfungen verwenden gemockte APIs; echte
  Bestellungen, Dataverse-Änderungen und Nachrichten sind ausgeschlossen.

## Ansatz

Die vorhandene Shop- und Bestelllogik wird gezielt erweitert, nicht ersetzt.
Kunden-Shop und interne Bearbeitung bleiben getrennte Oberflächen. Der
interne Shop-Bestellbereich wird aus einer gemeinsamen Quelle in CMS und Kiosk
angezeigt. Alle bestehenden Einstiegspunkte, Statusaktionen und beide
Status-API-Pfade müssen denselben serverseitigen Vertrag verwenden. Der
aktuelle Schapfl-Lieferschein bleibt ein manueller Vorgang;
die Webanwendung druckt die dafür nötigen Barcodes und dokumentiert die
Personalbestätigung, sie bucht nichts in Schapfl.

Vor Codeänderungen werden das echte Fleischwaagen-Barcodeformat und die
Zustands-/API-Verträge ermittelt. Es wird kein Barcodepayload aus einer
allgemeinen EAN-/Code-128-Regel erraten. Fehlt eine eindeutige Konfiguration
oder scheitert der Schapfl-Testscan, wird diese Teilimplementierung angehalten.

## Entscheidungen

| Thema | Ansatz |
|---|---|
| Bestandsschutz | Vorhandene Shop-, CMS-, Kiosk-, Kunden- und Abholfunktionen anhand des Mappings erhalten. Keine Umstellung unabhängiger Bestellarten. |
| Wiederbestellung | Verfügbarkeit des gewählten Abholtages vor Übernahme prüfen, Ergebnis zeigen und kundenseitige Bestätigung verlangen; Checkout validiert erneut serverseitig. |
| Fehlmengen | Beim Packen nicht verfügbare Menge automatisch abziehen, Auftragssumme aktualisieren und Kunden informieren. Keine automatische Ersatzware. |
| Interne Arbeitsfläche | `shop-admin` bleibt die gemeinsame Quelle; CMS/Kiosk erhalten kontextgerechte Einbettungen statt eigener Kopien des Bestellablaufs. Separate CMS-Aktionen werden ersetzt/angebunden, nicht als Parallelpfad belassen. Standalone-Einstieg bleibt verfügbar. |
| Schapfl-Status | Alte numerische Statuswerte bleiben unverändert. „Fakturiert“ erhält einen eigenen Wert und eine explizite Statusreihenfolge; keine impliziten numerischen Statusvergleiche. Personal bestätigt die externe Lieferscheinbuchung. |
| Status-API | `shop-order` und `shop-admin` müssen dieselben serverseitigen Übergangsregeln erzwingen; der Scan darf „Abgeholt“ nur aus „Abholbereit“ setzen. |
| Storno nach Fakturierung | Storno nach „Fakturiert“ erfordert Personalbestätigung, dass der Lieferschein in Schapfl storniert/korrigiert wurde; Bestätigung, Zeitpunkt und Grund werden mit dem Statuswechsel gespeichert. |
| Artikel-/Kundenbarcodes | Artikelcode aus der tatsächlich konfigurierten Fleischwaagen-Code-Struktur; Kundenbarcode lokal als Code 128 mit unveränderter Schapfl-Nummer/führenden Nullen. Keine externe Bild-API oder still versteckten Bildfehler. Beide werden mit realen Testscans geprüft. |
| SEPA | Append-only, zugriffsbeschränkter Mandatsnachweis; Mandatskopie; exakter Rechnungsbetrag und Fälligkeit. Der gewünschte Ein-Tages-Vorlauf bleibt bis Rechts-/Geschäftsfreigabe gesperrt. Kein Einzugsautomatismus. |
| Rollout | Offline-/Mock-Tests. Schema-/Betriebskonfiguration nur vorbereiten, nicht ausführen. Kein Produktions- oder Dataverse-Schreibzugriff. |

## Architektur und Änderungen

### B020: Wiederbestellvorschau (Teilstand)

`POST /api/shop-order?action=reorder-preview` prüft die angefragten
Artikelcodes, den Katalog und den gewählten Abholslot und liefert die
kanonischen Preise sowie katalog-/datumsbedingte Ausschlüsse zurück. Das
aktuelle Datenmodell enthält keine verlässliche tagesbezogene
Mengenverfügbarkeit. Deshalb kennzeichnet die Antwort diese Prüfung
ausdrücklich als nicht durchgeführt und gibt verfügbare Mengen nicht als
erfolgreich geprüft aus. Die Vorschau erzeugt weder Bestellung noch
Benachrichtigung. B020 bleibt offen, bis eine maßgebliche Datenquelle für
Mengenverfügbarkeit und die Kundenbestätigung im Shop angebunden sind.

Die Angebotsanbindung für Katalog und Checkout verwendet gemeinsam den
bestehenden Dataverse-Vertrag aus der Angebote-API: `dl_preis`,
`dl_statt_preis`, `dl_status=101001` und die Gültigkeitsgrenzen.
`dl_artikelnummer` enthält dort den Strichcode, nicht die Edeka-Artikelnummer.
Der gemeinsame Loader prüft den aktuellen Bestelltag und liest alle
Antwortseiten vollständig; Abruf-/Preisfehler werden nicht als leere
Angebotsliste verschwiegen. Die bestehende strikte Dataverse-Paginierung
wird dafür aus dem Checkout in den gemeinsamen Dataverse-Helfer verschoben.

### B080: Warenkorbansichten ohne Zustandskopie

Der bestehende Warenkorb bleibt eine einzige DOM-/Zustandsinstanz. Auf breiten
Ansichten trennt ein per Maus, Touch und Tastatur verstellbarer Separator das
Sortiment vom Warenkorb; Mindestbreiten sichern die Bedienbarkeit. Das
Artikelraster reagiert auf die tatsächlich verbleibende Spaltenbreite.
Die Vergrößern-Aktion öffnet denselben Warenkorb in einem nativen, breiten
Dialog. Mobil führt die vorhandene Warenkorb-Aktion dorthin. Beim
Schließen, Escape oder Android-Zurück kehrt er an seine ursprüngliche
Stelle zurück; Menge, Notiz, Abholtermin und Scrollposition werden nicht neu
gerendert oder kopiert. Der Fokus kehrt zur auslösenden Aktion zurück.
Checkoutfehler und eine abgelaufene Anmeldung bleiben auch im Dialog
sichtbar; vorhandene Bestell-/Lastschriftgates bleiben unverändert.
Beim initialen Katalogabgleich werden gespeicherte Preise, Warenkorb und
Navigationssumme gemeinsam aktualisiert, ohne Mengen oder Notiz zu verlieren.
Das seitlich bebilderte Raster nutzt ab 640 px dieselbe vorhandene adaptive
260-px-Kartenuntergrenze wie auf Desktop; so bleibt auf schmalen Tablets
genug Textbreite, statt drei zu enge Karten zu erzwingen. Telefonraster,
Schriftgrößen, Trefferflächen und sämtliche Artikelaktionen bleiben erhalten.

| Bereich/Dateien | Änderung |
|---|---|
| `static-site/shop.html`, `static-site/css/shop.css` | Warenkorb-Splitter, breiter Warenkorbdialog, kompakte Bestellhistorie und Wiederbestell-Verfügbarkeitsvorschau; vorhandene Warenkorb- und Kontozustände erhalten |
| `static-site/shop-admin.html` | Gemeinsamer interner Shop-Bestellbereich, Packmengen/Fehlmengen, Statusgates, Lieferschein-/Beipackzetteldruck, Kunden-/Positionsbarcodes; Barcodefehler sichtbar behandeln |
| `static-site/kiosk.html` | Kiosk-Shopbestellungen auf denselben internen Bereich abbilden; Kiosk-Einstieg, übrige Kioskbereiche und mobile Navigation erhalten; bestehende externe Barcodebild-Anfrage entfernen |
| `static-site/cms.html`, `static-site/cms.js` | Gemeinsamen internen Bestellbereich im CMS-Kontext erreichbar machen und separate CMS-Statusaktionen konsolidieren; Kundenshop-Einbettung und andere CMS-Funktionen beibehalten |
| `api/shop-order/__init__.py`, `api/shop-admin/__init__.py` | Verfügbarkeit für Wiederbestellung und Checkout, konsistente Pack-/Fehlmengenänderung sowie dieselben erlaubten Statusübergänge serverseitig prüfen; Scan nur aus Abholbereit zulassen |
| `api/shop-notify/__init__.py` | Exakte aktualisierte Positionen/Summe erst nach erfolgreichem Speichern zustellen; Versandstatus/Fehler nachvollziehbar melden |
| `api/shop-account/__init__.py`, `static-site/mein-konto.html` | Vollständigen, geschützt gespeicherten Mandatsnachweis und automatische Mandatskopie ergänzen; den bestehenden versionierten Antrag beibehalten |
| `api/shop-setup/__init__.py` und Dataverse-Plan | Nur nötige Order-/Auditattribute versioniert/idempotent vorbereiten; kein Setup oder Schema-Write ausführen |
| `tests/test_shop_order_validation.py`, neue/erweiterte Accounttests | Offline-Abdeckung für Status, Berechtigung, Preis-/Mengenänderung, Audit- und Benachrichtigungsfehler |
| `tests/shop-kundenworkflow.spec.js`, neue/erweiterte Shop-Admin-Tests | E2E-Funktionserhalt, Wiederbestellung, geteilte Bestellansicht, Ausdruck, Statusfolge und Viewports |

Vor dem Festlegen zusätzlicher Felder wird geprüft, ob Dataverse bereits
geeignete Spalten/ETags/Auditfunktionen bereitstellt. Unveränderbarkeit darf
nicht durch eine veränderbare Ereignisliste vorgetäuscht werden. Eine
unveränderliche Speicheroption wird nur verwendet, wenn die Umgebung sie
nachweislich unterstützt und ihre Aufbewahrung freigegeben ist; andernfalls
bleibt die Mandatsaktivierung gesperrt.

## Implementierungsreihenfolge

1. Fleischwaagen-Konfiguration und repräsentative Stück-/Gewichts-Etiketten
   erfassen; zulässigen Schapfl-Scan mit anonymisierten Testdaten verifizieren.
2. Beide Status-API-Pfade und alle UI-Aktionen gegen eine explizite
   Transitionstabelle abgleichen; Fakturiert-Gate und bestätigte
   Schapfl-Korrektur beim Storno serverseitig durchsetzen.
3. Packmengen, endgültige Positionen und Summe serverseitig konsistent
   speichern. Wenn dabei alle Positionen entfallen, automatisch stornieren,
   keinen Lieferschein/Fakturierungsstatus erzeugen und den Kunden informieren.
   Benachrichtigungen erst nach erfolgreicher Speicherung auslösen und
   Zustellergebnisse sichtbar behandeln.
4. Lieferschein/Beipackzettel mit finalen Artikeldaten, getesteten
   Positionsbarcodes und Code-128-Kundenbarcode erzeugen; Fakturiert-Gate
   und Folgeaktionen in Standalone, CMS und Kiosk anbinden. Externe
   Barcodebild-API entfernen; Fehler dürfen nicht verborgen werden.
5. Gemeinsame Bestellkomponente in CMS und Kiosk ausrollen, ohne
   Mittagstisch oder andere Aufträge zu verändern.
6. Kunden-Warenkorb-Split/Popup, Historie und Wiederbestellung mit
   servergestützter Abholtag-Verfügbarkeit umsetzen.
7. SEPA-Audit, Mandatskopie, Rechnungsdaten und Zustellnachweise ergänzen.
   Ein-Tages-Vorlauf bleibt abgeschaltet, bis Verantwortliche die
   Vereinbarung und die aktuelle AGB-Angabe von mindestens fünf Tagen
   abgestimmt haben.
8. Mapping abnehmen, gezielte Tests ausführen, anschließend vier Viewports
   und beide Themes visuell sowie per Tastatur/Touch prüfen.

## Tests und Abnahme

- Python-Unit/API-Tests mocken Dataverse, Graph, Push und Auditablage.
- Playwright prüft bestehende Shop-/Konto-/Kiosk-Flows sowie neue Abläufe
  bei 375×667, 768×1024, 1280×800 und 686×1095.
- Zusätzlich Desktopansicht um 1450 px zur Kontrolle von Splitter, Kartenraster
  und ungenutzter Fläche; helle und dunkle Darstellung.
- Druckansicht wird auf Menge/Einheit, Preis, Summe, Artikelbarcode,
  Kundenbarcode und Lesbarkeit geprüft.
- Mocktests prüfen Statusübergänge über beide APIs einschließlich Scan,
  CMS-/Kiosk-Einstieg, Fehlmengenpersistenz und Zustellfehler.
- Echte Fleischwaagen-/Schapfl-Testscans und Konfiguration sind eine manuelle
  Abnahme und kein CI-Test. Keine produktive Fakturierung ausführen.
- Alle Anforderungen TC-BF-01..16 und TC-SEPA-01..06 werden in der
  Aufgabenliste einem Test oder einem ausdrücklich manuellen Gate zugeordnet.

## Rollout-Gates und Risiken

- Schapfl akzeptiert die tatsächlich konfigurierte Fleischwaagen-Code-
  Struktur für je einen Stück- und Gewichtsartikel.
- Rechts-/Geschäftsfreigabe von SEPA-Mandat, voller IBAN/IP-Ablage,
  Lösch-/Aufbewahrungsregeln, Mandatskopie und Ein-Tages-Frist; aktuelle
  AGB-Angabe von mindestens fünf Tagen muss vor Aktivierung abgestimmt sein.
- Unveränderbarkeit, Zugangsschutz und Wiederherstellung der Auditablage sind
  technisch nachgewiesen; keine Klartext-IBAN/IP in normalen Logs/Ansichten.
- Rechnung/Fakturierungsprozess und tatsächlicher Schapfl-Betrieb bestätigen,
  dass Packmenge und Summe vor „Fakturiert“ final sind.
- Bei null verbleibenden Positionen wird automatisch storniert und informiert;
  Fakturieren/Abholbereit bleibt gesperrt.
- Storno nach „Fakturiert“ erfordert bestätigte Schapfl-Korrektur; die App
  führt diese nicht selbst aus.
- Fehlgeschlagene E-Mail-/Push-Zustellung bleibt sichtbar und kann bewusst
  wiederholt werden, ohne Auftrag oder Fakturierung doppelt auszuführen.
- Ein Test auf TEST erfordert eine separate Freigabe und sichere isolierte
  Konten. Es erfolgt kein Push, Merge, Produktionseinsatz oder Dataverse-
  Setup-Write durch diesen Plan.
