# Shop und Bestellabwicklung — Implementierungsplan

**Spec:** [spec.md](./spec.md)
**Funktionsmapping:** [function-map.md](./function-map.md)

## Liefergründe und Kundeninformationen (TC-BF-36..40)

1. `shared/shop_order_workflow.py` validiert Liefergründe beim Finalisieren,
   normalisiert ursprüngliche Mengen/Einheiten aus dem gespeicherten Auftrag
   und erlaubt begründetes Mehrgewicht. Der Vergleich verwendet `Decimal`;
   Stückgrenzen bleiben bestehen. Entwurfsspeicherung bleibt ohne
   Abschluss-Pflichtprüfung. Bestehende finale Altaufträge werden nicht
   erneut finalisiert.
2. Beide Personal-PATCH-Wege in `shop-order` und `shop-admin` übergeben
   die ausdrücklich bestätigte kombinierte Fakturierungs-/Abholaktion.
   Erst nach vorhandener Schapfl-Prüfung werden Fakturierungsnachweis,
   Abholbereitschaft und Nachricht gemeinsam gespeichert. Bestehende
   direkte Aufrufe und alte Status-5-Aufträge behalten ihren Vertrag.
3. `shared/shop_outbox.py` erkennt jede tatsächliche Mengenänderung
   statt nur Reduktionen. Ein gemeinsamer Helfer beschreibt ursprüngliche
   und finale Mengen sowie gespeicherte Gründe. Bestehender Ereignistyp,
   Changeset, Kanalwahl, Identität und bewusste Retry-Regeln werden
   wiederverwendet; keine zusätzliche Browser-Versandquelle.
4. `shop-admin.html` erhält bedarfsabhängige beschriftete Grundfelder,
   vollständiges Speichern im vorhandenen Pack-JSON und die Pflichtprüfung
   unmittelbar vor dem Packabschluss. Der vorhandene Pack-Builder wird
   für beide Ansichten gemeinsam verwendet. Die Browserprüfung skaliert
   Dezimalmengen mit `BigInt`, damit die inklusive Grenze und die
   kg-/Grammumrechnung nicht durch binäre Rundung abweichen.
   Nach dem Paketieren werden
   Lieferabweichungen einschließlich entfallener Positionen lesbar erhalten;
   Barcode, Mengen, Gesamtbetrag, Notiz und Druck bleiben bedienbar.
5. `shop-notify` verwendet für die fünf freigegebenen Shopnachrichten
   einen kompakten, tabellenbasierten HTML-Rahmen ohne SVG-Abhängigkeit.
   Der bisherige gemeinsame Mailrahmen für andere Versandwege bleibt
   unverändert. Texte/HTML werden aus gespeicherten Daten erzeugt und
   escaped; E-Mail und Push nennen Abweichungs-/Stornogründe. Keine
   ungeprüfte Abrechnungs- oder Rückzahlungsbehauptung.
   Lange Pushtexte werden mit einem eindeutigen Details-Verweis begrenzt.
   Der authentisierte Kundenabruf liefert nur lesbare Lieferabweichungen
   und Stornogründe, keine internen Packmetadaten. `mein-konto.html` zeigt
   diese im vorhandenen Bestellungenbereich; Push öffnet diesen Bereich.
6. Vorhandene Workflow-/Outbox-/Versandtests decken Pflichtgründe,
   exakte 10-Prozent-Grenzen, Mehrgewicht, Entwürfe, Legacy-Fakturierung,
   kombinierte Speicherung, Kanalwahl, Stornierung und Wiederholung ab.
   Ein fokussierter Playwrightfall prüft Grundfelder und kombinierte
   Bestätigung; lokale gerenderte E-Mails werden über vier Zielansichten
   geprüft. Kein echter Geschäftsdatenschreibtest oder Kundenversand.
   Veröffentlichung auf TEST verlangt eine gesonderte Freigabe.

## Listenaktionen (TC-BF-41..44)

1. `shop-admin.html`: `updateOrder` schließt nach jeder erfolgreich
   gespeicherten Statusaktion die Bestellansicht in allen Layouts; bei
   Speicherfehlern bleibt sie offen. Der Schließweg ist derselbe wie beim
   Zurück-Pfeil und beim Popstate.
2. Das Speichern wird aus `updateOrder` in eine wiederverwendbare Funktion
   mit PATCH, Fehlerbehandlung und Elternbenachrichtigung gezogen. Die
   Karten-Aktion „Abgeholt“ ruft sie mit `{status:3}` für die Karte auf,
   ohne `selected` zu ändern. Eignung (Status 2, alle Positionen gepackt)
   wird aus den Listendaten geprüft; sonst öffnet der Dialog.
3. `shop-order-filters.js`: `baseMatch` lässt Status 3 zu, wenn der Statusfilter
   „3“ ist; das Statusband erhält „Abgeholt“ mit eigenem Zähler für die
   gewählte Tages-/Zeitfenster-/Suchauswahl. Offene Zähler bleiben unverändert.
