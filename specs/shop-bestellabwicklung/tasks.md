# Shop und Bestellabwicklung — Aufgaben

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) · **Mapping:** [function-map.md](./function-map.md)

## Reihenfolge und Abhängigkeiten

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| B001 | Fleischwaagen-Konfiguration/Etiketten für Stück- und Gewichtsartikel erfassen und mit einem nicht-produktiven Schapfl-Testscan bestätigen | — | TC-BF-07; bei fehlender Konfiguration Umsetzung des dynamischen Positionscodes blockiert |
| B005 | Automatische Stornierung und Kundeninformation umsetzen, wenn nach Fehlmengen alle Positionen entfallen; Fakturierung/Abholbereit sperren | — | TC-BF-15 |
| B010 | Beide Order-Status-APIs, CMS-/Kiosk-/Shop-Admin-Aktionen, Scanpfad, Filter und Packdatenpfade inventarisieren; explizite Transitionstabelle erstellen, bestehende Statusnummern erhalten | — | TC-BF-05,06,08,12,13 |
| B020 | Serverseitige Wiederbestell-Prüfung für Katalog, Verfügbarkeit und Abholtag implementieren | B010 | TC-BF-03,04 |
| B030 | Server/API speichert finale Packmengen, angepasste Bestellpositionen und Summe konsistent; Fehlmengen werden automatisch reduziert | B005,B010 | TC-BF-09,11 |
| B040 | Benachrichtigung erst nach erfolgreichem Speichern auslösen; Versandstatus/Outbox für aktualisierte Fehlmengen ausarbeiten und E-Mail-/Push-Erfolg und -Fehler explizit zurückmelden | B030 | TC-BF-10,11 |
| B050 | Schapfl-gerechte Artikelbarcodes aus verifizierter Fleischwaagen-Code-Struktur sowie Schapfl-Kundenbarcode auf dem Ausdruck abbilden; externe Barcodebild-API entfernen und Fehler sichtbar machen | B001,B030 | TC-BF-07,14; echte Testscans dokumentiert |
| B060 | Fakturiert-Status und serverseitig erlaubte Übergänge in beiden APIs umsetzen; nach Packen Personalbestätigung der Schapfl-Lieferscheinbuchung verlangen, danach Abholbereit/Abgeholt zulassen; Abholscan nur aus Abholbereit; Storno nach Fakturiert nur nach bestätigter Schapfl-Korrektur | B010,B030,B050 | TC-BF-05,06,08,09,12,13,16 |
| B070 | Bestehende Shop-Admin-Bestelloberfläche als gemeinsame CMS-/Kiosk-Komponente einbinden, separate CMS-Statusaktionen konsolidieren und Kontext-/Berechtigungsgrenzen testen | B010,B060 | TC-BF-05,06,12,13 |
| B080 | Warenkorb-Splitter und breite Popupansicht einführen, ohne Zustand bei Resize/Öffnen/Schließen zu verlieren | B010 | TC-BF-01 |
| B090 | Bestellhistorie kompakt neu ordnen und „erneut bestellen“ mit Abholtag-Prüfung/Bestätigungsübersicht verbinden | B020,B080 | TC-BF-02..04 |
| B100 | Append-only Mandatsnachweis mit IP, Namen, vollständiger IBAN und unveränderter Textversion samt Datenschutz-/Zugriffs-/Retention-Gates implementieren | — | TC-SEPA-01,05,06 |
| B110 | Sofortige Mandatskopie mit Referenz/Gläubiger-ID/Textversion und sichtbarem Mailzustand zustellen | B100 | TC-SEPA-02 |
| B120 | Rechnungs-/Vorabinformation mit exaktem Endbetrag, Rechnungsfälligkeit, Ein-Tages-Vorlauf und Zustellnachweis spezifizieren/abbilden; erst nach Rechtsfreigabe aktivierbar | B030,B060,B100 | TC-SEPA-03,04,05 |
| B130 | Alle Funktionszuordnungen und manuellen Schapfl-/Rechts-/Betriebsgates abnehmen | B005,B040,B050,B060,B070,B090,B110,B120 | TC-BF-01..16, TC-SEPA-01..06 |
| B140 | Offline-Regression, vier Zielansichten, Hell/Dunkel, Touch/Tastatur, Druck und Status-/Fehlermeldungen ausführen | B130 | Alle Testfälle grün; manuelle Gates separat ausgewiesen |
| B150 | Diff, Tests, Fremdänderungen und Rolloutgrenzen prüfen; keine Veröffentlichung oder Dataverse-Ausführung | B140 | Kein unfreigegebener Push/Deploy/Live-Write |

