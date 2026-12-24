# Bestandsfunktionen — Vorher-/Nachher-Zuordnung

Dieses Mapping erfasst den Stand vor Umsetzung. Änderungen sind nur wie
ausdrücklich durch den Nutzer freigegeben zulässig. Tests und Implementierung
werden auf diese Zuordnung und [`spec.md`](./spec.md) zurückgeführt.

## Kunden-Shop: `static-site/shop.html`

| Bereich/Funktion | Vorher | Ziel nachher | Nachweis |
|---|---|---|---|
| Sortiment, Kategorien, Suche, Favoriten | Vorhandene Katalog-/Filter-/Favoritenansicht | Erhalten; primärer Arbeitsbereich wird nicht von Bestellhistorie verdrängt. Katalog und Checkout verwenden denselben veröffentlichten, gültigen Angebotspreis über den Artikelstrichcode; Preisabruf-Fehler werden nicht durch Standardpreise verschwiegen | TC-BF-01,02 |
| Warenkorb | Mengen, Entfernen, Summe, Abholtag/-slot, Notiz und Checkout | Dieselbe Warenkorbinstanz in verstellbarer Split-Ansicht und breitem Dialog; Mengen, Entfernen, Notiz, Abholtermin, Checkout und Scrollzustände bleiben beim Wechsel erhalten; Maus/Touch/Tastatur, Escape, Fokus und Android-Zurück bleiben bedienbar. Geladene Katalogpreise aktualisieren gespeicherten Entwurf und beide Summenanzeigen gemeinsam, ohne Mengen oder Notiz zu verlieren | TC-BF-01 |
| Mobile Warenkorbsteuerung | Vorhandene Warenkorb-Bedienung in der Shopansicht | Erhalten; auf schmalen Ansichten über zugängliche Aktion erreichbar | TC-BF-01 |
| Eigene Bestellungen | Liste, Status, Details, Nachrichten, Storno und Historie | Erhalten, kompakt neu geordnet und responsiv; Fakturiert bleibt offen, beide Shop-Fortschrittsanzeigen verwenden die explizite Statusfolge, Nachrichten und Stornosperre bleiben konsistent | TC-BF-02,13 |
| Wiederbestellung | `reorderFromHistory` übernimmt frühere Mengen direkt in den Warenkorb und überspringt Artikel, die im aktuell geladenen Katalog nicht gefunden werden; es gibt dabei keine Prüfung für den neu gewählten Abholtag | Vorabprüfung für den ausgewählten Abholtag; verfügbare Teilmengen erst nach verständlicher Bestätigung übernehmen | TC-BF-03,04 |
| Checkout und Berechtigung | Serverseitige Einkaufsberechtigung, Preis-/Slot-/Katalogprüfung | Unverändert beibehalten; Warenkorb-UI gewährt keine Berechtigung | TC-BF-01,04 |

## Interne Bestellung: `static-site/shop-admin.html`, `static-site/kiosk.html`,
`api/shop-order`, `api/shop-notify`