4. `printBeipackzettel` meldet, ob ein druckfertiger Beleg tatsächlich in
   einem Popup geöffnet wurde. Nur dann schließt die Bestellansicht; ein
   blockiertes Popup oder nicht druckfertiger Beleg lässt sie offen.
5. Stornogrund-Dialog zeigt aus den Bestellpositionen sicher escapte
   Artikelbezeichnungen, bestellte Mengen und Einheiten; API-Payload und
   Bestätigungsablauf bleiben unverändert.
6. Tests: Statusaktion und erfolgreiches Drucken schließen auf allen vier
   Zielansichten; Fehler und blockiertes Popup lassen die Ansicht offen.
   Rückfragen, direkte Kartenaktion, Doppelaufrufsperre und Artikelliste bei
   Stornierung bleiben geprüft.

## Nachbesserungen und Aufbackliste (TC-BF-27..35)

### Architektur und Änderungsumfang

1. **Bestellabruf zuerst nachvollziehen.** Die eigene Shopliste verwendet
   `api/shop-order?mode=customer`; der Kontoreiter ruft bislang nur
   `api/lunch-order?mode=my` auf. API-Antwort, Kundenprüfung und Schemafehler
   gezielt prüfen, bevor eine Backendursache behauptet oder verändert wird.
   Keine Tokens in Dateien/Logs übernehmen. Kontrollierte Fehlerfälle in
   vorhandenen Backendtests abdecken; kein erfolgreicher Leerlisten-Fallback.
2. **Gemeinsamer Kalender.** Die tatsächlichen Shop-Öffnungszeiten und
   Feiertagsregeln aus der vorhandenen Abholauswahl für Shop und Personal
   gemeinsam nutzbar machen. `shop-order-filters.js` erhält verlässliche
   Kalenderdaten; `shop-order-embed.js` überträgt sie zusätzlich in die
   bestehende ursprungs-/fenstergeprüfte Kommunikation. CMS und Kiosk bleiben
   auf derselben Quelle. Schichten mit Ausnahmebestellungen bleiben sichtbar,
   aber nicht als reguläre Öffnungsschichten. Haupt-Packzähler begrenzt auf
   heutiges lokales Abholdatum; schichtbezogene zukünftige Zähler bleiben.
3. **Auftragskopf.** In `shop-admin.html` Barcode-SVG ausdrücklich vom
   Icon-Stil abgrenzen, echte Balkenmaße und Ruhezonen erhalten. Vergrößerung
   für lange Nummern ohne Verzerrung. Abholtag mit vollständigem Datum
   hervorheben, bestehende Headerdaten erhalten; Packfläche erneut messen.
   Packliste verwendet bei markierten Positionen ausschließlich den
   hinterlegten `strichcode`; keine Ersatznummer und keine Mengen-Codierung.
   EAN-Symbologie bei verifizierbar gültigem EAN-Code, sonst passende
   CODE128-Darstellung ohne Änderung des Quellwerts. Ungültige Codes bleiben
   sichtbar. Der Lieferantencode im Beipackzettel bleibt separat erhalten.
4. **Bewusste Annahme.** Dieselbe Transition 0→1 in beiden Order-APIs
   nutzen; `shop_outbox.py` ergänzt die Annahmenachricht atomar zum
   Statuswechsel. `shop-notify` erhält getrennte Texte und Pushinhalt für
   Eingang und Annahme sowie idempotente Behandlung. Keine Statusänderung
   beim Öffnen; keine Änderung späterer Statuswerte oder Packfinalisierung.
5. **Kundenkonto und Kanäle.** `mein-konto.html` bindet eigene
   Shopbestellungen neben den bestehenden Mittagstischaufträgen ein.
   Unterschiedliche Bestellarten/Statusverträge bleiben erkennbar.
   `shop-account` ergänzt ein authentisiertes Lesen/Speichern der Kanalwahl
   im bestehenden Prozess-JSON, mit ETag-Konfliktprüfung und Erhalt aller
   anderen Prozessdaten; keine neue Dataverse-Spalte. Falls der vorhandene
   Datenvertrag diese additive Speicherung nicht erlaubt, vor Umsetzung
   abgleichen statt auf einen unfreigegebenen Ersatzspeicher auszuweichen.
   `shop-notify` beachtet die gespeicherte Wahl bei neuen Versandabsichten;
   ein nicht gewählter Kanal wird als übersprungen geführt. Bestehende
   Versandabsichten behalten ihren eingefrorenen Vertrag. Vorhandene
   Push-Aktivierung und authentisierte Gerätezuordnung wiederverwenden;
   Browserfreigabe getrennt anzeigen. Mandats-/Kontomails bleiben unberührt.
