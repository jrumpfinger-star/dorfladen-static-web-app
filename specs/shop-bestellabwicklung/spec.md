# Shop und Bestellabwicklung — Spezifikation

> **Feature-ID:** SHOP-BESTELLABWICKLUNG
> **Status:** Anforderungen abgestimmt; der Ist-Abgleich hat zusätzliche
> Prozesslücken dokumentiert. Die technische Verifikation der
> Fleischwaagen-Barcodeeinstellung und Betriebs-/Rechts-Gates bleiben
> zusätzliche Implementierungs- und Rollout-Voraussetzungen.
> **Freigaben:** Mockup-Layout freigegeben; Fehlmengen automatisch aus der
> Bestellung streichen und den Kunden informieren; eine gemeinsame interne
> Bestellansicht für CMS und Kiosk.

## Freigegebene Liefergründe und Kundeninformationen (TC-BF-36..40)

Die folgenden Ergänzungen sind ausdrücklich freigegeben. Sie ersetzen die
bisherige getrennte Personal-Aktion für Fakturierung und Abholbereitschaft
im gemeinsamen Shop-Dialog, nicht die Dokumentation der Fakturierung.
Der kompakte Nachrichtenentwurf ist freigegeben. Ein größerer Umbau der
Packlisten-Anordnung ist nicht Teil dieser Ergänzung.

- **TC-BF-36 — Liefergrund je Position:** Beim Paketieren ist ein
  begründender Text Pflicht, wenn eine Position nicht geliefert wird oder
  die gelieferte Stückzahl geringer als bestellt ist. Bei Gewichtsware gilt
  dies ab einschließlich 10 Prozent Abweichung in beide Richtungen,
  bezogen auf die ursprüngliche Bestellmenge. Bei 500 g sind 450 g und
  550 g begründungspflichtig, 451 g und 549 g nicht. Mehrgewicht ist
  ausdrücklich zugelassen und wird zum gespeicherten Artikelpreis
  berechnet; zusätzliche Stückzahlen bleiben unzulässig. Nichtlieferung
  braucht immer einen Grund. Das positionsbezogene Feld erscheint bei
  Bedarf, behält seine Eingabe bei Mengenänderungen und wird im
  vorhandenen Pack-JSON gespeichert. Unvollständige Entwürfe dürfen
  automatisch gespeichert werden; erst der Packabschluss verlangt
  vollständige Gründe. Beide APIs validieren serverseitig denselben
  Vertrag. Bereits paketierte Altaufträge werden nicht nachträglich
  wegen fehlender Gründe gesperrt.
  Die Grenze gilt ebenso für Dezimalmengen ohne Rundung der Bestellung:
  1,001 kg → 900,9 g / 1101,1 g und 0,4999 kg → 449,91 g / 549,89 g
  verlangen jeweils einen Grund.
- **TC-BF-37 — Geänderte Lieferung:** Jede tatsächliche Mengenabweichung
  beim erfolgreich gespeicherten Packabschluss erzeugt genau einen
  dauerhaften Versandvorgang auf den gewählten E-Mail-/Push-Kanälen.
  Dies gilt auch für Gewichtsabweichungen unter 10 Prozent. Die Grenze
  betrifft nur die Begründung. Die Nachricht nennt betroffene Artikel,
  bestellte und gelieferte Mengen mit Einheit sowie vorhandene Gründe.
  E-Mail enthält die aktualisierte Artikelübersicht und Gesamtsumme.
  Push bleibt kurz und öffnet die eigenen Bestellungen im Kundenkonto,
  wo vollständige Lieferabweichungen und Stornogründe lesbar sind. Dafür
  werden keine internen Pack-/Personalmetadaten an den Kunden ausgegeben.
  Unveränderte Aufträge und Entwurfsspeicherung lösen keine solche
  Nachricht aus. Fehlgeschlagene Speicherung löst keinen Versand aus.
- **TC-BF-38 — Fakturiert und abholbereit:** Die bestätigte Fakturierung
  des paketierten Auftrags setzt im gemeinsamen Dialog zugleich
  Abholbereit=2 und erzeugt atomar die Abholnachricht auf den gewählten
  Kanälen. Der Aufruf bestätigt ausdrücklich die Schapfl-Erfassung und
  die kombinierte Aktion. Finale Positionen, Summe, Fakturierungszeit
  und Schapfl-Nachweis bleiben erhalten. Alte Fakturiert=5-Aufträge
  behalten den vorhandenen Weg nach Abholbereit. Kein übersprungener
  Packabschluss, keine implizite Schapfl-Buchung und keine Nachricht
  vor bestätigter Speicherung oder bei bloßem Öffnen/Abbrechen.
- **TC-BF-39 — Stornierung:** Jede erfolgreich gespeicherte Stornierung,
  einschließlich vollständig nicht lieferbarer Bestellungen, erzeugt
  die bestehende dauerhafte Stornierungsnachricht auf den gewählten
  Kanälen. Der Grund wird in E-Mail und Push genannt. Speicherung und
  Versandvorgang bleiben atomar, Wiederholungen versenden nicht erneut.
  Eine bereits fakturierte Bestellung verlangt weiterhin die bestätigte
  Schapfl-Korrektur. Die Nachricht behauptet keine ungeprüfte Rückzahlung.
- **TC-BF-40 — Kompakte Shop-Nachrichten:** Eingang, Annahme, geänderte
  Lieferung, Abholbereitschaft und Stornierung folgen dem freigegebenen
  gemeinsamen Entwurf: klare Überschrift, kompakte beschriftete Datenzeilen,
  deutlich sichtbare Änderungen/Gründe, lesbare Artikelübersicht und
  Summe sowie kurze passende Pushtexte. Kein Layout mit leeren
  SVG-Icon-Kacheln. Logo/Branding, Shoplink, Kontaktlinks, Abholtermin,
  Zahlungsart/maskierte IBAN, Anmerkungen und der bestehende Hinweis zu
  nicht abgeholter verderblicher Ware bleiben erhalten. Nur diese fünf
  Shop-Nachrichten werden überarbeitet; sonstige Konto-, Mandats- und
  Lieferantennachrichten bleiben unverändert. Darstellung auf vier
  Zielansichten wird mit lokalen Beispielen geprüft, nicht mit echtem Versand.

## Freigegebene Listenaktionen (TC-BF-41..44)

Direkte Nutzerwünsche zur Schnellbedienung im gemeinsamen Personalbereich.
Es entstehen keine neuen Statuswerte, Berechtigungen oder Nachrichten;
vorhandene API, Statusübergänge und Prüfungen werden wiederverwendet.

- **TC-BF-41 — Dialog schließt nach Statusaktion:** Nach erfolgreich
  gespeicherter Statusaktion (Bestellung annehmen, Packen abschließen,
  Fakturierung bestätigen/Abholbereit, Abgeholt, Stornieren, Status
  zurücksetzen) schließt sich die Bestellansicht automatisch. Ein erfolgreich
  geöffneter Beipackzettel schließt sie ebenfalls; bei blockiertem Popup oder
  nicht druckfertigem Beleg bleibt sie offen und zeigt die bestehende Meldung.
  Die Liste zeigt nach einer Statusaktion den neuen Status. Bei Speicherfehlern
  bleibt die Ansicht offen und zeigt die bestehende Fehlermeldung.
  Entwurfsautosave, Barcode vergrößern, Rückfragen abbrechen und
  Versand-Wiederholung schließen die Ansicht nicht. Gilt eingebettet und auf
  der Einzelseite sowohl für die Dialog- als auch die Zweispaltenansicht.