| Bereich/Funktion | Vorher | Ziel nachher | Nachweis |
|---|---|---|---|
| CMS-Bestellverwaltung | CMS zeigt eine eigene Bestellliste mit direkten Aktionen „Abholbereit“ und „Abgeholt“ sowie separatem Sprung ins Shop-Admin; zusätzlich existieren andere Shop-Einstiege | Eine gemeinsame Bestellkomponente; CMS-Aktionen dürfen keine abweichende Statusfolge behalten | TC-BF-05,06,12 |
| Kiosk-Shopabholungen | Eigenständiger Bereich mit Filtern für zu erledigen/heute/überfällig/Historie und Status-/Abholaktionen; Packdialog ist separat implementiert | Dieselbe Shop-Bestellkomponente wie im CMS; Mittagstisch und andere Kioskbereiche bleiben getrennt | TC-BF-05,06 |
| Statusmodell und APIs | Neu, In Bearbeitung, Abholbereit, Abgeholt, Storniert. `api/shop-order` und `api/shop-admin` erlauben Status-PATCHes ohne vollständige Übergangsprüfung; Abholscan akzeptiert In Bearbeitung oder Abholbereit | Vorhandene Stati beibehalten, „Fakturiert“ ergänzen und in beiden APIs explizite Transitionen erzwingen. Erst nach Schapfl-Bestätigung „Fakturiert“, dann „Abholbereit“, zuletzt „Abgeholt“; Abholscan nur aus Abholbereit. Storno nach Fakturiert nur nach bestätigter Schapfl-Korrektur | TC-BF-06,08,12,13,16 |
| Packdaten und Summe | Shop-Admin/Kiosk speichern `pack_json`; Summe wird im Browser bzw. Beleg berechnet. Der Packabschluss aktualisiert nicht nachweislich Bestellpositionen und `gesamtsumme` zusammen mit den Packdaten | Finale Mengen, Positionen und Summe serverseitig konsistent speichern, bevor Fakturierung möglich ist | TC-BF-09,11 |
| Beipackzettel-/Lieferschein-Barcodes | Ausdruck nutzt statische Artikelcodes/EAN oder Code128-Fallback und Bestellnummer. Kiosk lädt Code128-Bilder eines externen Dienstes; Bildfehler werden versteckt. Kundenbarcode fehlt auf dem Lieferschein | Fleischwaagen-Code-Struktur je Position nutzen; tatsächliche Stück-/Gewichtsmenge und Preis auflösen; Schapfl-Kundennummer zusätzlich als Code128 drucken. Keine unbelegte externe Bild-API oder stillen Barcodefehler | TC-BF-07,14 |
| Fehlmengenbenachrichtigung | Fehlmengenpfad fragt „trotzdem Abholbereit?“, meldet Artikelbezeichnungen und sendet vor dem Speichern nicht-blockierend. Fehlerantwort wird von den Arbeitsoberflächen nicht ausgewertet; die Nachricht enthält keine korrigierte Positionen-/Betragsübersicht | Fehlmenge automatisch reduzieren; erst nach erfolgreichem Speichern exakte neue Positionen/Summe zustellen; wenn keine Position übrig bleibt, stornieren und den Kunden informieren; Zustellfehler sichtbar nachverfolgen | TC-BF-09..11,15 |
| Kundenkommunikation | Bestellbestätigung und Status-/Fehlmengen-Mails; Mail/Push können nicht-blockierend fehlschlagen | Bestehende Hinweise erhalten; Mandatskopie und Rechnung mit Betrag/Fälligkeit ergänzen; Zustellstatus nachverfolgen | TC-BF-10,11, TC-SEPA-02..05 |
| Zugriff | Personal- und Kundenwege nutzen getrennte Authentisierung; vorhandene Endpunkte und CMS/Kiosk-Einstiege | Bestehende Personal-Authentisierung und getrennte Kundendatenzugriffe erhalten; keine neuen öffentlichen Adminwege | TC-BF-05 |
| Bestellarten | Shop- und andere Bestellarten leben in einem Kiosk mit getrennten Bereichen | Shopprozess vereinheitlichen, Mittagstisch/andere Bestellabläufe unverändert halten | TC-BF-06 |

## Lastschrift/Mandat: `api/shop-account`, `api/shop-order`,
`api/shop-notify`, `static-site/mein-konto.html`