6. **Aufbackliste.** Gemeinsamer Popup-/Druckweg in `shop-admin.html`
   mit bewusster Schichtwahl und direkt beschriftetem Kopfbutton.
   Bei schmaler Arbeitsbreite werden vorhandene Scan-/Aktualisieren-Nodes
   in die bestehende Suchzeile versetzt; bei Resize zurück in den Kopf.
   Beschriftung, Listener, Suchzustand und übrige Aktionen bleiben erhalten.
   Der lokale Geometrietest verwendet auch das echte TEST-Bannerskript.
   Auswahl unabhängig von Suche/Statusband,
   ausdrücklich nur Bestellstatus 0/1. Serverseitig validierte
   Warengruppe künftig in Positionssnapshots erhalten; für Altbestellungen
   verlässliche Klassifikation aus vorhandener Artikelquelle nachladen.
   Aggregation nach Kennung und Einheit, Bestellnummern deduplizieren,
   unbekannte Klassifikation sichtbar melden. Keine neue Backstatus-
   Verwaltung, Lagerlogik oder automatische Bestellung.

### Direkt betroffene Dateien

- Frontend: `static-site/shop-admin.html`, `static-site/shop.html`,
  `static-site/mein-konto.html`, `static-site/js/shop-order-filters.js`,
  `static-site/js/shop-order-embed.js`, `static-site/js/shop-calendar.js`,
  `static-site/css/shop-orders.css`;
  tatsächliche CMS-/Kiosk-Kalendercall-sites konsistent anbinden.
- API: `api/shop-order/__init__.py`, `api/shop-admin/__init__.py`,
  `api/shop-account/__init__.py`, `api/shop-notify/__init__.py`,
  `api/shared/shop_outbox.py`, `api/push-subscribe/__init__.py`;
  vorhandene Kalender-/Katalog-/Pushhelfer
  wiederverwenden statt paralleler Regeln.
- Tests: vorhandene Shop-Kundenworkflow-, Kiosk-/CMS-Status- und APItests
  für Abruf, Konto, Statusworkflow, Outbox, Versand und Validierung;
  `tests/shop-korrekturen.spec.js` und `tests/test_shop_device_push.py`
  für Aufbackliste/Kalender und authentisierte Gerätezuordnung.
- Dokumentation: Spezifikation, dieser Plan, Aufgaben und Funktionsmapping.

### Nachweis und Grenzen

Gezielte Backendtests für Annahmeatomizität, doppelte Anfragen,
Kanalwahl/Konflikte, eigene Bestellungen und Klassifikation. Wenige gezielte
Playwrightfälle prüfen echte Barcodegeometrie, vollständigen Abholtag,
heutige Badges, Feiertag/Sonntag/Halbtag, Ausnahmebestellungen, Konto-
Teilabruffehler und Popup-/Drucksummen auf allen vier Zielgrößen.
Kein realer Kundenversand, Hardware-Scan oder Geschäftsdatenschreibtest.
TEST-Deployment ist ein gesonderter, ausdrücklich freizugebender Schritt;
danach Viewportprüfungen wie gewünscht im Hintergrund. Fremdänderungen
bleiben unangetastet. Kein Produktionsdeploy.

Die Aufbackliste ist eine schichtbezogene Mengenübersicht. Der neu
freigegebene Artikelstrichcode betrifft die Packliste je Bestellung;
für die Aufbackliste wurde bislang kein zusätzlicher Barcodeauftrag erteilt.

### Freigegebenes Schicht-Mockup (TC-BF-23..26)

Die gemeinsame Embed-Ansicht in `shop-admin.html` erhält den Aufbau des
abgenommenen Mockups, nicht einen neuen Entwurf. Ein gemeinsamer reiner
Helfer `js/shop-order-filters.js` bestimmt lokale Tage, tatsächliche
Abholfenster, offene/ungepackte Mengen, Überfälligkeit und Filterung.
Eltern- und Kindrahmen verwenden denselben Vertrag. Die bedienbare
Schichtnavigation gehört zur gemeinsamen Einbettung; ihre Menü-Zähler
werden zusätzlich am tatsächlichen Kiosk-/CMS-Menü gezeigt.
Die neue schmale CSS-Datei baut auf `dl-design.css` auf. Die vorhandenen
Pack-/Detailknoten und alle Speicher-/Statushandler bleiben unverändert.
Der Prototyp-Themewechsel wird nicht als neue globale Theme-Regel kopiert:
`theme.js` bleibt mit CMS-Freigabe und Systemauswahl maßgeblich; der
entsprechende Menüpunkt öffnet die gemeinsame erläuternde Meldung.
Gruppen, Sammelaktionen und die bestehenden Druckwege bleiben erreichbar.
Die Same-Origin-Brücke überträgt zusätzlich Ansichtsfilter und Sammelansicht;
kein Ansichtsereignis wird als Speichervorgang interpretiert.
Kiosk und CMS liefern alle geladenen Aufträge statt vorgefilterter Listen.
Zieltests verwenden ausschließlich gemockte APIs; nach gezielter Prüfung
werden ausschließlich eigene Dateien auf `dev` veröffentlicht. Die
ausgelieferten TEST-Dateien und Browseransicht werden danach erneut geprüft.
Bestehende Fremdänderungen werden weder gestaged noch überschrieben.