- **TC-BF-42 — „Abgeholt“ direkt auf der Karte:** Die Kartenaktion einer
  Bestellung im Status Abholbereit heißt „Abgeholt“ (zugänglicher Name
  „Abgeholt – Kunde“) und setzt den Status 3 sofort über dieselbe
  Speicherung, ohne den Dialog zu öffnen. Voraussetzung ist, dass alle
  Positionen als gepackt gespeichert sind (dieselbe Prüfung wie die
  Rückfrage im Dialog). Unvollständige Packdaten öffnen weiterhin den Dialog
  mit der Rückfrage „Noch nicht alles gepackt“. Während des Speicherns ist
  die Aktion
  gesperrt (kein Doppelaufruf); Erfolg zeigt „Gespeichert“, Fehler eine
  Meldung ohne Statusänderung und mit wieder bedienbarer Aktion. Alle
  anderen Kartenaktionen und der Klick auf die übrige Karte öffnen den
  Dialog wie bisher. Bedienfläche mindestens 44 px.
- **TC-BF-43 — Abgeholte Bestellungen eines Tages:** Das Statusband
  erhält „Abgeholt“ mit Zähler. Zusammen mit Abholtag (Heute, Morgen, Alle
  Tage), Zeitfenster und Suche zeigt es die abgeholten Bestellungen dieser
  Auswahl; bei „Überfällig“ bleibt es leer. „Alle offenen“, die Zähler der
  offenen Status, Schicht-Badges und Packbadge zählen weiterhin nur offene
  Bestellungen. Historie mit 7/30 Tagen, Abgeholt und Storniert bleibt
  unverändert erhalten. Die Kartenaktion für Abgeholte ist „Ansehen“.
- **TC-BF-44 — Bestellte Artikel bei Stornierung:** Der Bestätigungsdialog
  zum Stornieren zeigt vor der Grundauswahl alle ursprünglich bestellten
  Artikel mit bestellter Menge und Einheit. Die Liste stammt aus den geladenen
  Bestellpositionen, wird als Text sicher dargestellt und verändert weder
  Bestellung noch Grund-/Bestätigungsablauf.

## Freigegebene Schichtauswahl (TC-BF-23..26)

Der Nutzer hat das bedienbare Schicht-Mockup mit „implementiere es und
deploy auf dev“ und „1:1“ zur Umsetzung und TEST-Bereitstellung freigegeben.
Produktion und echte Bestell-/Versand-/Hardwareaktionen sind nicht umfasst.

- **TC-BF-23:** CMS und Kiosk zeigen dieselbe kompakte Kopfzone, Abholtag-
  und Zeitfenster-Schnellfilter, Statusband, Suche und Historie. Vorgabe:
  Heute / Alle Zeiten / Alle offenen. Offen umfasst 0,1,6,5,2; Historie nur
  3,4. Heute, Morgen, Alle Tage und Überfällig sind kombinierbar mit
  Vormittag/Nachmittag/Ohne Abholfenster, Status und Suche (Name, Nummer,
  bestehende E-Mail-Suche erhalten). Statuszahlen ignorieren nur den
  Statusfilter; Tages- und Menüzaehler ignorieren Suche und Listenstatus.
  Vergangene unerledigte Aufträge bleiben unter Alle Tage/Überfällig.
  Fehlendes Zeitfenster wird niemals still als Vormittag einsortiert.
  Historie behält 7/30/Alle sowie Abgeholt/Storniert und merkt getrennte
  offene/abgeschlossene Auswahlen. Leere Auswahl bleibt bestehen.
- **TC-BF-24:** Online-Shop-/Bestellmenü zeigt grün offene Aufträge des
  aktuellen heutigen Abholfensters und orange heutige Aufträge in 0/1.
  Schichtnavigation zeigt je Abholdatum und Abholfenster Offen/Zu packen;
  Null-Badges verschwinden. Aktuell wird aus tatsächlichem `von`/`bis` und
  lokaler Uhr bestimmt, nicht aus einem erfundenen Personaleinsatzplan.
  Ohne passendes heutiges Zeitfenster wird keine aktuelle Schicht behauptet.
  Schicht-Tap setzt Tag/Fenster/Alle offenen und leert die Suche.
  Bestehende Überfällig-/Nachrichtenhinweise bleiben zusätzlich erreichbar.
  Aktualisierung und Tages-/Fensterwechsel ziehen die Zähler nach.
- **TC-BF-25:** Bestellkarten übernehmen das Mockup-Raster (310 px
  Mindestbreite, danach volle Breite), Abholzeit/Kunde/Nummer/Positionszahl/
  Betrag/Hinweis/Status/nächste Aktion und filigrane gemeinsame Tokens.
  Darstellung folgt tatsächlicher Containerbreite, ohne horizontales
  Seitenrollen; mindestens 44 px hohe Aktionen. Vier Zielansichten,
  Hell/Dunkel und echte sichtbare Listenhöhe werden geprüft.
  Der Theme-Schalter des Offline-Prototyps dient nur seiner Vorschau:
  die Anwendung behält die gemeinsame CMS-Freigabe/Systemdarstellung.
  Der Menüpunkt erläutert diese Einstellung statt einen zweiten manuellen
  Seitenmodus einzuführen.
- **TC-BF-26:** Karte/nächste Aktion öffnet denselben bestehenden
  Bearbeitungsprozess, ohne automatischen Statuswechsel. Packentwurf,
  Fokus, Teilmengen, Statusfolge, Nachrichten und Beipackzettel bleiben
  erhalten. CSV und Kommissionierliste verwenden die aktuelle Auswahl.
  Sammel-Auf-/Zuklappen und optionale Tagesgruppen bleiben unter Weitere
  bedienbar; kein stiller Funktionsentfall. Filter/Export/Druck schreiben
  keine Auftragsdaten. Elternrahmen liefern ungefilterte Quelldaten, damit
  die gemeinsame Oberfläche auch andere Tage/Status anzeigen kann.

## Abgestimmte Nachbesserungen: Annahme, Kundenkonto und Aufbackliste

Die folgenden Anforderungen ergänzen den bestehenden Ablauf. Das Öffnen
eines Dialogs verändert weiterhin weder Bestellstatus noch Versand.
Bestehende Pack-, Fakturierungs-, Storno- und Druckfunktionen bleiben erhalten.

- **TC-BF-27 — Scanbare Darstellung:** Kundenbarcode im Auftragskopf und
  Positionsbarcodes werden nicht durch Icon-CSS verkleinert. Der
  Kundenbarcode erhält mindestens 64 CSS-px Balkenhöhe, eine schmalste
  Balkenbreite von mindestens 2 CSS-px und helle Ruhezonen von mindestens
  zehn schmalsten Balkenbreiten auf beiden Seiten. Nummern bleiben
  unverändert und lesbar. Lange Codes dürfen nicht zum Einpassen beliebig
  schrumpfen; eine vergrößerte Ansicht bleibt erreichbar. Alle vier
  Zielansichten prüfen tatsächliche Balkengeometrie, nicht nur SVG-Hüllmaße.
  Ein realer erfolgreicher Hardware-Scan bleibt eine separate Abnahme.
- **TC-BF-28 — Annahme:** Neu=0 erhält die ausdrückliche Aktion
  „Bestellung annehmen“. Erst diese wechselt atomar nach In Bearbeitung=1
  und legt eine zusätzliche Annahmenachricht an. Die automatische
  Eingangsbestätigung nach Checkout bleibt erhalten und wird sprachlich
  von der Personal-Annahme getrennt. Wiederholung, Konflikt und
  Speicherfehler erzeugen keine zusätzliche erfolgreiche Annahme oder
  doppelte Nachricht. Beide Status-APIs folgen demselben Vertrag.
