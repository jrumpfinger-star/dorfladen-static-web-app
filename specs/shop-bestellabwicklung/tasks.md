# Shop und Bestellabwicklung — Aufgaben

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) · **Mapping:** [function-map.md](./function-map.md)

## Mandatsfreigabe aus gespeicherter SEPA-Konfiguration

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| B200 | `load_mandate_runtime_config` leitet Freigaben, Präfix und Quell-IP-Header aus der gespeicherten Konfiguration bzw. Standardwerten ab; gesetzte `SHOP_SEPA_*`-Werte bleiben wirksam | — | TC-SEPA-07,08 |
| B201 | Bestehende Fail-closed-Tests anpassen, neue Fälle ergänzen, Backendtests ohne Live-HTTP ausführen | B200 | TC-SEPA-05,07,08 |
| B202 | Nach bestätigter Rechts-/Geschäftsfreigabe nur den gespeicherten Vorabankündigungssatz für künftige Mandate auf mindestens einen Tag ändern; Textversion erneuern und übrige Konfiguration/Bestandsnachweise erhalten | B200 | TC-SEPA-09 |

## Listenaktionen: Schnellbedienung

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| B190 | Bestellansicht nach erfolgreicher Statusaktion oder geöffnetem Beipackzettel in allen Layouts schließen; Fehler/blockiertes Popup halten sie offen | — | TC-BF-41 |
| B191 | Kartenaktion „Abholbereit“ in „Abgeholt“ umbenennen und direkt ohne Dialog speichern; Rückfall in den Dialog bei Altaufträgen/unvollständigen Packdaten; Doppelaufruf sperren | B190 | TC-BF-42 |
| B192 | Statusband „Abgeholt“ mit Zähler für Tages-/Zeitfenster-/Suchauswahl; Historie und offene Zähler erhalten | — | TC-BF-43 |
| B193 | Vorhandene Status-/Dialogtests anpassen, Druckerfolg/-fehler und Stornopositionen auf vier Ansichten prüfen, Funktionsmapping nachführen | B190,B191,B192,B194 | TC-BF-41..44 |
| B194 | Bestellte Artikel mit Menge/Einheit im Stornogrund-Dialog anzeigen, ohne Bestell- oder Bestätigungsablauf zu ändern | — | TC-BF-44 |

## Freigegebene Liefergründe und Nachrichten — implementiert und lokal geprüft

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| B180 | Positionsgründe und genaue ±10-Prozent-Regel beim Packabschluss serverseitig validieren; Mehrgewicht zulassen, Entwürfe und Altaufträge erhalten | — | TC-BF-36 |
| B181 | Kombinierte Fakturierungs-/Abholaktion mit Schapfl-Nachweis in beiden APIs ergänzen | — | TC-BF-38 |
| B182 | Mengenänderungen beider Richtungen mit Gründen aus gespeicherten Daten beschreiben; bestehende atomare Outbox und Kanalwahl wiederverwenden | B180,B181 | TC-BF-37,38,39 |
| B183 | Positionsgrundfelder, gemeinsamen Pack-Builder und kombinierte Fakturierungsbestätigung im gemeinsamen Dialog anbinden | B180,B181 | TC-BF-36,38 |
| B184 | Freigegebenen kompakten Rahmen und passende Texte für die fünf Shopnachrichten umsetzen; kurze Pushtexte mit vollständigen lesbaren Details im eigenen Konto, ohne Personalmetadaten; andere Mailwege unverändert lassen | B182 | TC-BF-37,39,40 |
| B185 | Gezielt Backendgrenzen, atomare Nachrichten und UI/Maildarstellung prüfen; Funktionserhalt und Nachweise dokumentieren | B180,B181,B182,B183,B184 | TC-BF-36..40 |

B180..B184 sind umgesetzt. B185: 120 gezielte Backendtests bestehen,
einschließlich Pflichtgründen, exakten Dezimalgrenzen, Mehrgewicht,
Entwurfsspeicherung, beider atomarer Status-APIs, wiederholter Fakturierung,
Kanalwahl, HTML-Escaping und kundeneigenen Details ohne Personalmetadaten.
Nicht darstellbare Gewichts-/Gesamtbeträge werden ausdrücklich abgelehnt.