### Getrennter Packabschluss (TC-BF-18)

Status 6 wird als Paketiert zwischen 1 und 5 eingefuegt; bestehende Werte
bleiben unveraendert. Der gemeinsame Workflow finalisiert Packdaten bei 1→6.
6→5 liest diese unveraendert und ergaenzt ausschliesslich den serverseitigen
Schapfl-Nachweis. Fehlmengen-Outbox entsteht atomar bei 1→6. Gemeinsame
Personalansicht, Kundenfortschritt, offene Listen und Kiosk-Kompatibilitaet
erhalten den neuen Schritt. Kein neues Dataverse-Feld ist erforderlich:
das vorhandene Ganzzahlfeld erlaubt 0 bis 10. Bestehende Status-5-Auftraege
werden nicht migriert. Backend- und Vier-Ansichten-Tests pruefen die Trennung.

### Uebergebener Personal-Mockup (TC-BF-19)

`shop-admin.html` bleibt die gemeinsame Quelle fuer CMS und Kiosk. Der
bestehende Renderer erhaelt einen kompakten Kopf, eine scrollende Arbeitsliste
und einen festen Fuss; IDs und Pack-/Status-/Druckhandler bleiben gleich.
Kontakt/Bestellzeit, Verlauf/Schapfl und Anmerkung erhalten native Akkordeons.
Versandfehler oeffnen das Versandakkordeon, ohne einen Versand auszufuehren.
Die Schapfl-Kundennummer wird zusätzlich direkt im Auftragskopf als lokaler
Code128-Barcode dargestellt; führende Nullen bleiben erhalten.
Die bestehende mobile Inlineansicht verwendet denselben DOM-Vertrag.
Statt Kopien mit doppelten Feld-IDs wird dieselbe Arbeitsfläche mit ihren
Handlern und Eingabewerten zwischen Inlineansicht und Desktopspalte
verschoben; ein Größenwechsel erhält auch Fokus und offene Gruppen.
Bestehende Tokens und Bedienelemente werden weiterverwendet; kein neues
Layout schreibt Packdaten. Fortschrittsbalken sowie direkter Stornoknopf
bleiben erhalten, statt nicht gesondert freigegebene Entfaelle umzusetzen.
Das Funktionsmapping ordnet die bisherigen Angaben und Aktionen dem neuen
Ort zu. Playwright misst Footer/Arbeitsflaeche und prueft die Aktionen auf
375x667, 768x1024, 1280x800 und 686x1095.
Die bestehende ursprungs- und fenstergeprüfte Embed-Kommunikation überträgt
zusätzlich nur den lokalen Ansichtsstatus. Der Elternrahmen füllt während
der Einzelbearbeitung das Fenster unter einem sichtbaren TEST-Banner;
Rückkehr stellt seinen vorherigen Stil und das Seitenscrollen wieder her.
Es werden keine Auftragsdaten geschrieben oder Elternfilter verändert.

### Gelieferte Schapfl-Präfixstruktur

GS1-Präfixe, Feldlängen und Skalierung bleiben als technische Recherche in
der Spezifikation dokumentiert. Laut späterer Nutzerklärung akzeptiert
Schapfl nur fünfstellige Artikelnummern; für den aktiven Ablauf wird daher
die vorhandene Lieferantennummer unverändert als CODE128 ausgegeben. Echte
Scanannahme bleibt ein Betriebsgate.

### Lieferanten- und Kundenbarcodes (TC-BF-20..22)

Schapfl akzeptiert laut Nutzer nur fünfstellige Artikelnummern; die
Lieferantennummer kann jedoch als Barcode ausgegeben werden. Deshalb wird im
Packdetail und Beleg die vorhandene Lieferantennummer aus `artikelnummer`
unverändert lokal als CODE128 gerendert. Es gibt keine GS1-Mengen-Kodierung,
keine Kürzung und kein Auffüllen. Die gepackte Menge bleibt separat sichtbar.
Die GS1-Standardrecherche bleibt dokumentarisch erhalten, ist aber nicht das
aktive Scanformat.

Der gemeinsame Beipackzettel in `shop-admin.html` verwendet aktuelle
markierte Packmengen beziehungsweise ausdrücklich gespeicherte Packdaten.
Er rendert Barcodes mit der bereits lokal vorhandenen JsBarcode-Bibliothek.
Pro Position sind fehlende Lieferantennummern-/Mengenfehler sichtbar; bei
fehlenden erforderlichen Daten ist Drucken gesperrt. Die Kundenkarte wird
oben im Detail und auf dem Beleg als CODE128 mit führenden Nullen gezeigt.
Ein Hinweis kennzeichnet die ausstehende Schapfl-Scanabnahme.
Keine Änderungen an Status-/Pack-/Outbox-Speicherwegen oder Backendfeldern.
Vier-Ansichten-Drucktests decken den freigegebenen Umfang ab.

### Eingebettete Schichtansicht: verfügbare Arbeitsfläche (TC-BF-25)