| Bereich/Funktion | Vorher | Ziel nachher | Nachweis |
|---|---|---|---|
| Antrag/Mandat | Versionierter Antragssnapshot; vollständige IBAN ist im Profil geschützt, normaler Snapshot maskiert | Antragssnapshot plus unveränderlicher, zugriffsbeschränkter Auditnachweis einschließlich exakter Textversion | TC-SEPA-01,06 |
| IP-/Änderungsnachweis | IP-Erfassung bzw. Unveränderbarkeit des bisherigen Ereignisverlaufs nicht belegt; veränderbare/begrenzte Verlaufseinträge sind kein unveränderliches Audit | IP nur nach Datenschutzfreigabe; append-only Nachweis mit kontrollierter Aufbewahrung, ohne Schreib-/Löschweg in normalen Endpunkten | TC-SEPA-01,06 |
| Mandatskopie | Kein bestätigter automatischer, vollständiger Mandatsbeleg beim Kunden | Unverzügliche Mandatskopie mit Referenz, Gläubiger-ID und Textversion; Versandstatus beobachtbar | TC-SEPA-02 |
| Bestellbestätigung/Rechnung | Bestellmail nennt ungefähren Betrag; Shop-Admin-Druck erstellt Beipackzettel, keine Rechnung mit final gepacktem Betrag und konkretem Fälligkeitsdatum. AGB §3(2) nennt den Preis eine Schätzung, §8(2) mindestens fünf Tage Pre-Notification | Schapfl-Lieferschein wird nach finalem Packen manuell fakturiert; Rechnung enthält exakten Betrag und konkretes Fälligkeitsdatum. Gewünschter Vorlauf ein Tag erst nach Anpassung/Freigabe der widersprechenden AGB-Regel | TC-SEPA-03,04 |
| Fakturierungsnachweis | Kein eigener Fakturiert-Status im Statusmodell | Personal bestätigt nach Schapfl-Erfassung „Fakturiert“; „Abholbereit“ und „Abgeholt“ folgen getrennt | TC-BF-08 |

## Ausdrücklich außerhalb der Änderung

| Bereich | Erhalt |
|---|---|
| Mittagstisch-, Geräte- und unabhängige Bestellungen | Keine Umstellung auf Shop-Status, Lastschrift oder gemeinsame Shop-Validierung |
| Direkte Bankeinzüge und Bankdateien | Nicht implementieren oder als durchgeführt ausweisen |
| Mandatstexte, AGB und Datenschutztexte | Nicht eigenmächtig ändern; nur nach zuständiger Freigabe |
| Bestehende unabhängige Shop- und Kontofunktionen | Erhalten, soweit nicht in der Spezifikation ausdrücklich abweichend beschrieben |

## Testlücken im Bestand

`tests/test_shop_order_validation.py` deckt Checkout-/Katalogvalidierung ab,
enthält aber keine Transitionstests für die Shop-Status-APIs oder finale
Packdaten. `tests/shop-admin.spec.js` prüft Shop-Admin-Grundlagen und
Oberflächenbestandteile, nicht den Packen→Fakturiert→Abholbereit→Abgeholt-
Prozess. Entsprechende Mock-/E2E-Tests sind Teil der neuen Abnahme.

## Nachweise und Grenzen des lokalen Arbeitsstands