17 gezielte UI-Prüfungen bestehen in getrennten Läufen: direkter
Aufbacklistenbutton, bestehender Packabschluss, Grundfelder/Fakturierung
und fünf Python-generierte Mailtypen jeweils auf vier Zielansichten sowie
der bestehende Kundenkonto-/Kanalwahlfall auf Desktop. Die abschließende
Grundprüfung umfasst auch Dezimalgrenzen; ein zunächst reproduzierter
Browser-Rundungsfehler ist behoben. Aktuelle Grundfeld- und Mailansichten
wurden auf allen vier Ansichten gesichtet. Gespeicherte Versandvorgänge
werden erkennbar gezählt, ohne eine tatsächliche Zustellung zu behaupten.

Keine echten Bestellungen, Kundennachrichten oder Schapfl-Buchungen.
Die TEST-Veröffentlichung dieser Folgeänderungen ist ausdrücklich
freigegeben. Nach-Deploy-Prüfungen der vier Zielansichten laufen im
Hintergrund. Ein größerer Packlisten-Layoutumbau bleibt
außerhalb dieses freigegebenen Umfangs.

Die erste Hintergrundprüfung auf TEST bestand mit sieben von acht Fällen;
die mobile Bestellauswahl unterschritt mit TEST-Banner die 50-Prozent-Grenze
(46,72 Prozent). Die eng gekoppelte Korrektur ordnet vorhandene Scan-/
Aktualisieren-Buttons bei schmaler Arbeitsbreite in die Suchzeile um.
Keine Aktion wurde entfernt oder zusammengeführt. Vier gezielte lokale
Prüfungen mit dem echten TEST-Bannerskript bestehen nun, einschließlich
Listenbudget, Bedienmaßen, Popup/Druck und Suchwerterhalt bei Resize.
Aktuelle Bestellauswahl-Screenshots aller vier Ansichten sind gesichtet.
Der abschließende Live-Nachweis läuft separat im Hintergrund.

## Neue abgestimmte Nachbesserungen — implementiert und lokal geprüft

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| B170 | Shop-Kundenabruf an tatsächlicher Fehlerantwort nachvollziehen; Konto-Shopliste ergänzen und Teilabruffehler sichtbar halten | — | TC-BF-31 |
| B171 | Echte Barcodegeometrie, Packlisten-Artikelstrichcode und prominentes vollständiges Abholdatum umsetzen; Beleg-Lieferantencode erhalten | — | TC-BF-27,32,35 |
| B172 | Gemeinsame Öffnungs-/Feiertagsquelle anbinden; heutiges Haupt-Packbadge und Ausnahme-Schichten umsetzen | — | TC-BF-29,30 |
| B173 | Authentisierte persistente E-Mail-/Push-Kanalwahl und Gerätefreigabe im Konto, Versandvertrag und Outbox ergänzen | — | TC-BF-33 |
| B174 | Explizite Bestellung annehmen 0→1 mit atomarer zusätzlicher Annahmenachricht in beiden APIs und gemeinsamen UI-Aktionen | B173 | TC-BF-28,33 |
| B175 | Verlässliche Backwarenklassifikation, schichtbezogene Aggregation und Aufbacklisten-Popup mit identischem Druckinhalt | B172 | TC-BF-34 |
| B176 | Gezielte API- und Vier-Viewporttests für die neuen Verträge ausführen; vorhandene Pack-/Druck-/Kontofunktionen erhalten | B170,B171,B172,B173,B174,B175 | TC-BF-27..35 |
| B177 | Scope/Diff und Betriebsgrenzen dokumentieren; nur nach ausdrücklicher Freigabe auf TEST veröffentlichen | B176 | Keine Fremdänderungen, kein realer Kundenversand oder Produktionsdeploy |

B170..B175 sind umgesetzt. Der Kundenabruf hatte einen fehlenden Import der
bestehenden Kontosperrprüfung; eigene Shopaufträge werden zusätzlich zum
Mittagstisch im Konto angezeigt. Kanalwahl wird versionsgeschützt im
vorhandenen Konto-Prozess gespeichert, neue Versandabsichten frieren diese
Auswahl ein. Gerätezuordnung verwendet die authentisierte Konto-E-Mail,
erhält bestehende Pushkategorien und verlangt eine bewusste Browserfreigabe.
Neu→In Bearbeitung erzeugt atomar einen getrennten Annahmevorgang.

