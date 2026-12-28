# Bestandsfunktionen — Vorher-/Nachher-Zuordnung

Dieses Mapping erfasst den Stand vor Umsetzung. Änderungen sind nur wie
ausdrücklich durch den Nutzer freigegeben zulässig. Tests und Implementierung
werden auf diese Zuordnung und [`spec.md`](./spec.md) zurückgeführt.

## Neue abgestimmte Nachbesserungen

| Vorher | Freigegebenes Nachher | Nachweis |
|---|---|---|
| Dialog bleibt nach Statusaktion offen und wird neu geladen | Nach erfolgreich gespeicherter Statusaktion oder geöffnetem Beipackzettel schließt die Bestellansicht; Fehler/blockiertes Popup halten sie offen; Autosave, Barcode-Zoom und Wiederholung schließen nicht | TC-BF-41 |
| Kartenaktion „Abholen“ öffnet nur den Dialog | Kartenaktion „Abgeholt“ speichert Status 3 direkt (gleiche API, vollständige Packdaten vorausgesetzt), sonst Dialog mit Rückfrage; Doppelaufruf gesperrt | TC-BF-42 |
| Abgeholte nur über Historie mit Zeitraum | Zusätzlich Statusband „Abgeholt“ mit Zähler für Tag/Zeitfenster/Suche; Historie, offene Zähler und Schicht-Badges bleiben | TC-BF-43 |
| Stornogrund-Dialog zeigt keine bestellten Positionen | Stornogrund-Dialog zeigt alle ursprünglich bestellten Artikel mit Menge und Einheit; bestehende Bestätigungs-/Speicherlogik bleibt | TC-BF-44 |
| Nichtlieferung/Teilmenge ohne Positionsgrund, Mehrgewicht gesperrt | Pflichtgrund bei Nichtlieferung, reduzierter Stückzahl und Gewicht ab ±10 Prozent; Mehrgewicht erlaubt, Entwurf und gespeicherte Gründe erhalten | TC-BF-36 |
| Fehlmengennachricht nennt reduzierte Artikelnamen | Nachricht bei jeder Mengenänderung, mit bestellt/gepackt/Einheit/Grund und aktualisierter Summe; kurze Pushtexte mit vollständigen Details im eigenen Konto, ohne Personalmetadaten; atomare Outbox, Kanalwahl und Retry bleiben erhalten | TC-BF-37 |
| Fakturierung und Abholbereit separat im gemeinsamen Dialog | Ausdrücklich kombinierte Bestätigung mit gespeicherter Fakturierungszeit und Schapfl-Nachweis, Status 2 und atomarer Abholnachricht; Altstatus 5 bleibt bedienbar | TC-BF-38 |
| Stornierung mit separatem Browser-Versandaufruf | Bestehende gespeicherte Stornierungs-Outbox ist Versandquelle; Gründe in E-Mail/Push, kein Doppelversand oder ungeprüfter Rückzahlungsanspruch | TC-BF-39 |
| Hoher Mailkopf und leere SVG-Icon-Kacheln | Freigegebener kompakter Shop-Mailrahmen und kurze Pushtexte; Logo, Kontakt-/Shoplinks, Zahlung, Hinweise, Notiz, Artikel und Summe erhalten; andere Mails unverändert | TC-BF-40 |
| Kunden-/Positionsbarcodes erscheinen im Detail sehr klein; Packposition verwendet Lieferantennummer | Scanbare Geometrie mit Ruhezonen; gepackte Packlistenposition verwendet unveränderten Artikelstrichcode, Menge separat; Beipackzettel-Lieferantencode erhalten | TC-BF-27,35 |
| Artikelbarcode belegt in jeder Packposition eine eigene Zeile | Ab 600 px steht der unveränderte Barcode in der Positionszeile neben dem Namen, „Barcode vergrößern“ unter dem Namen; Höhe, Modulbreite, Ruhezone, Menge, Preis, Liefergrund und Aktionen erhalten; bis 599 px bleibt die eigene Zeile | TC-BF-35 |
| „Bearbeitung starten“ führt 0→1 ohne Annahmenachricht aus | „Bestellung annehmen“ führt bewusst 0→1 aus, mit atomarer zusätzlicher Nachricht; Öffnen bleibt ohne Schreiben | TC-BF-28 |
| Haupt-Packbadge zählt 0/1 unabhängig vom Abholdatum | Nur heutige Bestellungen in 0/1; zukünftige Schichtzähler und separate Überfälligkeit/Nachrichten erhalten | TC-BF-29 |
| Heute/Morgen-Schichten werden pauschal erzeugt | Tatsächlicher Öffnungs-/Feiertagskalender; vorhandene Ausnahmebestellungen bleiben explizit sichtbar | TC-BF-30 |
| Kontoreiter lädt Mittagstisch; Shop nur verlinkt, Shopabruf meldet Fehler | Eigene Shop- und Mittagstischbestellungen erkennbar anzeigen, Abruffehler nicht als Leerbestand behandeln; bestehende Detailwege erhalten | TC-BF-31 |
| Abholtag erscheint mit kleinem Zeitfenstertext | Vollständiger Wochentag/Datum prominent; andere Headerdaten und Packfläche erhalten | TC-BF-32 |
| Keine Kundenwahl der Bestellnachrichtenkanäle | Persistente E-Mail/Push/beides-Wahl, separate bewusste Browserfreigabe; Mandats-/Kontomails erhalten | TC-BF-33 |
| Keine schichtbezogene Aufbackliste; erster Einstieg unter Weitere | Dauerhaft beschrifteter Button in der Kopfleiste öffnet Popup und Druck: Backwaren aus 0/1 einer gewählten Schicht nach Artikel/Einheit summiert, mit Bestellnummern; kein Schreibzugriff. Andere Weitere-Aktionen bleiben erhalten | TC-BF-34 |
| Scan/Aktualisieren und Aufbackliste erzwingen auf schmaler Breite eine zusätzliche Kopfzeile; TEST-Listenfläche unterschreitet 50 Prozent | Vorhandene Scan-/Aktualisieren-Nodes stehen bei schmaler Arbeitsbreite direkt in der Suchzeile, sonst im Kopf; Aufbackliste bleibt beschriftet im Kopf. Labels, Listener, Suchwert und andere Funktionen erhalten, Resize ohne Schreibzugriff | TC-BF-34 |