Der gemeinsame Renderer füllt das Kiosk-Panel ohne doppelten Außenabstand;
seine eigenen Innenabstände bleiben maßgeblich. Auf 640–900 px wird das
Raster an die tatsächlich schmalere Kiosk-Arbeitsfläche angepasst, damit
zwei Artikelkarten ohne horizontales Scrollen Platz finden. Die
Mobilansicht behält alle Touch-Ziele und Filter, reduziert aber unnötige
vertikale Abstände. Die bestehende Mindesthöhe der sichtbaren Bestellliste
von 50 % bleibt bestehen.

> **Status:** Historie, bestätigte Wiederbestellung, gemeinsame interne
> Komponente und persistente Versandnachverfolgung sind lokal implementiert.
> Die SEPA-Konto-/Wiederanlauf-/Kopieversandintegration ist ebenfalls lokal
> implementiert und bleibt ohne die erforderlichen Betriebsfreigaben gesperrt.
> aktive Waagenkonfiguration, echte Testscans und Betriebs-/Rechtsfreigaben
> fehlen weiterhin. Der TEST-Rollout ist ausdrücklich freigegeben.
> Outboxschema und Prozessfeldkapazität sind inzwischen eingerichtet,
> gezielt veröffentlicht und lesend geprüft. Keine Produktionsbereitstellung.

### Historischer TEST-Teilstand vor gemeinsamer Komponente und Outbox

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

Die Zustands-/API-Verträge und der Barcodevertrag sind Grundlage der Umsetzung.
Die Lieferantennummer wird unverändert lokal als CODE128 ausgegeben; die
gepackte Menge bleibt separat. Es wird keine Nummer gekürzt oder aufgefüllt.
Die offene Schapfl-Scanabnahme wird separat geführt.

## Entscheidungen

| Thema | Ansatz |
|---|---|
| Bestandsschutz | Vorhandene Shop-, CMS-, Kiosk-, Kunden- und Abholfunktionen anhand des Mappings erhalten. Keine Umstellung unabhängiger Bestellarten. |
| Wiederbestellung | Verfügbarkeit des gewählten Abholtages vor Übernahme prüfen, Ergebnis zeigen und kundenseitige Bestätigung verlangen; Checkout validiert erneut serverseitig. |
| Fehlmengen | Beim Packen nicht verfügbare Menge automatisch abziehen, Auftragssumme aktualisieren und Kunden informieren. Keine automatische Ersatzware. |
| Interne Arbeitsfläche | `shop-admin` bleibt die gemeinsame Quelle; CMS/Kiosk erhalten kontextgerechte Einbettungen statt eigener Kopien des Bestellablaufs. Separate CMS-Aktionen werden ersetzt/angebunden, nicht als Parallelpfad belassen. Standalone-Einstieg bleibt verfügbar. |
| Schapfl-Status | Alte numerische Statuswerte bleiben unverändert. „Fakturiert“ erhält einen eigenen Wert und eine explizite Statusreihenfolge; keine impliziten numerischen Statusvergleiche. Personal bestätigt die externe Lieferscheinbuchung. |
| Status-API | `shop-order` und `shop-admin` müssen dieselben serverseitigen Übergangsregeln erzwingen; der Scan darf „Abgeholt“ nur aus „Abholbereit“ setzen. |
| Schapfl-Erfassungsnachweis | Die gemeinsame Bestellkomponente sendet erst nach dem vorhandenen Bestätigungsdialog ausdrücklich `schapfl_erfasst_bestaetigt: true`. Beide APIs prüfen denselben Vertrag im gemeinsamen Workflow und speichern Bestätigung/UTC-Zeitpunkt in `dl_pack_json` atomar mit der Fakturierung. Keine Schemaerweiterung; bestehende fakturierte Altaufträge werden nicht nachträglich gesperrt. |
| Storno nach Fakturierung | Storno nach „Fakturiert“ erfordert Personalbestätigung, dass der Lieferschein in Schapfl storniert/korrigiert wurde; Bestätigung, Zeitpunkt und Grund werden mit dem Statuswechsel gespeichert. |
| Artikel-/Kundenbarcodes | Lieferantennummer unverändert lokal als CODE128, Packmenge separat; Kundenbarcode lokal als Code128 mit unveränderter Schapfl-Nummer/führenden Nullen. Keine externe Bild-API oder still versteckten Bildfehler. Echte Schapfl-Scanabnahme bleibt separat. |
| SEPA | Append-only, zugriffsbeschränkter Mandatsnachweis; Mandatskopie; exakter Rechnungsbetrag und Fälligkeit. Der gewünschte Ein-Tages-Vorlauf bleibt bis Rechts-/Geschäftsfreigabe gesperrt. Kein Einzugsautomatismus. |
| Rollout | TEST-Deployment und nötige Schemaänderungen sind ausdrücklich freigegeben. Nur Outboxschema und Prozessfeldkapazität wurden geändert und gezielt veröffentlicht; keine Geschäftsdatensätze geschrieben. Keine Produktionsbereitstellung, WORM-/Rechtsfreigabe oder echten Testnachrichten daraus ableiten. |