Die Packliste codiert nur den unveränderten Artikelstrichcode einer markierten
Position. Kundenbarcode, Nummer und separate Packmenge bleiben erhalten;
die Balken sind tatsächlich mindestens 64 CSS-Pixel hoch und 2 CSS-Pixel
breit, mit mindestens 20 CSS-Pixeln Ruhezone je Seite. Große Barcodeansicht
und vollständiger Abholtag bleiben erreichbar. Kompakte Symbolaktionen
behalten ihre zugänglichen Namen. Der Beipackzettel behält den
Lieferanten-Code128 und zeigt den Artikelstrichcode zusätzlich als Klartext.

Gemeinsamer Kalender und Feiertagsprüfung ersetzen pauschale Schichten und
Shop-Öffnungsdefaults. Kalenderfehler bleiben sichtbar; bestehende Aufträge
außerhalb einer Öffnungsschicht bleiben als Ausnahme erreichbar. Haupt-
Packbadge zählt ausschließlich heutige Aufträge in 0/1. Die Aufbackliste
summiert unveränderte Bestellmengen nach Artikel/Einheit, ordnet Altpositionen
lesend über den Artikelstamm zu und zeigt unklare Zuordnungen ausdrücklich.
Popup und Druck ändern keine Auftragsdaten; Theme-/Listenaktualisierungen
schließen den Popup-Arbeitsraum nicht. Drucken bleibt bei Unklarheiten gesperrt.

B176: 149 gezielte Backendtests und 135 Untertests bestanden. Zusätzlich
bestehen 16 bestehende Push-Targetingprüfungen. Alle 54 Kundenworkflowfälle
sind nach gezielten Wiederholungen der sechs zunächst fehlgeschlagenen
Abhol-/Checkoutfälle grün. 42 Personalprüfungen auf vier Zielansichten
einschließlich der beiden viewportunabhängigen Aggregations-/Kalenderfälle
sind grün. Aufbacklisten werden mit echten scrollbaren Beispieldaten in
Hell/Dunkel geprüft; Barcodegeometrie, mindestens 50 Prozent Arbeitsfläche,
erreichbare Aktionen und schreibfreies Öffnen/Abbrechen/Drucken sind gemessen.
Screenshots aller vier Aufbacklistenansichten wurden gesichtet.

B177: TEST-Veröffentlichung ist durch den Nutzer freigegeben und folgt nach
Scope-/Diff-Prüfung. Keine Produktionsbereitstellung, keine echte Bestellung,
Schapfl-Buchung, Bankaktion oder reale Testnachricht. Hardware-Scanannahme und
tatsächliche Zustellung bleiben externe Abnahmen; Providerannahme ist kein
Zustellnachweis. Fremde Arbeitsänderungen werden nicht mit veröffentlicht.

## Reihenfolge und Abhängigkeiten

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| B001 | Lieferantennummer als lokalen Code128 bereitstellen; tatsächliche Schapfl-Scanannahme separat abnehmen | — | TC-BF-20..22; keine GS1-Scanfreigabe behaupten |
| B051 | Lieferantennummer für gepackte Positionen unverändert als CODE128 rendern; keine GS1-Mengen-Codierung, Kürzung oder Auffüllung | — | TC-BF-20,21 |
| B052 | Packdetail und Beleg mit aktuellen Packmengen und lokalen Lieferantenbarcodes verbinden; Fehler sichtbar machen und Drucken sperren | B051 | TC-BF-22; Kundenkarte, Betrag und Statusfreiheit erhalten |
| B053 | Code128-Werte, Druckregression und Randfälle in vier Ansichten testen | B052 | TC-BF-20..22; kein behaupteter echter Schapfl-Scan |
| B005 | Automatische Stornierung und Kundeninformation umsetzen, wenn nach Fehlmengen alle Positionen entfallen; Fakturierung/Abholbereit sperren | — | TC-BF-15 |
| B010 | Beide Order-Status-APIs, CMS-/Kiosk-/Shop-Admin-Aktionen, Scanpfad, Filter und Packdatenpfade inventarisieren; explizite Transitionstabelle erstellen, bestehende Statusnummern erhalten | — | TC-BF-05,06,08,12,13 |
| B020 | Serverseitige Wiederbestell-Prüfung für Katalog, Verfügbarkeit und Abholtag implementieren | B010 | TC-BF-03,04 |
| B030 | Server/API speichert finale Packmengen, angepasste Bestellpositionen und Summe konsistent; Fehlmengen werden automatisch reduziert | B005,B010 | TC-BF-09,11 |
| B040 | Benachrichtigung erst nach erfolgreichem Speichern auslösen; Versandstatus/Outbox für aktualisierte Fehlmengen ausarbeiten und E-Mail-/Push-Erfolg und -Fehler explizit zurückmelden | B030 | TC-BF-10,11 |
| B041 | Gemeinsamen Outbox-Payloadbuilder und Changeset-Writer in Checkout und beiden Status-APIs anbinden; Rollback, Konflikte, Prozessabbruch und unklare Antworten offline nachweisen | B040 | TC-BF-17 |
| B061 | Paketiert=6 einfuegen, Packabschluss und Fakturierung in Workflow, Outbox und Oberflaechen trennen; bestehende fakturierte Auftraege erhalten | B041,B060 | TC-BF-18 |
| B071 | Uebergebenen Personal-Mockup im gemeinsamen Renderer umsetzen; Funktionsmapping erhalten, Geometrie und Schreibfreiheit von Layoutaktionen in vier Ansichten pruefen | B061,B070 | TC-BF-19 |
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