## Freigegebene Schichtansicht: Funktionserhalt

| Vorher | Ort nach 1:1-Mockup-Übernahme | Nachweis |
|---|---|---|
| Elternfilter Zu erledigen/Heute/Überfällig und Statusselect | Gemeinsame direkte Tages-/Fenster-/Statusbänder; alle Quelldaten bleiben erreichbar, E-Mail-Suche erhalten | TC-BF-23 |
| Separate Historienleisten | Historie neben Suche mit 7/30/Alle und Abschlussstatus; getrennt gemerkte Auswahl | TC-BF-23 |
| Mehrere Statistik-/Werkzeugleisten | Zähler an Schnellfiltern, kompakter Kopf; CSV/Sammeldruck unter Weitere | TC-BF-23,26 |
| Menü-Badges Eingang/Packen/Überfällig/Nachricht | Aktuell offen und alle ungepackten mit zusätzlicher Schichtnavigation; Überfällig-/Nachrichtenhinweise bleiben | TC-BF-24 |
| Gruppenköpfe/Sammelaufklappen | Weitere: Tagesgruppen anzeigen, Alle auf-/zuklappen | TC-BF-26 |
| Packen/Status/Storno/Versand/Einzeldruck | Unveränderter bestehender Detailprozess, geöffnet von Karte/nächster Aktion | TC-BF-18,19,22,26 |
| CMS-Kommissionierliste | Gleiche Liste mit Positionen und Summen; gemeinsame sichtbare Auswahl statt unsichtbarer Elternvorfilterung | TC-BF-26 |
| Kiosk-/CMS-Navigation und Bestellschlusszeiten | Die gemeinsame Liste nutzt das Fenster wie der Prototyp. Weitere → Bereiche / Einstellungen öffnet die bestehenden Bereichsaktionen; CMS-Bestellschlusszeiten bleiben gesondert erreichbar. Kiosk-Hilfe steht oberhalb der Arbeitsfläche | TC-BF-26 |
| Prototyp-Schalter Hell/Dunkel | Bestehende zentrale CMS-Freigabe und Systemdarstellung bleiben verbindlich; Menü erklärt die Einstellung, statt eine abweichende Seitenregel einzuführen | TC-BF-25 |