## Verbindliche Prüfpunkte

### Teilstand für den freigegebenen TEST-Rollout

- B005/B030: Null-Lieferungsstorno, finale Packpositionen und Serversumme
  sind implementiert; gezielte API-/Oberflächentests liegen vor.
- B040: Versand nach erfolgreichem Speichern und bewusster Neuversand im
  Browser sind implementiert. Auch Teilmengen lösen eine Nachricht mit den
  gespeicherten Serverwerten aus. Persistente Outbox bleibt offen.
- B010/B060: Statusfolge und Stornogates sind in beiden APIs und den drei
  internen Einstiegen angebunden. Fakturiert bleibt im Kundenshop offen;
  Fortschritt, Nachrichten und Stornosperre sind angepasst. Die komplette
  Aufgabe bleibt wegen B001/B050 und der manuellen Abnahme offen.
- B020 hat einen read-only Vorschau-Endpunkt für Katalog, Preise, Abholslot
  und Ausschlüsse; Tests: 28 Tests und 58 Untertests bestanden. Das ist kein
  TC-BF-03/04-Abschluss: Eine verlässliche tagesbezogene Mengenquelle und die
  Kundenbestätigung im Shop fehlen. Unbekannte Mengen bleiben ausdrücklich
  ungeprüft; es wird keine Verfügbarkeit erfunden.
- B070/B090 sowie SEPA-Aufgaben sind durch diesen Teilstand nicht
  abgeschlossen. Keine Freigabe externer Barcode-/Bankprozesse ableiten.
- B080 ist im Arbeitsstand umgesetzt: der Warenkorb hat einen verstellbaren
  Desktop-Splitter und eine breite Dialogansicht ohne Zustandskopie. 20
  gezielte Playwright-Tests bestanden lokal über alle vier Zielansichten,
  einschließlich Resize, Hell/Dunkel, Escape/Zurück, Fokus, Checkout und
  abgelaufener Sitzung. Der bereits veröffentlichte Splitter-/Dialogstand
  wurde auch gegen TEST mit 20 gezielten Tests geprüft; dies ist keine echte
  Bestell-/Mailabnahme. Die nachfolgenden lokalen Korrekturen sind noch nicht
  veröffentlicht.
- B080/B140, lokale Nachprüfung: Der Katalogabgleich muss Warenkorb und
  Navigationssumme sofort nachziehen, ohne Mengen/Notiz zu verlieren.
  Das seitlich bebilderte Tablet-Raster verwendet die vorhandene adaptive
  Desktop-Kartenuntergrenze von 260 px. Beide Regressionen wurden zunächst
  fehlschlagend nachgewiesen. Der abschließende lokale Lauf für Kundenworkflow,
  Layout, CMS- und Kiosk-Status besteht mit 228 Tests auf allen vier
  Zielansichten. Zusätzlich bestehen 101 Python-Tests mit 121 Untertests.
  Die echte lokale UI-Prüfung lädt 52 Produktionsartikel ohne Katalogmocks:
  Suche, Preise/Summen, Gast-Sperre, Hell/Dunkel, Touch auf beiden Tablets,
  Warenkorbdialog, Notizerhalt, Fokus/Zurück und Desktop-Splitter sind geprüft.
  Sämtliche begonnenen Bild-Leseabfragen schließen erfolgreich ab; es gibt
  keine unerwarteten API-Transportfehler oder schreibenden Browseranfragen.
  Die Produktions-Mandatskonfiguration liefert weiterhin HTTP 404; der
  Mandatsantrag bleibt deshalb ausdrücklich gesperrt. Kein Nachweis für
  Live-Mandate, Bestellung/Storno, E-Mail/Push oder Schapfl-/SEPA-Gates.