### Aktueller lokaler Arbeitsstand

| Aufgabe | Ergebnis und Grenze |
|---|---|
| B001 | Aktiver Scanweg: Lieferantennummer unverändert als Barcode; Schapfl akzeptiert laut Nutzer nur fünfstellige Artikelnummern. Echte Schapfl-Scanannahme separat prüfen. |
| B051/B052/B053 | Packdetail und Beleg zeigen die unveränderte Lieferantennummer als lokalen Code128; die tatsächlich gepackte Menge bleibt separat. Fehlende Lieferantennummer/Menge erzeugt sichtbare Fehler und sperrt Drucken. Kundenkarte, Betrag und gespeicherter Status bleiben erhalten. Echte Schapfl-Scanannahme nicht behauptet. |
| B061 | Paketiert=6 ist eigener offener Status zwischen Bearbeitung und Fakturiert=5. Beide APIs finalisieren beim Paketieren; Fakturierung ergänzt nur ausdrückliche Schapfl-Bestätigung/Serverzeit. Packdaten bleiben unverändert, Fehlmengen werden nicht erneut versandt. Direkter Null-Lieferungsabschluss storniert automatisch; Scan lehnt Paketiert/Fakturiert ab, Altaufträge bleiben bearbeitbar. 217 Shop-Backendtests mit gesperrtem Live-HTTP bestanden. |
| B071 | Freigegebener Personal-Mockup im gemeinsamen Renderer umgesetzt. Kopf, Kundenhinweis, Packliste, fester Fuß und native Zusatzgruppen erhalten alle bisherigen Felder/Aktionen. Ein einzelner Arbeitsflächen-DOM erhält Entwurf/Fokus bei Resize; eingebettete Einzelbearbeitung nutzt das Elternfenster und stellt die Elternansicht wieder her. 40 gezielte UI-Prüfungen auf vier Ansichten bestanden: mindestens 50 % echte Arbeitsfläche auch mit TEST-Banner, Fuß beim Scrollen erreichbar, Hauptaktionskontrast mindestens 4,5:1 in Hell/Dunkel, separate Fakturierung/Abbruch/Nachweis nach Reload, Outboxfehler und bewusster Retry, Druck/Teilmengen und unveränderte Layout-Schreibaufrufe. Screenshots aller Zielansichten gesichtet. Kein echter Schapfl-/Mail-/Banktest. |
| B090 | Kompakte zunächst geschlossene Historie, kanonische Vorschaupreise und ausdrückliche Wiederbestellbestätigung implementiert. Vorhandene Warenkorbmengen werden erst nach Bestätigung ersetzt; andere Artikel bleiben erhalten. Abbruch, Prüffehler und vollständige Ausschlüsse ändern den Entwurf nicht. |
| B020 | Nutzerklärung: Es gibt kein Warenwirtschaftssystem. Verfügbarkeit bedeutet ausschließlich die Freischaltung am gewählten Abholtag. Die Vorschau und der Checkout prüfen die bestehende Shopfreigabe einschließlich Gültigkeit und Wochentagen. Keine Bestandsprüfung, Mengenquelle oder zusätzliche Schemaspalte erforderlich. Irreführende Mengenprüfungswarnungen entfernt. |
| B070 | CMS und Kiosk betten dieselbe Shop-Admin-Quelle ein. Kontextfilter, Sammeldruck und übrige Bestellarten bleiben beim Elternkontext. Packdialog-Einstieg, Tagesgruppen und Sammel-Auf-/Zuklappen sind angebunden; Elternaktualisierungen erhalten Packeingabe und Fokus. Die Einbettung nutzt die volle vorhandene Rasterbreite und folgt dem Elterntheme. |
| B040/B041 | Checkout und beide Status-APIs speichern den erforderlichen Outbox-Vorgang im selben Changeset wie Auftrag und Versionsprüfung. Ein gemeinsamer Builder erhält die Identität beim späteren Versand. 214 Backendtests einschließlich Multipart-Vertrag, fehlender Teilbestätigung, Fehlern/Konflikten, fehlendem Versand nach Speicherfehler und Wiederaufnahme ausstehender Vorgänge bestanden. Das Datumsformat wurde zusätzlich lesend gegen Dataverse geprüft. Fehlende Altvorgänge können weiterhin ausdrücklich rekonstruiert werden. Kein echter Versand-/Zustellnachweis oder Live-Changeset-Schreibtest. |
| B050 | Tatsächlich zugeordnete Kundenkarte wird über denselben `dl_shopkundes`-Vertrag wie Anmeldung/Kontopflege gelesen und lokal mit führenden Nullen gedruckt; Abruf-/Timeoutfehler bleiben sichtbar. Keine externe Barcodebild-API mehr im Shop-/Kiosk-Ausdruck. B051..B053 ergänzen Lieferanten-Code128; Schapfl-Scanannahme bleibt separat offen. |
| B060 | Technische API-Lücke geschlossen: Beide APIs verlangen die ausdrückliche Schapfl-Erfassungsbestätigung und speichern sie mit Serverzeit atomar mit der Fakturierung. Die gemeinsame Personalansicht zeigt den Nachweis auch nach Reload. Fehlende/falsche Bestätigung löst keinen Schreib-/Versandzugriff aus. Finale Packdaten/Nachweis bleiben auch beim Storno erhalten; Altaufträge werden nicht nachträglich gesperrt oder mit Nachweisen versehen. 208 Backendtests und 32 gezielte Status-/Druck-/Versand-UI-Tests auf vier Ansichten grün. Reale Schapfl-Abnahme bleibt separat. |
| B100 | Konto-ETag reserviert serverseitige Vorgangs-ID und vollständig verschlüsselten Snapshot vor Blobanlage. Erst verifizierter Create-only-WORM-Nachweis und bestätigter Kontocommit erlauben Folgeaktionen. Identischer Wiederanlauf einschließlich Browserreload, verlorener Schreibantwort, ursprünglicher IP/Zeit/Textversion sowie Widerrufs-/Paralleländerungsgates offline geprüft. Prozessspalte nach Freigabe auf 200000 Zeichen vergrößert und geprüft; Betriebs-/Ingress-/Datenschutzfreigaben bleiben Voraussetzungen. |
| B110 | Automatischer vollständiger UTF-8-Anhang nach bestätigtem Kontocommit; persistierter ETag-Versandclaim, Providerannahme/Fehler/unklarer Ausgang und ausdrücklich geprüfte Wiederholung implementiert. Keine Wiederholung angenommener oder unklarer Versuche im automatischen Pfad; privater Mailpfad ohne Empfänger-/Providerbodylogging. Kundenwarnung sofort/nach Reload sichtbar. Kein realer Zustellnachweis. |
| B120 | Reine Vorbereitung exakter Rechnungs-/Fälligkeitsdaten getestet. Keine ausgestellte Rechnung/Vorabinformation, keine Ein-Tages-/Einzugsaktivierung; Rechts-/AGB- und Zustellgates offen. |
| B140 | 208 Backendtests mit gesperrtem Live-HTTP bestanden. Der zusammenhängende lokale UI-Lauf einschließlich Mandatswarnungen und Wiederaufnahme bestand vor der jüngsten Schapfl-Nachweiskorrektur mit 268 Tests auf vier Zielansichten. Danach bestehen acht gezielte Wiederbestell- und 32 Status-/Druck-/Versand-UI-Tests auf vier Ansichten. Rahmen in beiden Themes geometrisch und auf Kontrast geprüft; Screenshots aller vier Ansichten gesichtet. Python-Syntax und gezielter Diff-Whitespacecheck bestanden. Kein echter Bestell-, Mail-, Bank- oder Hardwaretest. |
| B150 | TEST-Deployment sowie gezielte Outbox-/Prozesskapazitätsänderungen sind nun ausdrücklich freigegeben. Schema eingerichtet und geprüft; Veröffentlichung nur über `dev`/TEST. Fremdänderungen bleiben ausgeschlossen. Keine Produktionsbereitstellung, Geschäftsdatenänderungen oder realen Testnachrichten. |