## Kunden-Shop: `static-site/shop.html`

| Bereich/Funktion | Vorher | Ziel nachher | Nachweis |
|---|---|---|---|
| Sortiment, Kategorien, Suche, Favoriten | Vorhandene Katalog-/Filter-/Favoritenansicht | Erhalten; primärer Arbeitsbereich wird nicht von Bestellhistorie verdrängt. Katalog und Checkout verwenden denselben veröffentlichten, gültigen Angebotspreis über den Artikelstrichcode; Preisabruf-Fehler werden nicht durch Standardpreise verschwiegen | TC-BF-01,02 |
| Warenkorb | Mengen, Entfernen, Summe, Abholtag/-slot, Notiz und Checkout | Dieselbe Warenkorbinstanz in verstellbarer Split-Ansicht und breitem Dialog; Mengen, Entfernen, Notiz, Abholtermin, Checkout und Scrollzustände bleiben beim Wechsel erhalten; Maus/Touch/Tastatur, Escape, Fokus und Android-Zurück bleiben bedienbar. Geladene Katalogpreise aktualisieren gespeicherten Entwurf und beide Summenanzeigen gemeinsam, ohne Mengen oder Notiz zu verlieren | TC-BF-01 |
| Mobile Warenkorbsteuerung | Vorhandene Warenkorb-Bedienung in der Shopansicht | Erhalten; auf schmalen Ansichten über zugängliche Aktion erreichbar | TC-BF-01 |
| Eigene Bestellungen | Liste, Status, Details, Nachrichten, Storno und Historie | Erhalten, kompakt neu geordnet und responsiv; Paketiert und Fakturiert bleiben offen, beide Shop-Fortschrittsanzeigen verwenden die explizite Statusfolge, Nachrichten und Stornosperre bleiben konsistent | TC-BF-02,13,18 |
| Wiederbestellung | `reorderFromHistory` übernimmt frühere Mengen direkt in den Warenkorb und überspringt Artikel, die im aktuell geladenen Katalog nicht gefunden werden; es gibt dabei keine Prüfung für den neu gewählten Abholtag | Vorabprüfung für den ausgewählten Abholtag; verfügbare Teilmengen erst nach verständlicher Bestätigung übernehmen | TC-BF-03,04 |
| Checkout und Berechtigung | Serverseitige Einkaufsberechtigung, Preis-/Slot-/Katalogprüfung | Unverändert beibehalten; Warenkorb-UI gewährt keine Berechtigung | TC-BF-01,04 |

## Interne Bestellung: `static-site/shop-admin.html`, `static-site/kiosk.html`,
`api/shop-order`, `api/shop-notify`