## Architektur und Änderungen

### Fertigstellung des abgestimmten Restumfangs

- Die Historie zeigt zunächst kompakte, geschlossene Zusammenfassungen.
  Status, Betrag und Abholung bleiben direkt sichtbar; Details, Nachrichten
  und Aktionen bleiben durch Aufklappen erreichbar.
- Die Wiederbestellbestätigung verwendet ausschließlich die kanonischen
  Preise und Einheiten der Servervorschau. Abbrechen, Prüffehler und ein
  zwischenzeitlich geänderter Abholtermin verändern den Warenkorb nicht.
  Verfügbarkeit bezeichnet ausschließlich die Freischaltung am Abholtag;
  Bestände oder verfügbare Mengen werden weder geprüft noch als fehlend gemeldet.
- Der gemeinsame Bestellbereich wird als gleichursprüngliche
  `shop-admin.html`-Einbettung eingebunden. Kontextfilter, vorhandene
  Sammeldruckfunktionen und Kiosk-Merker bleiben beim jeweiligen Einstieg;
  Einzelbearbeitung, Packen und Statusaktionen laufen im gemeinsamen Bereich.
  Kommunikation prüft Ursprung und sendendes Fenster. Zugangsdaten werden
  nicht in URLs oder Nachrichten übertragen.
- Neue Persistenz für Versand sowie geschützte Mandatsnachweise wird nur
  vorbereitet und offline geprüft. Fehlende Tabellen, unveränderliche
  Speicherpolicies, Aufbewahrungs-/Datenschutzfreigaben, echte Testscans und
  Rechtsfreigaben werden nicht durch angenommene Standardwerte ersetzt.

### Persistente Versandnachverfolgung

`api/shared/shop_outbox.py` verwendet die neue Tabelle `dl_shopoutboxes`.
Das idempotente Shop-Setup hat Tabelle und optimistische Nebenläufigkeit
nach ausdrücklicher Freigabe eingerichtet und gezielt veröffentlicht.
Ein echter lesender Zugriff wurde geprüft. Eine bedingte Erstellung verhindert
doppelte Erstvorgänge; ETag-Claims und zeitlich begrenzte Sperren schützen die
Versuche. Pro Kanal bleiben Zustand und Versuchshistorie gespeichert.
Eine Provider-Annahme ist ausdrücklich kein Zustellnachweis.

Checkout und beide Personal-Status-APIs rufen den internen Versanddienst erst
nach bestätigter Auftragsspeicherung auf. Fehlende Outbox oder Versandfehler
machen die gespeicherte Bestellung nicht rückgängig; die Antwort enthält
einen getrennten, bereinigten Benachrichtigungsstatus. Die gemeinsame UI
benötigt beim neuen API-Vertrag keinen zweiten Versandaufruf. Der bisherige
Browserpfad bleibt für Antworten älterer API-Versionen kompatibel.

Auftrag und erforderliche Outbox werden im selben Dataverse-Changeset
geschrieben. Checkout ergaenzt die bestehende Konto-/Auftragstransaktion;
beide Status-APIs verwenden denselben bedingten Transaktionshelfer.
Der Snapshot entsteht aus serverseitig gelesenen Daten und dem validierten
Patch. Identitaet und Anfangszustand verwenden denselben Builder wie der
spaetere Versand. Multipart-Antworten muessen jede Operation bestaetigen.
Provideraufrufe bleiben nach dem Commit. TC-BF-17 prueft auch Rollback,
ETag-Konflikte und Antwortverlust ohne automatischen Retry.
Personal kann einen fehlenden, zum gespeicherten Status passenden Vorgang
nach ausdrücklichem Doppelversandhinweis prüfen/anlegen. Bereits gespeicherte
fehlgeschlagene Kanäle werden nur bewusst mit aktueller Outbox-Version erneut
versucht. Bei unklarem Provider-Ausgang ist eine zusätzliche Bestätigung
erforderlich; erfolgreiche Kanäle werden nicht wiederholt.

### Geschützte SEPA-Nachweise und wiederaufnehmbare Kontoanbindung

`shop_mandate_evidence.py` erstellt den vollständigen Nachweissnapshot und die
passende UTF-8-Mandatskopie, ohne Daten zu speichern oder zuzustellen.
`shop_mandate_blob.py` bietet eine tatsächlich ausführbare Create-only-Ablage
beider Dokumente in einem einzelnen Blob. Vor jedem PII-Schreibversuch werden
über Managed Identity der genaue ARM-Container, privater Zugriff, eine
gesperrte containerbezogene Immutability-Policy und die freigegebenen
Aufbewahrungsgrenzen geprüft. Bedingtes Erstellen und bytegenauer
Wiederholungsabgleich erlauben kein Überschreiben. SDK-/HTTP-Inhaltslogging
und automatische Schreibwiederholungen sind abgeschaltet.