Nach der Nutzerklärung zur Freischaltung bestehen erneut alle 207 Shop-
Backendtests mit gesperrtem Live-HTTP sowie acht gezielte Wiederbestell-UI-Tests
auf den vier Zielansichten. Die Vorschau meldet die Freischaltung je Position
statt einer vermeintlich noch ausstehenden Mengenprüfung. Abbruch,
Prüffehler, Ausschlüsse und die ausdrückliche Kundenbestätigung bleiben erhalten.
Vier zusätzliche Druckregressionen bestätigen, dass der Beipackzettel keine
konkrete Lastschrift aus dem Packentwurf ankündigt. Packbetrag, aktuelle
Grammmenge, Artikel-/Kundenkarte und bisherige Druckfunktionen bleiben erhalten.

Der dezente Kartenrahmen ist in der tatsächlich zuletzt geladenen
`static-site/css/shop.css` sowie den gemeinsamen Hell-/Dunkel-Tokens
angebunden. Die Darstellung wird in beiden Themes auf allen vier Ansichten
mit mindestens 1,5:1 Kontrast zum Kartenhintergrund geprüft; der zuvor
überschriebene Inline-Rahmen allein erfüllte dies nicht. Es werden keine
zusätzlichen Kartenschatten eingeführt.

Die UI-Tests verwenden lokale API-Fixtures, auch für bestehende Kontoabläufe.
Ein grüner UI-Freigabetest beweist deshalb keine erlaubte neue Mandatserteilung:
der echte Backendpfad bleibt bis zur freigegebenen Speicher-/Zustellkonfiguration
mit `mandate_evidence_blocked` gesperrt. Die vollständige fachliche Abnahme
B130/B140 bleibt trotz grüner automatischer Tests offen.