| Bestehende Funktion | Tatsächliche Zuordnung nach Änderung | Nachweis/Grenze |
|---|---|---|
| Historie mit Nachrichten, Status und Storno | Geschlossene Zusammenfassung; dieselben Detailaktionen nach Aufklappen | Kundenworkflow: Fakturiert bleibt offen, Wiederbestellung mit kanonischen Preisen/Abbruch/Ausschlüssen; geprüft wird nur die Freischaltung am neuen Abholtag, keine Bestandsmenge |
| Sofortige Wiederbestellung | Servervorschau und ausdrückliche Bestätigung; vorhandene Menge wird ersetzt, andere Artikel bleiben erhalten | `tests/shop-kundenworkflow.spec.js`, `tests/test_shop_reorder_preview.py`; keine echte Bestellung |
| CMS-Einzelaktionen und Kiosk-Packdialog | Gemeinsame gleichursprüngliche Shop-Admin-Einbettung; alter sichtbarer Tabellenrenderer entfernt, Packeinstieg weitergeleitet | CMS-/Kiosk-Statustests, serverseitige Transitionstests; kein neuer öffentlicher Adminzugang |
| Kiosk-Filter, Sammel-Auf-/Zuklappen, Tagesgruppen | Elternfilter bleiben erhalten; Sammelaktionen und Tastatur-Tagesgruppen steuern dieselbe gemeinsame Liste | Packentwurf/Fokus nach Elternreload und Sammelaktionen auf allen vier Ansichten geprüft |
| Kommissionierliste | Bestehender CMS-Sammeldruck bleibt separat erhalten und berücksichtigt Fakturiert | Keine Entfernung des Sammeldrucks zugunsten der Einzelansicht |
| Packen, Fakturiert, Abholbereit, Abgeholt und Storno | Bestehende explizite Serverregeln in beiden APIs; dieselben sichtbaren Bearbeitungsaktionen | Offline-Reihenfolge/Fehlmengen/ETags/Stornogate geprüft; manuelle Schapfl-Buchung/Korrektur nicht echt abgenommen |
| Bestätigung der Schapfl-Erfassung | Gemeinsamer Dialog plus ausdrücklicher API-Vertrag; Personalbestätigung/Serverzeit gemeinsam mit Fakturierung in `dl_pack_json`; sichtbar nach Neuladen in CMS/Kiosk/Standalone | Fehlende/falsche Bestätigung erzeugt weder Schreibzugriff noch Nachricht. Auch beim Storno bleiben finale Packdaten/Erfassungsnachweis erhalten. Altaufträge ohne gespeicherten Nachweis erhalten keinen erfundenen Nachweis und bleiben bearbeitbar. |
| Bestell-/Status-/Fehlmengenhinweis | Auftrag und Versandabsicht im selben Changeset; danach serverseitiger Versanddienst mit kanalweiser Outbox, bewusstem Neuversand und Wiederherstellung fehlender Altvorgänge | TC-BF-17 und 214 gemeinsame Backendtests bestanden. Schema eingerichtet/veröffentlicht; echter lesender Outboxzugriff und Datumsvertrag geprüft. Kein echter Versand-/Zustellnachweis oder Live-Changeset-Schreibtest |
| Einzel-Beipackzettel | Lokale echte Kundennummer/Code128; aktuelle sichtbare Packmenge auch bei mobiler Inline-Bearbeitung; Artikelnummer und vollständiger Artikelcode als Text | Kundenbarcode mit führenden Nullen, 750-g-Entwurf und korrekter Summe getestet; Positions-Scanbarcodes wegen fehlender aktiver Code-Struktur ausdrücklich nicht freigegeben |
| Dezenter Artikelrahmen | Gemeinsame Hell-/Dunkel-Tokens und letztgeladene Shop-CSS; kein zusätzlicher Kartenschatten | Vier Ansichten, beide Themes; gemessener Kontrast mindestens 1,5:1 zum Kartenhintergrund |
| Mandatsantrag/-aktivierung | Verschlüsselte ETag-Reservierung, eingefrorener Snapshot, WORM-Abgleich und bestätigter Kontocommit; identischer Wiederanlauf nach Fehler/Reload. Aktivierung prüft bestehenden Blob ohne Upload und angenommene Mandatskopie; Profil-/unabhängige Kontofunktionen bleiben erhalten | Offline geprüft; ohne freigegebene Konfiguration keine neue Erteilung/Aktivierung und kein realer Betriebsnachweis |
| Mandatskopie | Vollständiger UTF-8-Anhang nach Kontocommit, persistenter Versandclaim, sichere Providerstatus und bewusste Personalwiederholung. Kundenwarnung bleibt nach Reload sichtbar | Providerannahme ist keine bestätigte Zustellung; realer Mailbetrieb nicht ausgeführt |
| Rechnung/Vorabinformation | Datenvorbereitung unter expliziten Gates | Keine Rechnungsausstellung, tatsächliche Zustellung, rechtliche Freigabe oder Abbuchung behaupten |
| Zahlungshinweis im Beipackzettel | Packbetrag, maskierte Bankverbindung, Kontoinhaber und monatlicher Abrechnungshinweis bleiben erhalten; keine konkrete Einzugsankündigung aus einem Packentwurf | Druckregression prüft 750-g-Entwurf, Betrag, Artikel-/Kundenkarte und ausdrückliche Abgrenzung von Rechnung/Vorabinformation |