- **TC-BF-29 — Heutiges Packbadge:** Das Hauptbadge „zu packen“ zählt
  ausschließlich Bestellungen in 0/1 mit heutigem lokalem Abholdatum.
  Zukünftige Bestellungen zählen dort nicht, bleiben aber in ihrer
  Schicht und unter Alle Tage sichtbar. Überfälligkeit und Nachrichten
  behalten ihre separaten Hinweise. Suche und Listenfilter verändern
  das Hauptbadge nicht; Tageswechsel aktualisiert es.
- **TC-BF-30 — Tatsächliche Schichten:** Navigation verwendet dieselben
  Öffnungszeiten und Feiertagsregeln wie die Abholauswahl. Geschlossene
  Tage oder nicht vorhandene Halbtagsschichten werden nicht als reguläre
  Schichten angezeigt. Bestehende Bestellungen an solchen Terminen bleiben
  als ausdrücklich gekennzeichnete Ausnahme auswählbar. Fehlende
  Kalenderdaten erzeugen einen sichtbaren Fehler, keinen erfundenen Plan.
- **TC-BF-31 — Eigene Bestellungen:** Der Bestellungen-Reiter in Mein Konto
  zeigt auch die eigenen Shopbestellungen, statt nur Mittagstischaufträge
  abzurufen. Bestehende Mittagstischfunktionen bleiben erhalten. Ein
  fehlgeschlagener oder teilweiser Abruf wird nicht als leere Liste
  ausgegeben. Shop und Konto verwenden denselben authentisierten
  Shop-Bestellvertrag. Der gemeldete Shop-Abruffehler wird an seiner
  nachgewiesenen Ursache behoben; keine fremden Kundendaten oder
  Authentisierungsumgehung. Erneut laden, offene/abgeschlossene Aufträge
  und bestehende Detail-/Nachrichtenwege bleiben erreichbar.
- **TC-BF-32 — Abholtag:** Karten, Detailkopf und Aufbackliste zeigen
  Wochentag und vollständiges Datum deutlich vor dem Zeitfenster.
  Heute/Morgen dürfen ergänzen, aber nicht das konkrete Datum ersetzen.
  Die Hervorhebung bleibt in Hell/Dunkel lesbar und erhält die nutzbare
  Packfläche sowie alle bisherigen Angaben.
- **TC-BF-33 — Kanalwahl:** Kunden wählen in Mein Konto für
  Shop-Bestellinformationen E-Mail, Push oder beides. Die Wahl wird
  authentisiert serverseitig gespeichert und nach Neuladen sowie auf
  einem anderen Gerät wieder gelesen. Bestehende Konten behalten ohne
  ausdrückliche Änderung das bisherige E-Mail-/Push-Verhalten.
  Pushfreigabe und Geräteabo sind davon getrennt: fehlende, verweigerte
  oder nicht unterstützte Browserfreigabe wird sichtbar erläutert;
  Aktivierung erfolgt nur durch bewusste Nutzeraktion. Nicht gewählte
  Kanäle werden nicht versendet. Es gibt keinen stillen E-Mail-Ersatz für
  Push-only. Kanalfehler bleiben in der Outbox sichtbar. Mandatskopien
  und andere verpflichtende Kontonachrichten sind nicht Teil dieser Wahl.
- **TC-BF-34 — Aufbackliste:** Im gemeinsamen Shop-Bestellbereich ist
  „Aufbackliste“ als dauerhaft sichtbarer, beschrifteter Button in der
  Kopfleiste erreichbar, ohne zuvor „Weitere“ öffnen zu müssen. Er öffnet
  das Popup mit auswählbarem Abholdatum und Zeitfenster. Sie zählt
  ausschließlich Positionen der Warengruppe
  Backwaren aus Bestellungen in Neu=0 oder In Bearbeitung=1 dieser
  Schicht; Paketiert/Fakturiert/Abholbereit/Abgeholt/Storniert zählen nicht.
  Gleiche Artikel werden nach stabiler Artikelkennung und Einheit
  zusammengefasst. Angezeigt werden Artikelnummer, Bezeichnung,
  Gesamtbestellmenge, Einheit und zugehörige Bestellnummern.
  Bereits paketierte Bestellungen werden nicht erneut eingerechnet.
  Warengruppe wird aus verlässlichen Katalog-/Positionsdaten bestimmt,
  niemals aus geratenen Artikelbezeichnungen. Nicht klassifizierbare
  Positionen werden sichtbar als unklar ausgewiesen. Liste und Ausdruck
  enthalten dieselbe gewählte Schicht und Summen. Drucken, Auswahl und
  Schließen verändern keine Bestellung und verschicken keine Nachricht.
  Leere Schicht, Kalender-/Katalogfehler, gemischte Einheiten und mehrere
  Bestellungen werden gezielt getestet. Popup bleibt per Tastatur/Touch
  auf allen vier Zielansichten bedienbar.
  Abholscan und Aktualisieren bleiben direkte Buttons. Bei schmaler
  Arbeitsbreite dürfen sie in die Suchzeile wechseln; keine Funktion
  wird entfernt oder im Menü versteckt. Die Listenfläche bleibt auch mit
  TEST-Banner mindestens 50 Prozent der Fensterhöhe. Resize erhält
  Suchwert, Auswahl und bestehende Aktionen.
- **TC-BF-35 — Artikelstrichcode in der Packliste:** Bei markierten
  gepackten Positionen zeigt die Packliste den hinterlegten `strichcode`
  unverändert in scanbarer Größe. Nicht markierte Positionen zeigen keinen
  Barcode. Menge bleibt separat lesbar und wird manuell in Schapfl erfasst;
  keine Mengen-Codierung, Kürzung oder Auffüllung. Fehlender/ungültiger
  Artikelstrichcode erzeugt eine sichtbare Meldung; kein Ersatz durch
  Lieferantennummer oder Artikel-ID. Abhaken, Mengenänderung und Resize
  behalten den richtigen Code. Die bisherige Lieferantennummer auf dem
  Beipackzettel ist ein getrennter Vertrag und bleibt unverändert.
  Dieser neue Vertrag ersetzt die älteren Lieferantencode-Angaben für
  die Packliste in TC-BF-19..22, nicht deren Beipackzettel-Vertrag.
  Auf Ansichten ab 600 px steht der Barcode in derselben Zeile rechts
  neben dem Artikelnamen (Name bis höchstens 300 px, dann der Barcode),
  „Barcode vergrößern“ direkt unter dem Namen; keine eigene Barcode-Zeile.
  Höhe, Modulbreite und Ruhezonen bleiben unverändert. Bis 599 px bleibt die
  bisherige eigene Zeile, weil dort der Platz nicht reicht. Mengen, Preis,
  Liefergrund und alle Aktionen bleiben erhalten.

## Ziel

Die Shop-Bedienung für Warenkorb, Bestellhistorie und Wiederbestellung wird
übersichtlich und responsiv. Die interne Abwicklung erhält eine gemeinsame
Ansicht in CMS und Kiosk, damit Bestellungen über denselben Prozess bearbeitet
werden. Kundenkommunikation und SEPA-Nachweise müssen den tatsächlichen,
freigegebenen Bestell- und Zahlungsstand wiedergeben.

Die UI folgt verbindlich [`docs/ui-designstandard.md`](../../docs/ui-designstandard.md)
und nutzt die bestehenden Dorfladen-Komponenten und Tokens. Das freigegebene
Mockup ist ein Strukturvorschlag, keine Implementierungserlaubnis für
Funktionsentfernung. Das Vorher-/Nachher-Mapping in
[`function-map.md`](./function-map.md) bindet alle betroffenen Funktionen.

## Umfang

- Warenkorb im Shop als anpassbarer Split-Bereich auf breiten Ansichten und
  zusätzlich über eine Aktion als breiter Dialog; auf schmalen Ansichten über
  eine zugängliche Warenkorb-Aktion erreichbar.