- B150: Der Nutzer hat nun den abgegrenzten TEST-Deploy freigegeben;
  fremde Änderungen, Produktionsbereitstellungen und Dataverse-Setup bleiben
  ausgeschlossen.
  Die Preis-/Tablet-Korrekturen sind mit Commit `c67030ee` auf `dev`
  veröffentlicht; der TEST-Workflow 51615929801 war erfolgreich und beide
  ausgelieferten Änderungen wurden per cache-bypass HTTP geprüft. Fremde
  Arbeitsänderungen blieben unangetastet. Für eine eigene Testbestellung mit
  direktem Storno liegt eine konkrete Freigabe vor. Der einmalige native
  Absendeversuch auf TEST zeigte keine Bestellbestätigung; Warenkorb
  unverändert, Historie mit null Bestellungen. Der Backendzustand ist damit
  nicht sicher nachgewiesen: keinen blinden Wiederholungsversuch auslösen.
  Echte Bestellung, Storno und Nachrichtenzustellung sind weiterhin nicht
  abgenommen.
- Checkout-Nachbesserung: Die tatsächliche Dataverse-Leseprüfung reproduziert
  HTTP 400 wegen der nicht vorhandenen Spalte `dl_angebotspreis`; dieser Fehler
  bricht vor jedem Bestellschreibzugriff ab. Katalog und Checkout verwenden
  nun gemeinsam das bestehende Angebotsschema (`dl_preis`, `dl_status`),
  Strichcode-Zuordnung und Gültigkeitsprüfung. Offline wurden der reale
  Schemakontrakt, identische Anzeige-/Checkoutpreise und explizite Abruffehler
  zuerst rot nachgewiesen; danach bestehen 124 Tests mit 167 Untertests.
  Die echte lesende Nachprüfung für drei Quarkbrote besteht mit 12,30 Euro,
  dem gewählten Abholslot und vollständigem Bestell-Payloadschema. Sie erzeugt
  keine Bestellung und ersetzt keinen echten Bestell-/Stornonachweis.

- B001 ist vor dem dynamischen Barcodecode zwingend. Keine Ableitung von
  Präfix, Stellen, Prüfziffer oder Gewicht-/Preisfeld aus einem allgemeinen
  EAN/Code-128-Beispiel.
- B060 muss sämtliche numerischen `status < x`, `status >= x` und
  `status === x`-Annahmen in beiden APIs, Kiosk, CMS, Shop-Admin, Druck,
  Abholscan und Tests prüfen. Alte Statusnummern werden nicht umgeschrieben.
- B100 darf nicht bloß die bestehende veränderbare/gekürzte Ereignis-JSON
  fortschreiben. Wenn keine unveränderliche Ablage konfiguriert und geprüft
  ist, bleibt der Mandats-/Einzugsprozess für neue Fälle gesperrt.
- B120 verwendet „ein Tag“ als Nutzeranforderung, nicht als Rechtsfreigabe.
  AGB §8(2) nennt aktuell mindestens fünf Tage; vor tatsächlicher Aktivierung
  müssen Vereinbarung und Textversion fachlich/rechtlich angepasst und
  bestätigt sein. Die Anwendung erzeugt keine SEPA-Datei und löst keine
  Abbuchung aus.
- B005 stellt sicher, dass vollständig nicht verfügbare Bestellungen
  storniert und nicht fakturiert/abholbereit gesetzt werden.
- Keine Regression darf bestehende Kundenkommunikation, Bestellhistorie,
  manuelle Storno-/Abholregeln oder andere Bestellarten entfernen.

## Traceability

| Spec | Aufgabe(n) |
|---|---|
| TC-BF-01 | B080,B140 |
| TC-BF-02..04 | B020,B090,B140 |
| TC-BF-05..06 | B010,B060,B070,B140 |
| TC-BF-07 | B001,B050,B140 |
| TC-BF-08,12..13,16 | B010,B060,B070,B140 |
| TC-BF-09,11 | B030,B060,B140 |
| TC-BF-10 | B040,B140 |
| TC-BF-14 | B050,B140 |
| TC-BF-15 | B005,B030,B060,B140 |
| TC-SEPA-01,05,06 | B100,B140 |
| TC-SEPA-02 | B110,B140 |
| TC-SEPA-03..04 | B120,B140 |