Die Kontoanbindung reserviert zuerst mit dem vorhandenen Konto-ETag
eine serverseitige Vorgangs-ID und einen vollständig verschlüsselten,
eingefrorenen Dokument-Snapshot im bestehenden Kontoprozess. Dafür wird der
bestehende Fernet-Kontoschlüssel verwendet; Klartext-IBAN und IP gelangen
nicht in Prozessmetadaten oder normale Antworten. Erst eine bestätigte,
erneut gelesene Reservierung darf den WORM-Schreibversuch auslösen.
Wiederaufnahme verwendet dieselbe Vorgangs-ID, Textversion, Quell-IP und
Erteilungszeit. Ein anderer Antrag darf den reservierten Snapshot nicht
überschreiben. Der Kontocommit erfolgt erst nach bestätigtem Blobnachweis.

Nach bestätigtem Kontocommit wird die vollständige UTF-8-Kopie an die
eingefrorene, weiterhin verifizierte Kontoadresse versendet. Dafür sind eine
eigene Freigabe des Mailkanals und ein vor Provideraufruf persistierter
ETag-Claim erforderlich. Providerannahme wird nicht als Zustellung bezeichnet.
Ein unklarer Versuch wird nicht automatisch wiederholt; bewusste Wiederholung
nutzt den vorhandenen Personal-Mailablauf. Sensitiver Versand protokolliert
weder Empfänger noch Provider-Antwortinhalt. Vor Einkaufsfreigabe wird der
bestehende unveränderte Blob ohne erneuten Upload überprüft. Bei bestätigter
Kontolöschung wird der verschlüsselte Arbeitssnapshot entfernt, nicht der
aufbewahrungspflichtige WORM-Nachweis.

Der Betrieb benötigt einen ausdrücklich freigegebenen Ingressvertrag für
einen von der Plattform überschriebenen Einzel-IP-Header. Ein syntaktisch
gültiger oder vom Browser gelieferter Header ist kein Herkunftsnachweis.
Fehlende Ingress-, Datenschutz-, Zugriffs-, Retention-, Referenzbildungs- oder
Kopiemailfreigaben sperren neue Erteilungen/Aktivierungen weiterhin mit
`mandate_evidence_blocked`. Diese Konfiguration wird nicht durch Tests
freigegeben; Profilpflege und berechtigte Bestandskonten bleiben erhalten.

Für die Wiederaufnahme nach einem Browser-Neuladen liefert ausschließlich
der authentifizierte Kundenabruf den bestehenden opaken Wiederholungsschlüssel.
Der Client behält ihn auch bei der erneuten Bankdateneingabe; er speichert
dafür weder IBAN noch Dokumente im Browser. Abgeschlossene/widerrufene
Vorgänge können mit ihrem alten Schlüssel nicht erneut erteilt werden.
Fehlender oder unklarer Kopieversand bleibt sofort und nach Neuladen sichtbar.

#### SEPA-Betriebskonfiguration (nicht eingerichtet)

Alle folgenden Einstellungen sind Pflichtangaben verantwortlicher Betreiber,
keine durch die Anwendung erfundenen Standardfreigaben:

| App-Einstellung | Inhalt |
|---|---|
| `SHOP_SEPA_EVIDENCE_CONFIG` | JSON-Argumente von `BlobEvidenceConfig`: `container_resource_id`, `retention_days`, `approved_max_retention_days`, `privacy_approval`, `access_approval`, `retention_approval`, `trusted_ip_approval`; optional `managed_identity_client_id` |
| `SHOP_SEPA_REFERENCE_PREFIX` / `SHOP_SEPA_REFERENCE_APPROVAL` | Freigegebenes Präfix mit 1–3 Großbuchstaben/Ziffern und Freigabe der serverseitigen Referenzbildung |
| `SHOP_SEPA_COPY_MAIL_APPROVAL` / `SHOP_SEPA_COPY_MAIL_CONFIGURATION` | Freigegebener Mailkanal einschließlich vollständigem UTF-8-Anhang, Empfängerprüfung und Mailbox-Aufbewahrung |
| `SHOP_SEPA_TRUSTED_IP_HEADER` / `SHOP_SEPA_INGRESS_APPROVAL` | Tatsächlich von der vertrauenswürdigen Plattform überschriebener Einzel-IP-Header sowie geprüfte Originisolation |
| `SHOP_SEPA_APPROVED_TEXT_VERSION` / `SHOP_SEPA_APPROVED_CREDITOR_ID` | Exakte freigegebene Textversion und Gläubiger-ID; Änderungen verlangen erneute Freigabe |
| `IBAN_ENCRYPTION_KEY` | Bestehender Kontoschlüssel für Bankverbindung und verschlüsselten Arbeitssnapshot |

Aktualisierung (TC-SEPA-07/08): Die acht `SHOP_SEPA_*`-Einstellungen sind
optional. Ohne sie gelten Gläubiger-ID und Textversion der im Personalbereich
gespeicherten Konfiguration als freigegeben, das Präfix ist `DL`, und die
Quelladresse kommt aus `X-Forwarded-For`. `load_mandate_runtime_config`
erhält dafür die gespeicherte Konfiguration; gesetzte Einstellungen gewinnen.