| Bereich/Funktion | Vorher | Ziel nachher | Nachweis |
|---|---|---|---|
| CMS-Bestellverwaltung | CMS zeigt eine eigene Bestellliste mit direkten Aktionen „Abholbereit“ und „Abgeholt“ sowie separatem Sprung ins Shop-Admin; zusätzlich existieren andere Shop-Einstiege | Eine gemeinsame Bestellkomponente; CMS-Aktionen dürfen keine abweichende Statusfolge behalten | TC-BF-05,06,12 |
| Kiosk-Shopabholungen | Eigenständiger Bereich mit Filtern für zu erledigen/heute/überfällig/Historie und Status-/Abholaktionen; Packdialog ist separat implementiert | Dieselbe Shop-Bestellkomponente wie im CMS; Mittagstisch und andere Kioskbereiche bleiben getrennt | TC-BF-05,06 |
| Statusmodell und APIs | Neu, In Bearbeitung, Abholbereit, Abgeholt, Storniert. `api/shop-order` und `api/shop-admin` erlauben Status-PATCHes ohne vollständige Übergangsprüfung; Abholscan akzeptiert In Bearbeitung oder Abholbereit | Vorhandene Stati beibehalten; Packabschluss als Paketiert=6, separate bestätigte Fakturierung=5, danach Abholbereit und Abgeholt. Beide APIs erzwingen dieselben Transitionen; Abholscan nur aus Abholbereit. Storno nach Fakturiert nur nach bestätigter Schapfl-Korrektur | TC-BF-06,08,12,13,16,18 |
| Packdaten und Summe | Shop-Admin/Kiosk speichern `pack_json`; Summe wird im Browser bzw. Beleg berechnet. Der Packabschluss aktualisiert nicht nachweislich Bestellpositionen und `gesamtsumme` zusammen mit den Packdaten | Finale Mengen, Positionen und Summe serverseitig konsistent speichern, bevor Fakturierung möglich ist | TC-BF-09,11 |
| Beipackzettel-/Lieferschein-Barcodes | Ausdruck nutzt statische Artikelcodes/EAN oder Code128-Fallback und Bestellnummer. Kiosk lädt Code128-Bilder eines externen Dienstes; Bildfehler werden versteckt. Kundenbarcode fehlt auf dem Lieferschein | Lieferantennummer aus `artikelnummer` unverändert lokal als Code128 für gepackte Artikel; Menge bleibt separat. Kundenkarte zusätzlich als Code128 im Detailkopf und Beleg. Fehlende Nummer/Menge sichtbar, Druck gesperrt; echte Schapfl-Scanabnahme separat | TC-BF-07,14,20..22 |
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
| Einzel-Beipackzettel | Lokale echte Kundennummer/Code128; aktuelle sichtbare Packmenge auch bei mobiler Inline-Bearbeitung; Artikelnummer und vollständiger Quellcode als Text; unveränderte Lieferantennummer als CODE128 | TC-BF-20..22: aktuelle Packmenge, Code128-Werte, Betrag und Schreibfreiheit geprüft. Fehlende Nummer/Menge sperrt Drucken sichtbar. Echte Schapfl-Abnahme offen |
| Kundenkarte im Packdetail | Schapfl-Kundennummer bislang nur in den Kundendaten bzw. auf dem Beipackzettel als Barcode | Lokaler Code128 direkt im Auftragskopf, mit sichtbarer Nummer und erhaltenen führenden Nullen; fehlende/ungültige Nummer sichtbar | TC-BF-19 |
| Dezenter Artikelrahmen | Gemeinsame Hell-/Dunkel-Tokens und letztgeladene Shop-CSS; kein zusätzlicher Kartenschatten | Vier Ansichten, beide Themes; gemessener Kontrast mindestens 1,5:1 zum Kartenhintergrund |
| Mandatsantrag/-aktivierung | Verschlüsselte ETag-Reservierung, eingefrorener Snapshot, WORM-Abgleich und bestätigter Kontocommit; identischer Wiederanlauf nach Fehler/Reload. Aktivierung prüft bestehenden Blob ohne Upload und angenommene Mandatskopie; Profil-/unabhängige Kontofunktionen bleiben erhalten | Offline geprüft; ohne freigegebene Konfiguration keine neue Erteilung/Aktivierung und kein realer Betriebsnachweis |
| Mandatskopie | Vollständiger UTF-8-Anhang nach Kontocommit, persistenter Versandclaim, sichere Providerstatus und bewusste Personalwiederholung. Kundenwarnung bleibt nach Reload sichtbar | Providerannahme ist keine bestätigte Zustellung; realer Mailbetrieb nicht ausgeführt |
| Rechnung/Vorabinformation | Datenvorbereitung unter expliziten Gates | Keine Rechnungsausstellung, tatsächliche Zustellung, rechtliche Freigabe oder Abbuchung behaupten |
| Zahlungshinweis im Beipackzettel | Packbetrag, maskierte Bankverbindung, Kontoinhaber und monatlicher Abrechnungshinweis bleiben erhalten; keine konkrete Einzugsankündigung aus einem Packentwurf | Druckregression prüft 750-g-Entwurf, Betrag, Artikel-/Kundenkarte und ausdrückliche Abgrenzung von Rechnung/Vorabinformation |