- „Meine Bestellungen“ kompakt und responsiv gestalten. Bestehende Status-,
  Detail-, Nachrichten-, Storno- und Historienfunktionen bleiben erhalten.
- Wiederbestellung gegen den tatsächlichen Katalog und die Verfügbarkeit des
  neu ausgewählten Abholtags prüfen, bevor Mengen in den Warenkorb gelangen.
  Nicht freigeschaltete Artikel klar ausweisen; der Kunde bestätigt die angepasste
  Übernahme. Eine Wiederbestellung löst niemals automatisch einen Checkout aus.
- Interne Bestellbearbeitung in CMS und Kiosk auf eine gemeinsame Komponente
  und denselben Status-/Datenvertrag bringen. Der Kunden-Shop bleibt eine
  eigene, entsprechend der Berechtigung geschützte Oberfläche.
- Fehlmengen bei der internen Zusammenstellung automatisch aus den
  Bestellpositionen entfernen bzw. bei Teilverfügbarkeit die Menge reduzieren,
  Gesamtsumme neu berechnen und den Kunden über die Änderung informieren.
- Gepackte Positionen mit Schapfl-lesbaren Artikel-/Mengenbarcodes und die
  Schapfl-Kundennummer als Barcode auf dem Lieferschein/Beipackzettel drucken.
  Nach manueller Erfassung des Lieferscheins in Schapfl den Auftrag als
  „Fakturiert“ bestätigen; danach folgen „Abholbereit“ und „Abgeholt“.
- SEPA-Antragsnachweis, Mandatskopie und Vorabinformation über Betrag und
  Fälligkeit als eigene Anforderungen spezifizieren.

## Nicht-Ziele und Grenzen

- Keine automatische SEPA-Dateierstellung, Banküberweisung oder Abbuchung.
- Keine Behauptung rechtlicher Konformität und keine selbständige Änderung
  freigegebener Mandatstexte, AGB oder Datenschutztexte.
- Keine automatische Ersetzung eines nicht verfügbaren Artikels durch einen
  anderen Artikel.
- Keine Warenwirtschaft, Bestandsführung oder Prüfung verfügbarer Mengen.
  Für Wiederbestellungen zählt ausschließlich die Freischaltung am Abholtag.
- Keine Änderung von Mittagstisch-, Geräte- oder sonstigen unabhängigen
  Bestellabläufen.
- Keine Live-Dataverse-, Mail-, Push- oder Zahlungsaufrufe in Tests.
- Kein Push, Merge, Deployment, produktiver Rollout oder Dataverse-
  Schemamigration ohne eigene ausdrückliche Freigabe.

## Abgestimmte Regeln

1. **Funktionserhalt:** Jede bestehende Shop-, Warenkorb-, Bestell-, Pack-,
   Scan-, Status-, Nachrichten-, Storno-, Druck- und Historienfunktion erhält
   eine Zielstelle und Regression im Funktionsmapping. Nur explizit bestätigte
   Änderungen werden umgesetzt.
2. **Verfügbarkeit:** Für Wiederbestellung zählt der gewählte neue Abholtag.
   Die Prüfung erfolgt vor dem Einfügen und erneut serverseitig beim Checkout.
   Geprüft wird ausschließlich, ob der Artikel am gewählten Abholtag für
   den Shop freigeschaltet ist, nicht der Warenbestand. Freigeschaltete Artikel
   behalten die angeforderte Menge; ausgeschlossene Artikel und der geänderte
   Betrag werden angezeigt. Es wird nichts still übernommen.
3. **Fehlmengen beim Packen:** Nicht verfügbare Mengen werden automatisch
   gestrichen, keine Ersatzware wird ohne Zustimmung eingesetzt. Der
   gespeicherte Auftrag und die daraus berechnete Summe werden konsistent
   aktualisiert. Der Kunde erhält die neue Positionen-/Betragsübersicht und
   eine Nachricht über den Abzug. Fehler bei Speichern oder Zustellung bleiben
   für Personal sichtbar; kein Erfolgsschein und kein stiller Retry.
4. **Gemeinsame interne Arbeitsfläche:** CMS und Kiosk verwenden dieselbe
   Bestellkomponente, Statusbezeichnungen, Aktionen und Serverregeln. Bestehende
   Einstiegspunkte, Filter, Pack-/Scanwege, Historien und Berechtigungen bleiben
   erhalten. Shop-Bestellungen werden dadurch nicht mit Mittagstisch- oder
   sonstigen Aufträgen vermischt.
5. **Schapfl-Lieferschein:** Die vorhandene Lieferantennummer wird unverändert
   als CODE128 gedruckt; die gepackte Menge bleibt separat sichtbar. Es wird
   keine GS1-Menge codiert und keine Nummer gekürzt oder aufgefüllt. Die
   tatsächliche Scanannahme ist mit Schapfl separat zu verifizieren.
   Die Standardimplementierung ist unabhängig davon ausdrücklich freigegeben;
   offene Hardwareabnahme blockiert nicht länger die Berechnung.
   Keine Werte oder Payloads werden aus einem generischen EAN-/Code-128-
   Fallback abgeleitet. Die Artikelkennung darf nur aus einer vorhandenen,
   passenden Schapfl-Zuordnung stammen, nicht aus einer gekürzten
   Katalog-/EDEKA-Nummer. Die Kundennummer erscheint zusätzlich als Code 128
   mit unverändertem Wert einschließlich führender Nullen. Sie wird nur
   aufgedruckt, wenn die serverseitig zugeordnete Schapfl-Nummer vorhanden ist.
6. **Status:** Bestehende Zahlenwerte (Neu=0, In Bearbeitung=1,
   Abholbereit=2, Abgeholt=3, Storniert=4) werden nicht umnummeriert.
   Die Reihenfolge lautet Neu → In Bearbeitung → Paketiert → Fakturiert →
   Abholbereit → Abgeholt. „Paketiert“ erhält den neuen Wert 6;
   „Fakturiert“ behält Wert 5. Der Packabschluss speichert finale Mengen,
   Positionen, Summe und Paketierzeit ohne Schapfl-Bestätigung. Fakturierung
   ist eine eigene Personalaktion aus Paketiert und verändert diese Daten nicht.
   Beide Schritte verwenden eine explizite Statusreihenfolge statt numerischer
   Größenvergleiche. Er darf erst nach ausdrücklicher Personalbestätigung
   gesetzt werden, dass die tatsächlichen Positionen im Schapfl-Lieferschein
   erfasst sind. Beide Status-APIs verlangen dafür ausdrücklich
   `schapfl_erfasst_bestaetigt: true`; ein fehlender oder nur wahrheitsähnlicher
   Wert sowie eine Angabe allein in den Packdaten reichen nicht.
   Die Bestätigung und ihr serverseitiger UTC-Zeitpunkt werden zusammen mit
   Packdaten, finalen Positionen, Summe und Status gespeichert und in der
   Personalansicht sichtbar. Dies ist ein Personalnachweis, keine automatische
   Prüfung in Schapfl. Nach der Fakturierung dürfen auch beim Stornieren
   weder finale Packdaten noch der Erfassungsnachweis ersetzt werden.
   Anschließend wird „Abholbereit“ separat gesetzt und wie
   bisher kommuniziert; „Abgeholt“ folgt beim tatsächlichen Abholen/Scan.