Änderungsplan TC-SEPA-09: Nach der bestätigten Rechts-/Geschäftsfreigabe den
gespeicherten SEPA-Text lesend abrufen, ausschließlich die Vorabankündigung von
„mindestens 5 Tage“ auf „mindestens 1 Tag“ ändern und über die bestehende
Personalaktion `save_sepa_config` speichern. Gläubigerdaten und übrigen Text
erhalten. Die Aktion versieht die neue Fassung mit einer neuen Textversion;
Mandatsnachweise bereits erteilter Anträge werden nicht verändert. AGB §8
bleibt gemäß Nutzerentscheidung unverändert und nennt weiterhin mindestens
fünf Tage. Danach öffentliche Konfiguration und Verfügbarkeit erneut lesend
prüfen.

Die bestehende Gläubiger-/Mandatstextkonfiguration sowie Managed-Identity/RBAC,
private Locked-WORM-Policy und freigegebene Aufbewahrungsgrenzen bleiben
zusätzliche Voraussetzungen. Gesetzliche oder vertragliche Freigaben werden
nicht durch gesetzte App-Einstellungen bewiesen.

Das vorbereitete Schema legt `dl_shopkonto_prozess_json` mit 200000 Zeichen
an, damit verschlüsselter vollständiger Snapshot und Prozessverlauf zusammen
passen. Die bisherige 10000-Zeichen-Spalte reicht dafür nicht zuverlässig.
Bestehende Spalten werden nicht blind vergrößert: Das Setup meldet
`capacity_upgrade_required`, bis die freigegebene Anpassung erfolgt ist.
Nach ausdrücklicher Nutzerfreigabe wurde die bestehende Prozessspalte von
10000 auf 200000 Zeichen vergrößert. Die Outbox einschließlich
`dl_shopoutboxes`, erforderlichen Attributen und optimistischer Nebenläufigkeit
ist eingerichtet. Nur die beiden betroffenen Tabellen wurden veröffentlicht;
Kapazität, Metadaten und lesender Zugriff über `DataverseOutbox` sind gegen
Dataverse bestätigt. Es wurden keine Kunden-, Bestell- oder Versanddatensätze
geschrieben. Die Konto-Nebenläufigkeit und der vorhandene eindeutige
Kundennummernindex sind ebenfalls als aktiv gelesen.
Outbox-Metadatenänderungen verwenden gemäß
[Dataverse-Dokumentation](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/create-update-column-definitions-using-web-api#update-a-column)
`PUT` mit erhaltener vollständiger Definition statt eines unzulässigen
Metadaten-`PATCH`. Veröffentlichungs-/Betriebsprüfung bleibt ein eigener
Schritt vor Aktivierung.

`shop_sepa_invoice.py` bereitet centgenaue Endbeträge und explizite
Rechnungs-/Fälligkeitsdaten unter getrennten Freigaben vor. Es stellt keine
Rechnung aus, verschickt keine Vorabinformation und autorisiert keinen
Einzug. Die Ein-Tages-Regel bleibt bis zur Rechts-/AGB-Freigabe inaktiv.
Der Beipackzettel zeigt weiterhin Packbetrag, vorhandene maskierte
Bankverbindung und Kontoinhaber sowie den bestehenden monatlichen
Abrechnungshinweis. Aus einem Packentwurf wird aber kein konkreter Einzug
angekündigt; Rechnung und Vorabinformation sind ausdrücklich getrennt.
Für die noch fehlende Ausstellung/Zustellung muss geklärt sein, ob Schapfl
das Rechnungsoriginal erzeugt und/oder selbst versendet oder die Webanwendung
Rechnungsaussteller werden soll. Ein eigener Rechnungsprozess wird nicht
stillschweigend anstelle einer Übernahme des Originals eingeführt.

### B020: Wiederbestellvorschau

`POST /api/shop-order?action=reorder-preview` prüft die angefragten
Artikelcodes, den Katalog und den gewählten Abholslot und liefert die
kanonischen Preise sowie katalog-/datumsbedingte Ausschlüsse zurück. Das
aktuelle Datenmodell verwendet dafür die bestehende Shopfreigabe einschließlich
Gültigkeit und Wochentagen. Laut ausdrücklicher Nutzerklärung ist keine
Bestands- oder Mengenprüfung gefordert. Die Vorschau erzeugt weder Bestellung
noch Benachrichtigung. Die Kundenbestätigung ist angebunden; eine zusätzliche
Mengenquelle oder Schemaspalte ist nicht erforderlich.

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
| `api/shop-setup/__init__.py` und Dataverse-Plan | Nötige Attribute versioniert/idempotent vorbereiten; gesondert freigegebene Outbox-/Kapazitätsänderungen eingerichtet und geprüft. Kein pauschales Gesamtschema-Setup oder Schreibzugriff auf Geschäftsdaten. |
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