### Prüfumfang der Fertigstellung

- B090: kompakte Zusammenfassungen, zugängliches Auf-/Zuklappen,
  servergeprüfte Wiederbestellung mit kanonischen Preisen, ausdrücklicher
  Bestätigung und unverändertem Entwurf bei Abbruch/Prüffehler testen.
- B070: gemeinsame Einbettung inklusive Kontextfiltern, bestehendem
  Sammeldruck, Packen, Statusaktionen und Personalberechtigung prüfen.
- B040/B100/B110/B120: Persistenz und gesperrte Betriebsvoraussetzungen
  technisch implementieren und offline nachweisen; keine Betriebs- oder
  Rechtsfreigabe durch bestandene Mocktests behaupten.

### Historischer Teilstand für den früheren freigegebenen TEST-Rollout

- B005/B030: Null-Lieferungsstorno, finale Packpositionen und Serversumme
  sind implementiert; gezielte API-/Oberflächentests liegen vor.
- B040: Versand nach erfolgreichem Speichern und bewusster Neuversand im
  Browser sind implementiert. Auch Teilmengen lösen eine Nachricht mit den
  gespeicherten Serverwerten aus. Persistente Outbox bleibt offen.
- B010/B060: Statusfolge und Stornogates sind in beiden APIs und den drei
  internen Einstiegen angebunden. Fakturiert bleibt im Kundenshop offen;
  Fortschritt, Nachrichten und Stornosperre sind angepasst. Die komplette
  Aufgabe bleibt wegen B001/B050 und der manuellen Abnahme offen.
- B020 hatte einen read-only Vorschau-Endpunkt für Katalog, Preise, Abholslot
  und Ausschlüsse; Tests: 28 Tests und 58 Untertests bestanden. Die damals
  noch fehlende Kundenbestätigung ist inzwischen angebunden. Die frühere
  Annahme einer benötigten Mengenquelle wurde durch die Nutzerklärung
  ausdrücklich korrigiert: Nur die Freischaltung am Abholtag ist zu prüfen.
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

### Freigegebene Schichtansicht

- B160: Gemeinsamen Tages-/Fenster-/Statusfilter, Historienzustand und
  unabhängige Menü-/Schichtzaehler spezifizieren und implementieren.
  Nachweis TC-BF-23,24.