7. **SEPA-Änderungen:** Vor der Fakturierung müssen die tatsächlich
   gepackten Positionen und der Endbetrag feststehen. Die Rechnung weist exakt
   den zu belastenden Betrag und das konkrete Fälligkeitsdatum aus und wird vor
   Einzug dauerhaft zugestellt. Fachliche Vorgabe des Nutzers: Vorlauf ein
   Tag; Aktivierung erst nach Rechts-/Geschäftsfreigabe und Anpassung der
   entgegenstehenden AGB-Angabe. Die Webanwendung erstellt keine Bankeinzüge
   und benötigt daher keinen eigenen Frist-Ausnahme-/Verschiebungsablauf.
   Die Packübersicht ersetzt weder Rechnung noch Vorabinformation und darf
   keinen konkreten Lastschrifteinzug aus einem Packentwurf ankündigen.
8. **Alle Positionen entfallen:** Wenn nach der automatischen
   Fehlmengenreduzierung keine Position übrig ist, wird die Bestellung
   automatisch storniert und der Kunde informiert. Es wird kein
   Schapfl-Lieferschein erzeugt; „Fakturiert“ und „Abholbereit“ sind gesperrt.
9. **Storno nach Fakturierung:** Nach dem Status „Fakturiert“ darf die App
   eine Stornierung nur setzen, wenn Personal bestätigt, dass der Lieferschein
   in Schapfl storniert oder korrigiert wurde. Bestätigung, Zeitpunkt und
   Stornogrund werden mit dem Statuswechsel gespeichert. Die App führt die
   Schapfl-Korrektur nicht selbst aus.

## Ist-Abgleich des bestehenden Ablaufs

Der Vergleich umfasst die Kunden-Wiederbestellung, Shop-Admin, CMS,
Kiosk, `api/shop-order`, `api/shop-admin` und die Shop-Benachrichtigungen.

| Prozessschritt | Vorhanden | Fehlend bzw. abweichend vom Ziel |
|---|---|---|
| Wiederbestellung | `reorderFromHistory` übernimmt frühere Mengen in den Warenkorb und überspringt Artikel, die nicht mehr im geladenen Katalog gefunden werden. Der Checkout validiert den aktuellen Katalog erneut. | Beim Übernehmen fehlt im Ausgangsstand die Freischaltungsprüfung für den neu gewählten Abholtag. Freischaltung und Kundenbestätigung müssen vor der Warenkorbänderung erfolgen; eine Mengenprüfung ist nicht gefordert. |
| Bestellung/Bestätigung | Bestellung und Ausgangssumme werden beim Checkout gespeichert; die Bestellbestätigung bezeichnet die Summe als ungefähr. | Die spätere tatsächlich gepackte Summe wird nicht als finale Auftragssumme gespeichert. |
| Packen/Gewichtsware | CMS/Kiosk und Shop-Admin speichern Packdaten in `pack_json`; Oberflächen können Packmengen und eine daraus berechnete Summe anzeigen bzw. drucken. | Die Packabschluss-PATCHes aktualisieren nicht nachweislich Bestellpositionen und `gesamtsumme` zusammen mit den Packdaten. Browserberechnung und persistierter Auftrag können deshalb auseinanderlaufen. |
| Fehlmengen/Nachricht | Es gibt eine Bestätigung „trotzdem Abholbereit“ und einen Benachrichtigungstyp für fehlende Artikelnamen. | Das ist nicht die abgestimmte automatische Streichung/Teilmengenreduzierung. Die Fehlmengenmail enthält keine verlässliche aktualisierte Positionen-/Betragsübersicht. CMS/Kiosk lösen die Nachricht nicht-blockierend vor dem Speichern aus; Ergebnisfehler werden in der Arbeitsoberfläche nicht ausgewertet. |
| Schapfl-Beleg | Der Beipackzettel zeigt Artikelcodes und berechnet eine Pack-Summe im Browser. Die Schapfl-Kundennummer wird an anderer Stelle als Kundenkartenbarcode verwendet. | Der Lieferschein enthält keinen belegten Schapfl-Kundenbarcode. Artikelcodes sind statisch; für Gewichtsware ist keine Fleischwaagen-Code-Struktur nachgewiesen. Das Kiosk-Packfenster lädt Barcodebilder von einem externen Dienst und blendet Ladefehler aus. Die aktuelle Waagen-/Schapfl-Konfiguration ist nicht verifiziert. |
| Fakturierung/Abholung | Vorhandene Stati sind Neu=0, In Bearbeitung=1, Abholbereit=2, Abgeholt=3, Storniert=4. Ein Scan-Endpunkt setzt Abgeholt; eine Fakturierung ist nicht abgebildet. | Der Status „Fakturiert“ fehlt. CMS kann aus In Bearbeitung direkt Abholbereit setzen; der Abholscan akzeptiert derzeit In Bearbeitung oder Abholbereit. Beide Status-PATCH-APIs prüfen keine vollständige erlaubte Übergangsfolge. Das Umgehen der Schapfl-Fakturierung ist daher nicht nur ein UI-Problem. |
| Arbeitsoberflächen | CMS, Kiosk und eigenständiges Shop-Admin enthalten jeweils Shop-Bestelllisten bzw. Aktionen. | Es bestehen getrennte Oberflächen und Statuspfade. Die neue gemeinsame Komponente muss auch die separaten CMS-Aktionen und beide Status-APIs erfassen; nur Shop-Admin einzubetten reicht nicht. |
| Tests | Es gibt Checkout-/Katalogtests und Oberflächen-Smoke-Tests. | Tests für finale Packmengen, Statusgates über alle APIs/Einstiege, Schapfl-Belegdaten und Benachrichtigungsreihenfolge fehlen. |
| SEPA-Rechnung/Frist | AGB §3(2) nennt den Bestellpreis eine Schätzung und den Endpreis bei Abholung; §8(2) nennt Einzug nach Abholung und mindestens fünf Tage Vorabinformation. | Ein exaktes Fälligkeitsdatum und eine Rechnung aus den final gepackten Positionen sind im Shopablauf nicht nachgewiesen. Die abgestimmte Ein-Tages-Vorgabe widerspricht der aktuellen Fünf-Tages-Angabe und darf erst nach fachlicher/rechtlicher Freigabe und Textanpassung aktiviert werden. |

## Anforderungen und Testfälle

### Vom Nutzer gelieferter Schapfl-Barcodevertrag

Die folgende Struktur ist nun ausdrücklich vorgegeben: 13 Stellen mit
Präfix (2), Artikel-/Warengruppennummer (4), erster Prüfziffer (1),
Nutzwert (5), Endprüfziffer (1).

| Präfix | Bedeutung des Nutzwerts |
|---|---|
| 21, 27 | Reserviert; keine Verkaufsfunktion verwenden |
| 22, 23 | Artikelpreis in Cent; 99999 entspricht 999,99 Euro |
| 24 | Warengruppenpreis in Cent, kein Artikel-Mengenbarcode |
| 25, 26 | Artikelstückzahl als ganze Zahl |
| 28, 29 | Artikelmenge mit drei Nachkommastellen; 12500 entspricht 12,500 Basiseinheiten |

Die Schapfl-Artikelanlage verwendet sechs Stellen (Präfix + Artikelnummer)
oder sieben Stellen einschließlich erster Prüfziffer. Das ist keine
Freigabe, eine beliebige Katalognummer auf vier Stellen zu kürzen.

Die übermittelten Beispiele `2312341999991`, `2412341999991`,
`2547119000039` und `2847129125009` besitzen nicht die normale
EAN-13-Endprüfziffer. Die frühere GS1-Berechnungsvariante ist nicht der aktive
Scanweg: Laut Nutzer akzeptiert Schapfl nur fünfstellige Artikelnummern,
während die Lieferantennummer länger sein kann. Diese wird deshalb
unverändert als CODE128 ausgegeben; die gepackte Menge bleibt separat. Ein
echter Schapfl-Scan bleibt eine betriebliche Abnahme.