## Personal-Mockup und eigener Paketiert-Schritt

| Vorherige Angabe/Funktion | Neuer Ort und unveränderter Vertrag | Nachweis |
|---|---|---|
| Bestellnummer, Kunde, Status, Abholtag/-slot und Dringlichkeit | Kompakter fester Auftragskopf; vollständige Bestellnummer, E-Mail, Bestellzeit, Kundenkarte, Positionszahl und Auftragssumme zusätzlich unter „Kunde & Bestellung“ | TC-BF-19; vier Ansichten, Tastatur-Akkordeon |
| Kundenanmerkung und bearbeitbare Packanmerkung | Hinweis vor den Positionen; Bearbeitung desselben bisherigen `anmerkungen`-Felds unter „Anmerkung bearbeiten“. Keine private zweite Notiz oder neue Schemaspalte behauptet | TC-BF-19; Entwurf bleibt bei Größenwechsel erhalten |
| Packhäkchen, Artikelcode, Bezeichnung, bestellte/gepackte Menge und Einheit | Direkt in der scrollbaren Packliste; Checkbox mit 44-px-Trefferzone, Menge mit zugänglicher Beschriftung. Einzelpreis/Einheit, Teilmengenhinweis und Positionsbetrag bleiben erhalten | TC-BF-09,18,19; Teilmengen-/Druckregression |
| Packfortschritt und Summe | Vorhandener Fortschrittsbalken bleibt; „Gepackt“ im festen Fuß zählt tatsächlich markierte Positionen. Vollständige Auftragssumme bleibt separat in den Auftragsdaten | TC-BF-19; Fuß bleibt beim Listenscrollen stehen |
| Packabschluss und Fakturierung | Getrennte bestätigte Aktionen: 1→6 speichert finale Positionen, Summe und Paketierzeit ohne Schapfl-Nachweis; 6→5 ergänzt nur Personalbestätigung/Serverzeit | TC-BF-18; beide APIs, kein Überspringen, kein erneuter Fehlmengenversand |
| Statusverlauf, Rücksetzfunktionen, Erfassungs- und Stornonachweis | Unverändert erreichbare Timeline unter „Verlauf & Schapfl“, ergänzt um Paketiert. Bestehende Fakturiert-Aufträge bleiben bearbeitbar; keine Nachweise erfunden | TC-BF-18,19; Nachweis nach Reload |
| Abholbereit, Abgeholt, Beipackzettel und Storno | Nächste Aktion und Beipackzettel im festen Fuß; direkter Storno bleibt mit bisherigen Pflichtgründen/Schapfl-Korrektur erhalten | TC-BF-16,18,19; Scan lehnt Paketiert ab |
| Outbox und bewusste Wiederholung/Wiederherstellung | Native Benachrichtigungsgruppe; Fehler/unklarer Versand und Abruffehler öffnen sie automatisch. Layoutaktionen erzeugen keine Versandaufrufe | TC-BF-10,17,19; persistierter Fehler, bestätigter Retry, Abbruch |
| Mobile Detailkopie und Desktopdetail | Eine tatsächliche Arbeitsfläche wird zwischen Liste und Detailspalte verschoben; Werte, Handler, Fokus und geöffnete Gruppen bleiben erhalten, keine doppelten Feld-IDs | TC-BF-19; Größenwechsel über 1100 px in beiden Richtungen |
| CMS-/Kiosk-Navigation, Suche, Filter und Sammeldruck | Gemeinsame eingebettete Einzelbearbeitung füllt das Fenster unter dem TEST-Banner. „Bestellauswahl“ stellt die Elternansicht samt Filtern/Scrollverhalten wieder her; unveränderter Sammeldruck | TC-BF-19; Geometrie gegen gesamtes Elternfenster, Rückkehr und Packentwurf/Fokus |
| Artikel-Scanvorlage | Lieferantennummer unverändert als lokaler CODE128; gepackte Menge separat. Fehlende Nummer/Menge bleibt sichtbar und sperrt Drucken. Kundenkarte, Quellcode, Auftragsscan und Speicherwege bleiben erhalten | TC-BF-20..22; echte Schapfl-Hardware-Testscans separat offen |