- B161: Mockup-Kopf, Schnellfilter und adaptives Kartenraster in derselben
  CMS-/Kiosk-Komponente einsetzen. Bestehende Detail-/Packknoten erhalten;
  Quelle ungefiltert übertragen, Sammelaktionen und Tagesgruppen behalten,
  CSV und Kommissionierliste an sichtbare Auswahl binden.
  Nachweis TC-BF-25,26 sowie bestehende Pack-/Druck-/Statusregressionen.
- B162: Vier Ansichten und beide Themes prüfen, Screenshots ansehen,
  ausschließlich eigene Dateien committen, dev/TEST deployen und
  ausgelieferten Stand prüfen. Keine echten Bestell-/Versandaktionen.
- B163: Lieferantennummer im Packdetail und Beleg unverändert als Code128
  anzeigen; gepackte Menge separat zeigen und ungültige/fehlende Nummern
  sichtbar behandeln. Nachweis TC-BF-20..22.
- B164: Eingebettetes Kiosk-Panel flächig nutzen, Tablet-Raster auf die
  verfügbare Breite anpassen und die Mobil-Listenhöhe über 50 % halten.
  Nachweis TC-BF-25 in allen vier Ansichten und beiden Themes.
- B165: Schapfl-Kundennummer im Auftragskopf lokal als Code128 anzeigen,
  führende Nullen erhalten und fehlende/ungültige Nummern sichtbar behandeln.
  Nachweis TC-BF-19.

Lokale Abnahme B160/B161: 68 gezielte Playwright-Tests bestanden auf
375x667, 768x1024, 1280x800 und 686x1095. Geprüft sind Filterkombination,
unabhängige Tages-/Menüzähler, aktuelle tatsächliche Abholfenster, fehlende
Fenster, offene Altaufträge, Historienrückkehr, Null-Badges und Wiederholung
nach Abruffehler. Sammelansicht, Packentwurf/Fokus, Gruppen-Tastatur,
Statusfolge, Outbox und Lieferanten-Code128-/Kundenkarten-Belege bleiben geprüft.
CSV und Kommissionierliste enthalten nur die sichtbare Auswahl.
Das Raster zeigt 3/2/2/1 Spalten; die sichtbare Listenhöhe liegt in allen
Zielansichten über der harten 50-Prozent-Grenze. Hell/Dunkel wird im neuen
Test über die tatsächliche Systemvorgabe samt CMS-Freigabe gewechselt;
kein neuer manueller Theme-Modus. Kiosk-Hilfe und Bereichswechsel bleiben
über Weitere bedienbar. JavaScript-/Inline-Syntax und Diff-Prüfung bestanden.
Tests verwenden ausschließlich Beispielaufträge und abgefangene APIs;
keine echte Bestellung, Nachricht oder Schapfl-Buchung wird ausgelöst.
B162 abgeschlossen: Commit `f6036e73` wurde auf `dev` veröffentlicht.
TEST-Workflow `51681628609` war erfolgreich. Neun ausgelieferte HTML-/CSS-/
JS-Dateien stimmen nach Cache-Bypass exakt mit der Implementierung überein.
28 weitere gezielte Tests gegen die ausgelieferte TEST-Seite bestehen auf
allen vier Zielansichten einschließlich sichtbarem TEST-Banner; die acht
Hell-/Dunkel-Screenshots wurden angesehen. Auch dort verwenden die Tests
ausschließlich abgefangene Beispiel-APIs. Kein echter Bestell-/Versand-/
Hardwaretest und keine Produktionsbereitstellung. Fremde Arbeitsänderungen
blieben unveröffentlicht.

| Spec | Aufgabe(n) |
|---|---|
| TC-BF-01 | B080,B140 |
| TC-BF-02..04 | B020,B090,B140 |
| TC-BF-05..06 | B010,B060,B070,B140 |
| TC-BF-07 | B001,B050,B140 |
| TC-BF-08,12..13,16 | B010,B060,B070,B140 |
| TC-BF-09,11 | B030,B060,B140 |
| TC-BF-10 | B040,B140 |
| TC-BF-17 | B041,B140 |
| TC-BF-14 | B050,B140 |
| TC-BF-15 | B005,B030,B060,B140 |
| TC-SEPA-01,05,06 | B100,B140 |
| TC-SEPA-02 | B110,B140 |
| TC-SEPA-03..04 | B120,B140 |