Das vom Nutzer bereitgestellte **SCS-Zentrale-Handbuch, Version 5.1,
Seiten 664–667** bestätigt diesen Vertrag und dieselben Beispiele. Seite 664
weist ausdrücklich darauf hin, dass alle Präfixfunktionen umkonfiguriert
werden können. Seite 666 belegt die Artikelanlage mit sechs oder sieben
Stellen und die getrennten Optionen Artikel/Warengruppe sowie
Gewicht/Preis/Stück. Das Handbuch enthält keine Berechnungsvorschrift für die
erste Prüfziffer. Die unten dokumentierte GS1-Formel ist nur technische Recherche und kein
freigegebener Schapfl-Scanweg. Für die Hardwareabnahme fehlen weiterhin die
tatsächlich eingestellte Präfixtabelle und funktionierende Testscans.
Die ältere Beschreibung auf Seiten 166–167 ordnet 22/23
abweichend ebenfalls Warengruppen zu; sie wird nicht stillschweigend mit der
expliziten Nutzerangabe und dem neueren Präfixkapitel vermischt.

### GS1-Standardberechnung (Dokumentation; nicht aktiver Scanweg)

Quelle: [GS1 General Specifications 26.0.0](https://ref.gs1.org/standards/genspecs/26.0.0/),
Abschnitte 7.9.2/7.9.4, PDF-Seiten 545–546.
Die mittlere Prüfziffer verwendet ausschließlich den fünfstelligen Nutzwert,
mit den Transformationen 5+, 2−, 5−, 5+, 2−. Für Ziffern 0..9 gelten:
5+=(0,5,1,6,2,7,3,8,4,9), 2−=(0,2,4,6,8,9,1,3,5,7),
5−=(0,5,9,4,8,3,7,2,6,1).
Die inverse 5−-Transformation des Zehnerkomplements der Summe ergibt
die mittlere Ziffer. Die Endziffer verwendet alle zwölf vorhergehenden
Stellen mit alternierenden Gewichten 1,3 von links.

Diese GS1-Variante wird für den aktuellen Schapfl-Scanweg nicht verwendet:
Laut Nutzer akzeptiert Schapfl nur fünfstellige Artikelnummern, während
Lieferantennummern länger sein können. Die GS1-Formel und Beispiele oben
bleiben als technische Recherche dokumentiert, sind aber kein aktives
Scanformat und rechtfertigen weder Kürzen noch Auffüllen einer Nummer.

- **TC-BF-20:** Die Lieferantennummer wird lokal und unverändert als CODE128
  dargestellt. Führende Nullen und alphanumerische Zeichen bleiben erhalten;
  der sichtbare Textwert entspricht exakt dem Barcodewert.
- **TC-BF-21:** Quelle ist die Lieferantennummer im bestehenden
  `artikelnummer`-Feld, nicht ein daraus abgeleiteter Schapfl-PLU. Die Nummer
  wird weder gekürzt noch aufgefüllt. Fehlende/ungültige Nummern erzeugen
  einen sichtbaren Fehler; es wird kein Ersatzcode aus `strichcode` erzeugt.
- **TC-BF-22:** Nur markierte, tatsächlich gepackte Positionen zeigen den
  CODE128-Lieferantenbarcode. Die tatsächlich gepackte Menge bleibt separat
  sichtbar und wird nicht in den Barcode codiert. Fehlende Nummer oder
  ungültige Packmenge bleibt sichtbar und sperrt den Belegdruck. Die
  Kundennummer erscheint oben im Packdetail und auf dem Beleg als lokaler
  CODE128; führende Nullen bleiben erhalten. Druck verändert weder Pack-/
  Fakturierungsstatus noch Versand oder Daten. Echte Schapfl-Scanabnahme
  bleibt separat.

- **TC-BF-19:** Der zur Umsetzung uebergebene Personal-Mockup wird in der
  gemeinsamen Bestellansicht umgesetzt: kompakter Auftragskopf, Kundenhinweis
  vor den Artikeln, Packliste unmittelbar darunter. Gepackter Betrag, naechste
  Statusaktion und Beipackzettel bleiben im festen Fuss erreichbar; nur die
  Arbeitsliste scrollt. Zusatzdaten verwenden native Akkordeons, Versandfehler
  oeffnen ihre Details automatisch. Nummern, Kontakt, Bestellzeit, Verlauf,
  Schapfl-Nachweis, Anmerkung, Teilmengen und alle bestehenden Eingabe- und
  Speicherwege bleiben erhalten. Die Schapfl-Kundennummer erscheint als
  lokaler Code128-Barcode direkt im Auftragskopf; führende Nullen bleiben
  erhalten, fehlende oder ungültige Nummern werden dort sichtbar gemeldet.
  Positionsbarcodes zeigen die Lieferantennummer als Code128; Mengen bleiben
  separat sichtbar.
  Fortschrittsbalken und direkter Stornoknopf werden mangels gesonderter
  Entfalls-/Menuefreigabe nicht entfernt.
  Elternfilter, Suche, Sammeldruck und andere Bestellarten bleiben unveraendert.
  Alle vier Zielansichten pruefen Fuss-Sichtbarkeit, echte Packflaeche,
  Hell/Dunkel, Touch-/Tastaturbedienung und unveraenderte Schreibaufrufe.
  Eingebettete Einzelbearbeitung nutzt eine fensterfüllende Arbeitsansicht
  mit erreichbarer Rückkehr zur Bestellauswahl; Elternfilter und Navigation
  bleiben nach der Rückkehr unverändert erreichbar. Auch hier wird die
  sichtbare Arbeitsfläche relativ zum gesamten Anwendungsfenster gemessen.
  Die bearbeitbare Anmerkung bleibt das bisherige gemeinsame Bestellfeld,
  kein neu erfundener privater Personalvermerk.

- **TC-BF-18:** Beide APIs erlauben 1→6 mit vollständiger Packprüfung und
  6→5 ausschließlich mit ausdrücklicher Schapfl-Bestätigung. 1→5 und 6→2
  sind gesperrt. Fehlmengen werden beim Paketieren gespeichert und kommuniziert,
  nicht erst bei der Fakturierung. Leere Lieferungen werden storniert.
  Paketierte Aufträge bleiben offen, filterbar und ohne Schapfl-Korrektur
  stornierbar. Bestehende fakturierte Aufträge bleiben weiterbearbeitbar.
  Gemeinsame Personalansicht und Kundenfortschritt zeigen den zusätzlichen
  Schritt; Paketieren und Fakturieren sind getrennte bestätigte Aktionen.

### Persistente Versandabsicht beim Speichern

- **TC-BF-17:** Checkout einschließlich Konto-Versionsprüfung sowie beide
  Status-APIs speichern Auftrag und erforderlichen Outbox-Vorgang im selben
  Dataverse-Changeset. Ein Fehler einer Operation verwirft alle Änderungen.
  Ein Prozessabbruch nach Commit lässt einen ausstehenden Versandvorgang
  zurück. Provider werden erst nach vollständig bestätigtem Changeset
  aufgerufen. Transport-/Antwortverlust löst keinen automatischen Neuversuch
  aus; bestehende ETag- und Doppelversandregeln bleiben erhalten.

### F1: Warenkorb, Historie und Wiederbestellung

- **TC-BF-01:** Auf breiten Ansichten kann die Kundin/der Kunde Sortiment und
  Warenkorb in einem Split-Layout bedienen. Splitteränderungen erhalten
  Warenkorb, Mengen, Notiz, Abholtermin und Scroll-/Auswahlzustand. Die
  Warenkorb-Aktion öffnet zusätzlich eine breitere, zugängliche Dialogansicht.
  Auf schmalen Ansichten ist der Warenkorb ohne horizontales Scrollen
  erreichbar. Escape/Schließen gibt Fokus zurück. Nach dem Laden aktueller
  Katalogpreise stimmen gespeicherte Preise, Warenkorbanzeige und
  Navigationssumme überein; Mengen und Notiz bleiben erhalten.
  Angebotsanzeige und Checkout verwenden dieselben zum Bestellzeitpunkt
  gültigen veröffentlichten Angebotspreise und dieselbe Strichcode-Zuordnung.
  Ein fehlgeschlagener Preisabruf darf nicht still auf Standardpreise
  zurückfallen oder eine Bestellung speichern.
  Das seitlich bebilderte Artikelraster verwendet auch auf Tablets mindestens
  260 px breite Karten, soweit die verfügbare Fläche dies zulässt; eine
  einzelne Spalte bleibt innerhalb ihrer Fläche. Auf dem Telefon bleiben
  zwei vertikal aufgebaute Karten nebeneinander erhalten.
- **TC-BF-02:** Bestellhistorie zeigt offene und abgeschlossene Bestellungen
  kompakt. Vorhandene Details, Status, Kundennachrichten, Antwort,
  Stornierungsregeln und historische Daten bleiben vollständig verfügbar.
- **TC-BF-03:** Beim Wiederbestellen wird vor Übernahme die Freischaltung für
  den neuen Abholtag geprüft. Mengen freigeschalteter Artikel bleiben unverändert;
  ausgeschlossene Artikel und der geänderte Betrag werden klar benannt.
  Es gibt keine Bestands- oder Mengenprüfung. Erst nach Bestätigung gelangen Artikel in den
  Warenkorb. Es wird keine Bestellung ausgelöst.
- **TC-BF-04:** API-/Netzwerkfehler bei der Verfügbarkeitsprüfung verhindern
  die Übernahme und zeigen einen verständlichen Fehler; die alte Bestellung
  und der Warenkorb bleiben unverändert.

### F2: Gemeinsame interne Abwicklung und Fehlmengen

- **TC-BF-05:** CMS und Kiosk zeigen dieselbe Shop-Bestellkomponente mit
  gleichen Statuswerten und Aktionen. Statusänderungen, Kommentare und
  Aktualisierungen sind nach Reload in beiden Einstiegspunkten konsistent.
  Bestehende Personal-Authentisierung und Rollengrenzen gelten weiter.
- **TC-BF-06:** Pack-/Scanvorgänge, Filter, Druck, Historie und vorhandene
  Shop-Bestellaktionen bleiben erhalten; andere Bestellarten bleiben getrennt.
- **TC-BF-07:** Der Beipackzettel/Lieferschein druckt für jede abrechenbare
  Position einen Barcode im exakt von der Fleischwaage verwendeten und in
  Schapfl bestätigten Format; Artikel, tatsächliche Stück-/Gewichtsmenge und
  Preis werden korrekt erfasst. Der Kundenbarcode enthält exakt die
  zugeordnete Schapfl-Kundennummer einschließlich führender Nullen. Stück-
  und Gewichtsartikel sowie ein berechtigter Testkunde werden vor Betriebsabnahme in
  einer nicht-produktiven Schapfl-Umgebung echt gescannt. Es werden keine
  Schapfl-Buchungen durch die Webanwendung ausgeführt.
- **TC-BF-08:** Ein Auftrag kann erst dann als „Fakturiert“ markiert werden,
  wenn Packstatus und tatsächliche Mengen gespeichert sind und Personal
  ausdrücklich bestätigt, dass der Lieferschein in Schapfl mit diesen
  Positionen erfasst wurde. Vorher ist „Abholbereit“ gesperrt. Danach kann er
  auf „Abholbereit“ und beim tatsächlichen Abholen auf „Abgeholt“ gesetzt
  werden; alle bisherigen Storno-/Abholregeln bleiben erhalten. Vorhandene
  Statusnummern bleiben unverändert und Vergleiche behandeln neue/terminale
  Stati ausdrücklich.
- **TC-BF-09:** Beim Packen reduziert eine bestätigte Fehlmengenbearbeitung
  nur die nicht verfügbare Menge, aktualisiert Bestellpositionen und Summe
  atomar mit den Packdaten und speichert die Änderung nachvollziehbar. Kein
  negativer oder veralteter Betrag bleibt im Auftrag.
- **TC-BF-10:** Nach erfolgreicher Fehlmengenänderung erhält der Kunde die
  aktualisierte Liste und den korrigierten Betrag. E-Mail-/Push-Ergebnisse
  werden erst nach erfolgreichem Speichern ausgelöst und ausgewiesen;
  Zustellfehler sind für Personal sichtbar und können bewusst erneut
  ausgelöst werden, ohne den Auftrag erneut zu ändern.
- **TC-BF-11:** Fehler beim Speichern der Fehlmenge bewahren den vorherigen
  Auftrag. Es wird keine Nachricht versendet, die eine nicht gespeicherte
  Änderung als abgeschlossen darstellt.
- **TC-BF-12:** Beide Bestell-Status-APIs erzwingen serverseitig dieselbe
  explizite Transitionstabelle. Abholbereit ist erst nach Fakturiert zulässig;
  Abgeholt ist erst nach Abholbereit zulässig. Der Abholscan, CMS-Aktionen,
  Kiosk-Aktionen und Shop-Admin-Aktionen können diese Reihenfolge nicht
  umgehen. Ungültige Übergänge liefern einen sichtbaren Fehler und ändern
  weder Bestellung noch Benachrichtigungsstatus.
- **TC-BF-13:** Stati, Zähler, Filter, Listen und Historien behandeln Fakturiert
  ausdrücklich; kein numerischer Vergleich lässt den neuen Status unbemerkt
  in einer falschen offenen/abgeschlossenen Gruppe verschwinden.
- **TC-BF-14:** Die Erzeugung eines erforderlichen Barcodes verwendet keine
  nicht freigegebene externe Bild-API. Nicht erzeugbare oder nicht ladbare
  Barcodes werden sichtbar als Fehler behandelt; der Beleg gilt nicht als
  druckfertig.
- **TC-BF-15:** Wenn nach der automatischen Fehlmengenreduzierung keine
  Position übrig ist, wird die Bestellung storniert und der Kunde über die
  vollständige Nichtlieferung informiert. Es wird kein Schapfl-Lieferschein
  erzeugt; Fakturiert/Abholbereit werden sowohl in UI als auch API abgelehnt.
  Ein Zustellfehler wird sichtbar und ändert den Stornostatus nicht zurück.
- **TC-BF-16:** Nach „Fakturiert“ weist die UI beim Stornieren ausdrücklich
  auf die notwendige Schapfl-Korrektur hin. Die API lehnt den Statuswechsel
  ohne Personalbestätigung, Zeitpunkt und Stornogrund ab und speichert
  Bestätigung und Statusänderung gemeinsam. Die App nimmt keine Schapfl-
  Buchung vor.

### F3: SEPA-Nachweis und Vorabinformation

Die folgenden Anforderungen sind Soll-Anforderungen, keine Aussage über
bestehende Erfüllung oder rechtliche Wirksamkeit.

- **TC-SEPA-01:** Ein Mandatsantrag erzeugt einen vollständigen, gegen
  nachträgliche Änderung/Entfernung geschützten Nachweis mit genauem
  Erteilungszeitpunkt, verlässlicher Quell-IP, eingegebenem Namen,
  vollständiger IBAN, Gläubiger-ID, Mandatsreferenz und unveränderter exakter
  Textversion. Die vollständige IBAN und IP werden verschlüsselt bzw.
  zugriffsbeschränkt aufbewahrt und erscheinen nie in normalen Listen, URLs,
  technischen Logs oder Push-Nachrichten.
- **TC-SEPA-02:** Nach erfolgreicher Mandatserteilung erhält der Kunde
  unverzüglich eine dauerhaft speicherbare Mandatskopie (PDF oder gleichwertig)
  mit Mandatsreferenz, Gläubiger-ID, Textversion und den freigegebenen
  Nachweisdaten. Versand-/Fehlerzustand wird nachvollziehbar; unklarer
  Provider-Ausgang löst keinen stillen automatischen Neuversand aus.
- **TC-SEPA-03:** Erst nach finaler Packmengen-/Fehlmengenverarbeitung wird
  der Lieferschein in Schapfl fakturiert. Die Rechnung enthält den exakten
  Endbetrag und das konkrete Fälligkeitsdatum; der vereinbarte Vorlauf ist
  ein Tag und wird erst nach expliziter Rechts-/Geschäftsfreigabe sowie
  Anpassung/Freigabe der aktuellen AGB-Angabe von mindestens fünf Tagen
  aktiviert. Zustellnachweis und verwendete Text-/Vereinbarungsversion sind
  nachvollziehbar.
- **TC-SEPA-04:** Es ist unmöglich, die Bestellung als fakturiert oder
  abholbereit zu markieren, bevor die finale Liste und Summe gespeichert und
  der Schapfl-Lieferschein erfasst wurde. Eine Fehlmenge vor der Fakturierung
  aktualisiert zuerst die Positionen und den Endbetrag. Beide APIs lehnen
  die Fakturierung ohne ausdrückliche Personalbestätigung ab, ohne zu
  speichern oder Nachrichten auszulösen. Bestätigung und serverseitiger
  Zeitpunkt bleiben nach Neuladen in der Personalansicht sichtbar.
- **TC-SEPA-05:** Fehlende Textversion, Gläubigerdaten, Mandatsreferenz,
  Fälligkeitsregel, sichere Speicherung oder Zustellkonfiguration wird
  sichtbar als Fehler behandelt. Keine Standardwerte oder angenommene
  Zustellung erzeugen einen Erfolg.
- **TC-SEPA-06:** Tests belegen, dass Nachweise append-only sind und normale
  Kunden-/Personal-Endpunkte vorhandene Einträge weder ändern noch löschen
  können. Aufbewahrung, Zugriff, Auskunft und Löschung werden nur entsprechend
  einer freigegebenen Rechts-/Datenschutzregel eingerichtet.
- **TC-SEPA-09:** Nach ausdrücklich bestätigter Rechts-/Geschäftsfreigabe wird
  ausschließlich der gespeicherte Vorabankündigungssatz im Mandatstext für
  künftige Anträge von mindestens fünf auf mindestens einen Tag vor dem Einzug
  geändert. Gläubigerdaten und übriger Text bleiben gleich; das Speichern
  erzeugt eine neue Textversion. Bereits erteilte Mandate bleiben unverändert.
  AGB §8 bleibt in diesem Auftrag unverändert bei mindestens fünf Tagen. Der
  Nutzer hat diese abweichende Textänderung als freigegeben bestätigt; dies ist
  keine unabhängige Prüfung oder Rechtsberatung.

#### Ergänzung: Mandatsfreigabe aus der gespeicherten SEPA-Konfiguration

Nutzerentscheidung: Die im Personalbereich gespeicherte SEPA-Konfiguration
(Gläubiger-ID, Name, Anschrift, Mandatstext, Textversion) ist die
Betreiberfreigabe. Es sind keine zusätzlichen `SHOP_SEPA_*`-Azure-
Einstellungen für Freigabevermerke erforderlich. Der Bankeinzug erfolgt
weiterhin durch Schapfl; die Anwendung speichert nur das Mandat.

- **TC-SEPA-07:** Ohne gesetzte `SHOP_SEPA_*`-Einstellungen gelten Gläubiger-ID
  und Textversion der gespeicherten Konfiguration als freigegeben, das
  Referenzpräfix lautet `DL`, und die Mandatserfassung ist verfügbar, sofern
  Gläubigerdaten, Mandatstext und Textversion vollständig gespeichert sind,
  der Kontoschlüssel konfiguriert ist und die Dataverse-Ablage bereit ist.
  Fehlt eine dieser Angaben, bleibt die Erfassung mit
  `mandate_evidence_blocked` gesperrt. Ein gesetzter `SHOP_SEPA_*`-Wert
  bleibt als zusätzliche Festlegung wirksam; weicht er von der gespeicherten
  Konfiguration ab, ist die Erfassung gesperrt.
- **TC-SEPA-08:** Ohne ausdrücklich konfigurierten `SHOP_SEPA_TRUSTED_IP_HEADER`
  wird die Quelladresse aus `X-Forwarded-For` übernommen (letzter Eintrag,
  Portangabe entfernt) und muss eine gültige IP-Adresse sein; sonst bleibt die
  Erfassung gesperrt. Das ist die von der Plattform gemeldete Adresse und
  kein Beweis einer überschriebenen Herkunft. Ein konfigurierter Header wird
  weiterhin strikt als Einzel-IP ohne Port geprüft.

## Technischer Verifikationspunkt

Die vorhandene Fleischwaagen-Programmierunterlage beschreibt Waagen-Barcodes
als konfigurierbaren Instore-Code mit Code-Struktur. Das ist die verbindliche
Quelle des Nutzers für die Umsetzung, aber nicht der Beweis, welche Struktur
in der aktuell installierten Waage und Schapfl-Umgebung eingerichtet ist.
Die erste Implementierungsaufgabe liest die freigegebene Einstellung bzw.
reale Testetiketten aus und gleicht Stück- und Gewichtsartikel mit Schapfl ab.
Ist das Format nicht verfügbar oder scheitert ein Scan, bleibt der
Barcode-Teil gesperrt und es wird kein Ersatzformat geraten.

## Sicherheits-, Rechts- und Betriebs-Gates

- Datenschutz-/Rechtsfreigabe für Erfassung und Aufbewahrung der IP-Adresse,
  vollständigen IBAN, unveränderlichen Mandatsnachweises sowie definierte
  Aufbewahrungs-, Auskunfts- und Löschregeln.
- Nachweis, dass die gewählte Ablage die geforderte Unveränderbarkeit
  tatsächlich durchsetzt. Eine veränderbare JSON-Ereignisliste gilt nicht als
  revisionssicher.
- Freigabe von Gläubiger-ID, Mandatstext, Referenzbildung, PDF-/E-Mail-Inhalt
  und der vom Nutzer gewünschten Ein-Tages-Frist durch zuständige
  Fach-/Rechtsverantwortliche; AGB §8(2) ist derzeit mit mindestens fünf
  Tagen formuliert und muss vor einer Aktivierung abgestimmt werden.
- Verifikation, dass Rechnung mit Betrag und Fälligkeitsdatum vor jeder
  tatsächlichen Belastung auf einem dauerhaften Datenträger beim Kunden
  ankam. Kein Bankeinzug wird in dieser Funktion ausgeführt.
- Offline-/Mock-Tests vor TEST-Deployment; niemals echte Kundendaten,
  Bankdaten, E-Mails, Pushs, Abbuchungen oder Dataverse-Schreibproben in Tests.

## UI-Abnahme

Jede betroffene Ansicht wird bei 375×667, 768×1024, 1280×800 und 686×1095
Pixeln geprüft, zusätzlich in heller und dunkler Darstellung. Die Prüfung
umfasst reale nutzbare Arbeitsfläche, Bedienelemente, Dialoghöhe, Splitter-
Reflow, Scrollen, Tastatur/Fokus, Android-Zurück und Funktionserhalt gemäß
Designstandard. Kein geprüfter Zustand darf bloß aus einer leeren großen
Hülle oder einem wirkungslosen Steuerelement bestehen.
