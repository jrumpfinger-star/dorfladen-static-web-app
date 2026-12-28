# Shop, Artikelfreigabe und Kundenkonto — Implementierungsplan

**Spec:** [spec.md](./spec.md)

**Status:** Freigegeben zur lokalen Implementierung auf `dev`. Keine
Push-/Merge-/Deploy-Aktion, keine Azure-App-Einstellungsänderung und kein
Dataverse-Aufruf mit Schreibwirkung.

## Constitution Check

- [x] Feature-Spec mit prüfbaren `TC-Fn-xx` vorhanden; keine offenen
  Klärungsmarker.
- [x] Gemeinsame Gestaltung wird über
  [UI-Designstandard](../../docs/ui-designstandard.md) und vorhandene
  `dl-design.css`-Tokens umgesetzt.
- [x] Vier Zielansichten: 375×667, 768×1024, 1280×800 und 686×1095.
- [x] Keine Geheimnisse, echte Kundendaten oder produktive Schreibzugriffe.
- [x] Alle bestehenden Funktionen werden vor Codeänderungen in
  `function-map.md` erfasst.

## Technischer Ansatz

### Durchgängiger optionaler Lastschriftantrag

`auth-register` verwendet die bereits in `shop-account` vorhandene
SEPA-Konfiguration und den Mandatsablauf statt einer zweiten Umsetzung mit
Umgebungswerten, Kurzreferenz und unverifiziertem JSON-Nachweis. Die vorhandene
API-übergreifende Modulnutzung (wie in `shop-admin`) bleibt das Muster:
kleine explizite Service-Einstiege für Vorprüfung, Antrag und Kopienversand;
kein zweiter Speicher- oder Freigabepfad.

Die Vorprüfung prüft Konfiguration, aktuelle Textversion, Wiederholungsschlüssel,
Versandunterstützung und freigegebenen Quell-IP-Header vor der Kontoanlage.
Das neue Konto entsteht zunächst ohne Mandat. Der gemeinsame Workflow reserviert den Vorgang verschlüsselt, legt den
vollständigen ebenfalls verschlüsselten Nachweis in einer eigenen Dataverse-
Tabelle create-only an und liest ihn samt ETag/Inhaltsfingerabdruck frisch
zurück. Erst nach exakter Bestätigung setzt er den Status `beantragt`.
Alternativschlüssel und Dataverse-Optimistic-Concurrency schützen gegen
Doppelanlagen und konkurrierende Änderungen. Der API-Code hat keinen
Update-/Löschpfad für Nachweiszeilen. Das ist Anwendungsschutz, keine
Unveränderlichkeit gegenüber Dataverse-Administratoren. Teilergebnisse werden
getrennt zurückgegeben.
Eine nicht bestätigte E-Mail sperrt weiterhin Versand und Einkaufsfreigabe,
nicht die nach Spezifikation bereits erlaubte Antragstellung.

`auth-verify` nimmt nach bestätigter E-Mail nur den noch ausstehenden
Kopienversand desselben gespeicherten Mandats auf. Die bestehenden Claims,
ETags, Dataverse-Nachweisprüfung und Sperren gegen automatische Wiederholung unklarer
Versandversuche bleiben maßgeblich. Fehler ändern den Erfolg der
E-Mail-Bestätigung nicht und werden verständlich angezeigt.

`mein-konto.html` ergänzt die optionale Lastschriftwahl in der vorhandenen
Registrierung mit denselben Raster-/Feld-/Mandatstextkomponenten. Der öffentliche
Konfigurationsabruf lädt die gepflegten Werte. Ohne technische Verfügbarkeit
bleibt das Basiskonto erreichbar. Kein größerer Layoutumbau, keine entfernten
Funktionen. Vier-Ansichten-Tests prüfen beide Registrierungswege, Fehler,
ausstehenden Antrag, E-Mail-Bestätigung und Personalentscheidung.
Der abhängige Registrierungseinstieg in `shop.html` erhält denselben
Wiederholungsschlüssel-/Teilergebnisvertrag; seine bestehende optionale
Kontotypwahl und sämtliche Felder bleiben erhalten.
Die bisher lokale Schlüsselbildung wird unverändert in den vorhandenen
gemeinsamen Helfer `js/konto-api.js` übernommen und von beiden Seiten genutzt.

Die bisherige Blob-/Managed-Identity-/WORM-Laufzeitkonfiguration entfällt.
Dataverse verwendet die vorhandene API-Anwendung und den vorhandenen
Verschlüsselungsschlüssel. Die Dataverse-Nachweistabelle benötigt einen aktiven
eindeutigen Alternativschlüssel, vollständige Schema-/Rechteprüfung und
aktivierte Änderungsprotokollierung. Berechtigte Administratoren können
weiterhin Datensätze und Auditprotokolle verändern oder löschen; UI und API
behaupten keine WORM-Unveränderlichkeit. Die Dataverse-Aufbewahrungs-/Löschfrist
muss für Mandatsnachweise weiterhin ausdrücklich festgelegt werden.
Die geschützte Migration wird vorbereitet und offline getestet, aber nicht
gegen das gemeinsame TEST/PROD-Dataverse ausgeführt. Kein Deploy und keine
echten Kundenanträge oder Mandatsmails als Test.

### Dataverse-Nachweisablage (TC-F4-15..17)

`dl_shopmandatnachweis` ist eine separate, optimistisch versionskontrollierte
Dataverse-Tabelle. Sie speichert Vorgangs-ID, Kunden-ID, Erstellzeit,
SHA-256-Fingerabdruck und einen mit `IBAN_ENCRYPTION_KEY` authentisiert
verschlüsselten vollständigen Evidence-/Mandatskopie-Umschlag. Der eindeutige
Alternativschlüssel auf Vorgangs-ID macht Create idempotent. Bei 409/unklarem
POST wird ausschließlich per frischem GET reconciled; nur byte-/hashgleicher
Inhalt ist Erfolg, sonst Konflikt. Es gibt keinen Update-/Delete-Codepfad.

`shop-setup` bereitet Tabelle, Felder, Schlüssel und Concurrency idempotent
vor, prüft aber Änderungen/Schlüsselindex/Auditstatus explizit und berichtet
`ready` erst, wenn die Voraussetzungen erfüllt sind. Auditing wird nicht
automatisch live eingeschaltet. Einrichtung und App-User-Rechte benötigen
ein freigegebenes Betriebsfenster. Kunden- und Personalabläufe laden den
historischen Nachweis über den verifizierten Vorgangsschlüssel; erst das
authentisierte Druck-GET entschlüsselt die IBAN. Reservierungszustand und
unbestätigte Wiederaufnahme bleiben kompatibel.

### CMS-Zugang zum Kundenshop (TC-F5-29)

Die gemeinsame Quelle `cms-klassisch.html` erhält einen Reiter und ein
erhaltenes Lazy-Load-iframe für `shop.html`. `cmsTab` verwendet denselben
Mechanismus wie für Kundenbearbeitung und Artikelfreigabe.
`build-cms-neu.js` ordnet den Reiter der Gruppe Verkauf zu und erzeugt die
beiden CMS-Ausgaben. Keine neue Shopimplementierung und kein Auth-Bypass.
Die bestehende Betriebsdatei enthält bereits eine vom Generator abweichende
Einstellungsoberfläche. Deshalb werden aus der isolierten Generierung nur
die neuen Shop-Anker übertragen; diese bestehenden Einstellungen bleiben
unverändert. Der Funktionsabgleich meldet bereits am unveränderten
Commitstand die fehlende alte Klasse `feat-slider`; das ist kein Verlust
durch den Shopzugang.

### Gezielte Fehlerkorrektur: Reservierung und Scrollen

`api/shop-account/__init__.py` prüft den aktiven eindeutigen Nummernschlüssel
und verwendet danach atomisches `POST` statt des in TEST mit 404 abgewiesenen
Create-via-PATCH. Bestehende Eigentümerprüfung und Freigabe-/Mailreihenfolge
bleiben erhalten. Die entsprechende Offline-Regression liegt in
`tests/test_shop_account.py`; nur die ausdrücklich erlaubte echte
Nummernreservierung wird separat geprüft.

`shop-konten.html` hält die Detailspalte als Grid, auch auf Desktop; nur
`#account` wird scrollbar. Die Reiter sind keine Sticky-Überlagerung mehr.
`tests/shop-kundenworkflow.spec.js` misst die unveränderte Reiterposition beim
echten Scrollen eines langen Mandats auf vier Ansichten (TC-F5-18).

### Direkte Freigabe und sichtbarer Antragseingang

Die bestehende Reiterkomponente erhält „Freigabe“ als eigene Karte vor
„Mandat“. Neue Anträge öffnen direkt diese Karte. `staffActions` bleibt
vollständig erhalten, wird aber nicht mehr an den langen Mandatstext
angehängt. Eine kompakte Prüfübersicht erhält Kontoinhaber, maskierte IBAN
und Profilanschrift. Basiskonten, Sperren, Ablehnung, Mailwiederholung,
Schapfl-Aufgaben und Löschprozess bleiben mit denselben Guards erreichbar.

Der vorhandene gemeinsame `shop-account-badge.js` zählt neue Anträge statt
verschiedener Vorgangsarten. Er wird auch im CMS eingebunden und ergänzt
dort den jederzeit sichtbaren Kopf-Einstieg sowie den bestehenden Kontolink.
Auf dem Telefon bleibt der vorhandene Kiosk-Einstieg sichtbar, ohne weitere
Kopfleistenaktionen zu entfernen. Die Onlinekontenseite verwendet denselben
Zählvertrag, zeigt Fehler ausdrücklich und aktualisiert im Hintergrund keine
ungespeicherten Bearbeitungen. Tests decken gemischte Zustände, Fehler,
Aktualisierung und alle vier Ansichten ab (TC-F5-19..20).

Die Kundensuche wechselt auf ausdrücklichen Wunsch über die Kundenliste.
Die Listenspalte wird ein Grid mit fester Suchzeile und darunter scrollender
bestehender Kundenliste; Such-/Auswahllogik und Positionswiederherstellung
bleiben erhalten (TC-F5-21).

Das gemeinsame Arbeitsrahmen-CSS verhindert das implizite Strecken von
Aktionsbuttons in Grid-Formularen über `justify-self:start`, ohne explizite
Listenbreiten, flexible Reiter oder die bisherigen Mindestbedienmaße zu
ändern (TC-F5-22). Der projektweite UI-Standard hält diese Vorgabe fest.

Der native Kontotyp-/Statusfilter sitzt im selben festen Listen-Kopf wie die
Suche, bei schmaler Spalte darunter. Seine Optionen verwenden die bestehende
Statusbeschriftung statt einer zweiten Statuslogik. Konkrete Auswahl schaltet
wie ausdrücklich gewählt auf „Alle Kunden“ um; „Neue Anträge“ löscht den
Typfilter. Suche, Dirty-Guard und mobile Rücknavigation bleiben erhalten.
`_staff_queue` liefert dafür `account_can_shop` als bestehende autoritative
Berechtigungsprüfung mit aus (TC-F5-23).

### Aufklappbare und mehrspaltige Artikelfreigabe

`shop-freigabe.js` gruppiert die bestehende rechte Freigabeliste in native
`details` mit derselben Gruppenkomponente wie links. Ein eigener
Öffnungszustand verhindert, dass Suche und Entwurfsänderungen Gruppen
ungefragt öffnen. Das ausdrückliche Anzeigen eines Artikels öffnet seine
Gruppe. Die bestehenden Artikelkarten und `panel` bleiben unverändert
zuständig für sämtliche Felder und Speicherwege.

Das vorhandene Arbeitsrahmen-CSS ergänzt ein containerabhängiges
Auto-Fit-Raster innerhalb jeder Gruppe. Karten bleiben mindestens 300 px
breit, sofern die Fläche reicht; geöffnete Editoren überspannen alle Spalten.
Die Artikelseite verwendet dieselbe border-box-Viewport-Berechnung wie die
Onlinekontenseite, damit das TEST-Banner keinen Arbeitsraum abschneidet.
Geometrie, Zustands-/Entwurfserhalt, Tastatur und Bestandsaktionen werden
auf vier Ansichten geprüft (TC-F8-05..06).

### Neu hinzugefügte Artikel und kombinierbare Kriterien

`isNewRelease` vergleicht den aktuellen Entwurf mit der gespeicherten
Freigabe. Die rechte Darstellung trennt neue Freigaben vor den regulären
Warengruppen ab; erfolgreiche Einzelbestätigungen im bestehenden
Speicherablauf verschieben nur diese Artikel zurück. Keine zusätzliche
Persistenz und kein automatisches Speichern.

Die vorhandene Badge-Funktion wird auch links verwendet und bezeichnet
Sonderregeln ausdrücklich. Eine einzeilige Schnellfilter-Leiste mit
umschaltbaren Chips (kein Dialog) ersetzt den Filterdialog; die fünf Kriterien
bleiben unverändert. Ein gemeinsames Prädikat
verknüpft die fünf ausgewählten Kriterien mit UND für beide Listen und
berücksichtigt `current` einschließlich Entwürfen. Filtern, Zurücksetzen,
Aktivitätszähler und Leerzustände werden ohne Backendänderung ergänzt.
Tests decken Nachbearbeitung, Sammelfreigaben, Teil-/Gesamtfehler,
Regel-Badges und kombinierte Filter mit Zustands-/Entwurfserhalt ab
(TC-F8-07..09).

### Korrektur der Schapfl-Kundennummer

Der Konto-Rahmen erhält nach ausdrücklicher Auswahl einen eingebetteten
Textbutton „Schließen“ statt des schwebenden X (TC-KM-07 in konto-modal).
Der Button nutzt `zurueckZurStartseite`, der äußere Rahmen erweitert nur
seine bestehende Ausblendungsregel um Konto-URLs. Andere Popup-Ziele und
der direkte Kontolink bleiben unverändert; gemeinsame Button-Tokens gelten.
Der gemeinsame Rahmen berücksichtigt die tatsächlich gemessene Unterkante
des TEST-Banners beim Öffnen, Laden und Größenwechsel. Seine Höhe richtet
sich nach dem verbleibenden Overlay-Inhalt, damit weder Kopfaktionen
verdeckt noch die iframe-Unterkante aus dem sichtbaren Fenster geschoben
werden. Ohne Banner bleibt die bisherige Geometrie erhalten.

Feldwerte in `.field` bekommen explizit normale Größe/Gewicht aus den
gemeinsamen Tokens; Labelvererbung darf Textareas nicht verkleinern.
Die bisherige Karten-Dialogfläche wird unverändert in die Kundenübersicht
verschoben und beim erfolgreichen Kontostatusabruf lokal gezeichnet.
Der zusätzliche Anzeige-/Schließweg entfällt auf ausdrücklichen Wunsch,
Profilkarte und Berechtigungsprüfung bleiben erhalten (TC-F5-29, TC-F6-05).

Der bestehende Entscheidungsdialog und `mutate` erhalten die Personalaktion
`change_number`. Serverseitig greifen Authentisierung, ETag und Löschsperre.
Vor dem bedingten Kunden-PATCH reserviert `_reserve_number` alte und neue
Nummer für denselben Kunden. Reservierungen werden auch bei fehlgeschlagenem
PATCH nicht gelöscht; Wiederholung durch denselben Kunden bleibt möglich.
Das Payload enthält nur Nummer und erweiterten Prozessverlauf; es ruft weder
Freigabe noch Mailversand erneut auf. TC-F5-26..28 werden mit API-Mocks und
Playwright an vier Ansichten abgedeckt.

### Verstellbare Artikelspalten

Die Artikelseite ergänzt zwischen Liste und Freigaben einen benannten
vertikalen Separator in das vorhandene Grid. Pointer-Capture, Pfeiltasten,
Pos1/Ende und ResizeObserver folgen dem vorhandenen Angebote-Splitter-Muster.
Der Angebote-Helfer selbst ist an Motivansichten, Werkzeugleisten und deren
halbseitige Breitenbegrenzung gekoppelt; diese fremden Bedienfunktionen werden
nicht in die Artikelfreigabe importiert. Die kleine seitenbezogene Anpassung
setzt nur eine Grid-Breitenvariable und baut weder Artikel noch Eingaben neu.
Das Verhältnis bleibt innerhalb des geöffneten Arbeitsbereichs erhalten,
ohne neue lokale oder serverseitige Persistenz. Unter 1000 px gilt weiterhin
der bisherige Reiterwechsel (TC-F8-10).

Die gemeinsame Thumbnail-Komponente erhält feste begrenzte Boxen mit
überlaufgeschütztem, minimal schrumpfbarem Bildinhalt. Geometrische Tests
verwenden echte hoch-/querformatige Bild-Fixtures nach asynchronem Laden,
bei geschlossenem Editor und nach Spaltenänderung (TC-F8-11).

Nach erneuter Nutzerkorrektur stehen alle Warengruppen einschließlich
„Neu hinzugefügt“ in einem einspaltigen Gruppenraster untereinander.
Die bestehende mehrspaltige Kartenraster-Logik bleibt innerhalb der Gruppen
erhalten. Jede Artikelzelle zeichnet links im Spaltenabstand eine Trennlinie;
das Kartenraster schneidet die äußeren Linien der ersten Spalte ab.
Damit passen sich die Linien ohne feste Spaltennummern an Splitterbreite,
Zeilenumbrüche und vollbreite Editoren an. Gemeinsame Randfarben gelten
in Hell und Dunkel. Geschlossene Artikel verwenden dieselben Informationen in
umbrochener Inline-Anordnung statt zwingend drei Textzeilen; die doppelte
Kartenumrandung entfällt nur im geschlossenen Zustand. Neue Geometrietests
bilden die konkret beanstandeten Einzelartikelgruppen, Spaltentrennungen
und einspaltige Zustände ab und berücksichtigen 20-px-SVG-Symbole
(TC-F8-06, TC-F8-12).

### Eigene CMS-Menüpunkte ohne zweite Implementierung

Die CMS-Quelle und ihre Build-Gruppierung erhalten zwei echte Menübereiche
unter Verkauf. `cmsTab` lädt die jeweils vorhandene Seite beim ersten
Öffnen in einen benannten gleichursprünglichen iframe; spätere Wechsel
erhalten dessen Zustand. Ein beschränkter Embed-Modus blendet nur den
doppelten Seitenkopf aus. Die vorhandene CMS-/Serverauth bleibt zuständig,
keine Tokenübergabe per URL. Der Antragsmerker umfasst den neuen
Kunden-Menüpunkt. Die neuen Panels sind vom bisherigen Maximalbreiten-Limit
ausgenommen. Generierung erfolgt isoliert; nur das erzeugte Menü-/Panel-Delta
wird in beide HTML-Seiten übernommen. So bleiben fremde Änderungen am
generierten Basis-CSS und Stilbericht sowie vorhandene, sachfremde
Abweichungen der Betriebsseite unverändert (TC-F5-24).

### Abgenommene mobile Verdichtung

Nach ausdrücklicher Layoutfreigabe und separater Zustimmung zu beiden
Anzeigen-Zusammenführungen erhält die Kundenpflege die gemeinsame
`inset-label`-Feldvariante: sichtbare Beschriftung, normalgewichteter Wert,
46 px Gesamthöhe. Telefon/Kontostatus und PLZ/Ort teilen Zeilen. Der
Kartenrahmen entfällt, nicht die Felder. E-Mail-Adresse und Bestätigungsstatus
werden am E-Mail-Feld zusammengeführt. Vollständige Dauerhinweise wandern in
einen nativen Info-Dialog. Eine dritte 44-px-Symbolaktion passt durch
kompakte Filterabstände in dieselbe mobile Leiste. Die redundante Übersicht
ist nur bei mobiler Detailansicht ausgeblendet. Gemeinsame Schriftrollen
folgen den bestehenden 14-/12-px-Schemawerten. Der CMS-Kopf wird nur bei
aktiven gemeinsamen Editoren mobil platzsparend angeordnet; sämtliche
vorhandenen Ziele bleiben erhalten. Tests messen alle Felder und beide
Profilaktionen ohne Scrollen mit TEST-Banner (TC-F5-25).

1. Bestehende Shop- und Konto-Logik beibehalten; die produktiven Screens
   erhalten die Struktur und kompakten Bedienwege aus dem freigegebenen
   Mockup, ohne Funktionen durch einen Mock zu ersetzen. Produktkarten
   verwenden die bestätigte direkte Mengenbedienung: kleines Plus,
   Warenkorb-Menge danach änderbar; Gewichtsartikel erfordern eine bestätigte
   Grammwahl.
2. Gemeinsame Kontosicherheits- und Verschlüsselungslogik in `api/shared`
   bündeln. Kundentoken werden ohne feste Geheimnis-Fallbacks signiert und
   geprüft. Mandatsdaten werden ausschließlich mit konfiguriertem
   Verschlüsselungsschlüssel gespeichert; alte Base64-Werte gelten nicht als
   gültig verschlüsselt.
3. Bestehenden `dl_shopkunde`-Datensatz als Quelle für Konto,
   Verifikation, aktuelle Mandats-/Freigabe- und Sperrzustände verwenden.
   Eine neue geschützte `shop-account`-API verwaltet Self-Service,
   Personalwarteschlange, Schapfl-Zuordnung, Vorgangsstatus, Mailstatus,
   Widerruf und Löschsperre. ETags/`If-Match` schützen Kontoänderungen;
   ein separates Nummernregister mit eindeutigem Dataverse-Alternativschlüssel
   verhindert parallele Doppelzuordnungen.
4. Erweiterung des bestehenden `shop-setup`-Schemas wird versioniert,
   idempotent und streng personalgeschützt vorbereitet. Dieses Setup wird
   weder von Tests noch während dieser Aufgabe auf Dataverse ausgeführt.
5. `shop-order` prüft das aktuelle Konto bei jeder Bestellung. Eine fehlende
   oder nicht freigegebene Lastschrift sperrt den Shop-Checkout unabhängig
   vom Frontend. Kunden-GETs bleiben kundeneigen; Pack-, CMS- und
   Personaländerungen verlangen dagegen immer eine gültige Personalsitzung.
   Bedingter Kunden-PATCH und Bestell-POST liegen im selben Dataverse-
   Changeset: ein konkurrierender Widerruf/Löschantrag lässt keinen davon
   unabhängigen Bestell-POST zu. Zeiten, Bestellschluss, Feiertag, gültiger
   Abholtag und Mindestbestellwert werden aus aktueller Konfiguration geprüft;
   Slotbeschriftung und Zeiten stammen vom Server. Ein Konfigurationsausfall
   darf keine Bestellregel still absenken.
   Frontend und API grenzen Öffnungszeiten ausdrücklich auf „Dorfladen“
   ein. Der Shop lädt zusätzlich die bestehende kundeneigene
   `shop-account`-Antwort ohne Cache; nur deren aktuelle Einkaufsfreigabe
   entsperrt die Warenkorb-Eingänge. Gemeinsame Mutationswächter schützen
   auch Wiederbestellung und Mengenänderungen. Ein Tokenwechsel verwirft
   ausstehende Berechtigungsantworten. Lade-/Prüffehler werden sichtbar.
   „Mein Konto“ verwendet im Shop ein natives zentriertes Dialogfenster
   mit der bestehenden Kontoseite im iframe. Der bestehende Schließen-
   Nachrichtenweg wird nur vom eigenen gleichursprünglichen iframe
   akzeptiert. Nach dem Schließen werden Anmeldung und Freigabe erneuert.
6. `shop-freigabe.html` bleibt die gemeinsame Artikelfreigabe-Komponente für
   CMS und Kiosk. Kiosk erhält einen direkten, sitzungswiederverwendenden
   Einstieg statt einer zweiten divergierenden Pflegeoberfläche.
7. Mein Konto erhält Status/Antrag/Widerruf/Löschung/Kundenkarte. Ein
   lokal gerenderter Code 128 verwendet die Schapfl-Nummer als Text und sendet
   sie an keinen externen Barcode-Dienst.
8. Alle API-/Mail-/Dataverse-Tests verwenden lokale Doubles. Playwright
   prüft die vier Viewports, Tastatur-/Touch-Bedienung sowie Bestandsregression.
9. Die bestehende geschützte Onlinekontenwarteschlange erhält exakt die
   freigegebene Variante A: Desktop mit stabiler Kundenliste links und
   Kontodetail rechts, drei funktionierende Reiter (Kundendaten, Mandat &
   Freigabe, Verlauf), am Telefon eine eigene Detailansicht mit Zurückweg.
   Die Filter „Neue Anträge“ und „Alle Kunden“ bleiben erhalten; Basiskonten
   erscheinen unter „Alle Kunden“ und zeigen keinen erfundenen Mandatsbeleg.
10. Mandatsansicht und Drucknachweis bauen auf dem Antragssnapshot in
    `dl_sepa_mandat_json` auf. Die Warteschlange bleibt minimiert;
    `scope=mandate` liefert das autorisierte, maskierte Detail und
    `scope=mandate_print` nur nach ausdrücklichem Druckaufruf den benötigten
    Nachweis mit entschlüsselter IBAN. Beide Scopes erfordern vorherige
    Personalauth. Beim neuen Antrag werden bestehender Mandatssnapshot,
    Onlinezustimmungszeit, Textversion, Gläubigerwerte und Zahlerdaten
    unverändert festgehalten. Historische Lücken werden als nicht
    dokumentiert ausgegeben. Kein Ausdruck wird als handschriftlich
    unterschrieben oder rechtlich freigegeben bezeichnet.

## Entscheidungen

| Thema | Wahl und Begründung |
|---|---|
| Einkaufsrecht | Bei jeder Bestellung frisch serverseitig aus dem Konto ableiten; ein JWT oder lokales UI-Flag darf Widerruf/Altbestand nicht überstimmen. |
| Bestand | Keine automatische Freigabe alter Mandate; jede Zuordnung wird vom Personal geprüft. |
| Nicht-Shop-Bestellungen | Mittagessen, Gerätebestellungen und unabhängige Abholungen nicht an die neue Shopregel koppeln. |
| Personalzugriff | Bestehende gemeinsame CMS-Sitzung wiederverwenden, aber auf jedem sensiblen Request verpflichtend prüfen; globales `CMS_AUTH_ENFORCE` bleibt unverändert. |
| Kiosk-Artikelfreigabe | Dieselbe Artikelfreigabeseite verwenden; keine separat gepflegte Kopie des Editors. |
| Mailversand | Fachliche Speicherung und Mailstatus trennen; bei unklarem Provider-Ausgang kein automatischer Retry, keine Exactly-once-Behauptung. |
| Daten-/Rolloutgrenze | Schemaänderung nur als Code vorbereiten, nie ausführen; gemeinsame TEST/PROD-Daten verhindern Testschreibzugriffe. |
| UI | Bestehende Produkt-/Bestellaktionen erhalten, keine abgeschnittenen Inhalte oder kleineren Touchziele zur Erreichung der Kachelkompaktheit. |
| Onlinekonten-Detail | Nutzerwahl Variante A exakt: links Kundenliste, rechts ausgewähltes Konto mit Kundendaten / Mandat & Freigabe / Verlauf; Handy mit separater Kontoseite. Kein alternatives Dialog-, Aufgabenlisten- oder Accordion-Layout. Basiskonten bleiben unter Alle Kunden. |
| Kundenprofil | Schapfl-Nummer beim Öffnen als lokalen Code-128-Barcode samt Nummer zeigen; bei gesperrtem Einkauf Status klar benennen. Doppelte Navigation entfernen, ausgeloggten Anmeldeweg erhalten. |
| Mandatsnachweis | Volle IBAN ausschließlich nach ausdrücklichem Personal-Druckaufruf; normale Warteschlange und Mandatsanzeige bleiben maskiert. Historischer Antragssnapshot statt aktueller Profil-/SEPA-Einstellungen, keine erfundene Signatur/Rechtswirkung. |

## Architektur

```text
Shop / Mein Konto ── X-Shop-Token ──> auth APIs + shop-account self-service
                                      │
                                      ├── Dataverse Kunden-/Vorgangsstatus
                                      └── shop-order: aktueller Einkaufscheck

CMS / Kiosk ── X-CMS-Auth ──────────> shop-account staff workflow
               ├────────────────────> shop-admin / shop-order admin
               └────────────────────> shop-freigabe (gleicher Editor)
                                      │
                                      └── Dataverse; keine Test-/Live-Schreibprobe
```

## Funktionszuordnung vor Umsetzung

`function-map.md` wird vor der ersten Repository-Codeänderung erstellt und
verbindet jede vorhandene Funktion mit ihrer Zielstelle und einem
Regressionstest. Änderungen an Checkout-/Kontoregeln werden gegen die neue
Spezifikation markiert; alle anderen Funktionen bleiben erhalten.

## Dateien und Komponenten

| Pfad | Änderung | Zweck |
|---|---|---|
| `specs/shop-kundenworkflow/function-map.md` | neu | Vorher-/Nachher-Zuordnung aller bestehenden Funktionen |
| `specs/shop-kundenworkflow/spec.md` | neu | Abgestimmte fachliche Regeln, Testfälle und Rollout-Gates |
| `specs/shop-kundenworkflow/plan.md` | neu | Architektur und Datei-/Teststrategie |
| `specs/shop-kundenworkflow/tasks.md` | neu | Abhängige, testbare Implementierungsaufgaben |
| `api/shared/auth.py` | ändern | zwingende, fail-closed Adminprüfung |
| `api/shared/shop_konto.py` | neu | gemeinsame JWT-, Status- und IBAN-Schutzhelfer |
| `api/shared/shop_pricing.py`, `api/shop-articles/**` | neu/ändern | identische Preis-/Einheitenlogik in Katalog und serverseitigem Checkout |
| `api/shop-account/**` | neu | Kunden- und Personalworkflow für Onlinekonten |
| `api/shop-account/__init__.py` | gezielt erweitern | Minimierte Mandatsprojektion, authentifizierte Mandats-/Druckabrufe, beim Antrag dokumentierte Zahler-Momentaufnahme |
| `api/auth-register/**`, `auth-login/**`, `auth-verify/**`, `auth-profile/**`, `auth-reset/**` | ändern | sichere Registrierungs-/Token-/Verifikations-/Kontoübergänge |
| `api/shop-order/**`, `shop-admin/**`, `shop-freigabe/**`, `shop-favorites/**` | ändern | Einkaufsrecht, Adminschutz, Artikel- und Favoritenregression |
| `api/shop-setup/**` | ändern | versionierte, idempotente und geschützte Schemaerweiterung samt Nummernregister/Alternativschlüssel |
| `api/lunch-order/**` | gezielt prüfen/ändern | gemeinsame Tokenkonfiguration ohne Änderung der Mittagessen-Berechtigung |
| `static-site/shop.html`, `static-site/css/shop.css` | ändern/neu | kompakte Mockup-Shopbedienung, Preisangaben, Druck und Checkout-Meldungen |
| `static-site/mein-konto.html`, `static-site/js/vendor/JsBarcode.all.min.js`, `static-site/js/vendor/JsBarcode.LICENSE.txt` | ändern/neu | Lastschriftprozess, lokale Kundenkarte, Widerruf und Löschantrag; bestehender Konto-API-Helfer unverändert wiederverwendet |
| `static-site/shop-konten.html` | neu | gemeinsamer Personalworkflow, Suchliste, Profil, Inline-Freigabe und geprüfte Löschung |
| `static-site/shop-konten.html`, `static-site/mein-konto.html`, `static-site/css/shop-workspace.css` | gezielt ändern | Freigegebene Variante A 1:1: Desktop-Liste links/Detail rechts, drei echte Tabs, Mobile-Liste/Detail-Rückweg, druckbarer Mandatsnachweis; Kundenprofil mit Schapfl-Barcode und eindeutiger Navigation |
| `static-site/shop-freigabe.html`, `static-site/js/shop-freigabe.js`, `static-site/css/shop-workspace.css`, `static-site/shop-images.js` | ändern/neu | gemeinsamer Artikel-/Bildereditor, Entwürfe und explizite Fehler |
| `static-site/kiosk*.html`, `static-site/css/kiosk-base.css`, `tools/build-kiosk-neu.js`, `static-site/js/shop-account-badge.js` | ändern/neu | identische Einstiege und sichtbarer Antrags-/Aufgabenmerker |
| `static-site/cms*.html`, `static-site/cms.js`, `static-site/js/admin-auth.js` | ändern | CMS-Einstiege, Erhalt bisheriger Profil-/Passwortpflege und sichere Personalrequests |
| `static-site/staticwebapp.config.json` | ändern | Route des neuen Konto-Personalbereichs |
| `package.json`, `package-lock.json` | ändern | exakt versionierte lokale Code-128-Bibliothek |
| `tests/test_shop_account.py`, `tests/test_shop_order_validation.py`, `tests/test_shop_freigabe.py`, `tests/test_shop_setup_schema.py`, `tests/test_auth_runtime.py` | neu/erweitern | Offline-API-, Status-, Verschlüsselungs-, Auth-, Schema- und Konflikttests |
| `tests/shop-kundenworkflow.spec.js` | neu | Shop-/Konto-/Kiosk-Flows und vier Viewports |
| `tests/test_shop_account.py`, `tests/shop-kundenworkflow.spec.js` | gezielt erweitern | Staff-Auth und minimierte Payload für Mandatsanzeige/-druck, Basiskonto ohne Mandat, A-Reiter und Handy-Rückkehr, Ausdruck und Funktionserhalt |
| bestehende Shop-/Konto-/CMS-/Kiosk-Tests | gezielt ändern/erweitern | geänderte Shoppflicht und Regression aller unveränderten Funktionen |
| `specs/konto-ohne-bankdaten/spec.md` | ändern | Widerspruch zur nun bestätigten Shop-Lastschriftpflicht auflösen |

Die Dateiänderungsliste wird bei der Implementierung anhand von Test-/DOM-
Prior-art präzisiert. Keine weiteren Seiten werden aus optischen Gründen
umgebaut.

## Teststrategie

- **Unit/API:** `unittest`-artige bestehende Python-Testmuster; Dataverse,
  Mails und Push vollständig ersetzen. Prüfen fehlende Schlüssel,
  Adminauth, ID-Manipulation, Statusübergänge, ETags, Duplikatnummern,
  Wiederholungen und Fehlerantworten.
- **Gezielte Regression:** Konto ohne Bankdaten, Profil, Login/Reset,
  Bestellhistorie, Shopadmin, Artikelfreigabe, Kiosk, Mittagessen und
  Gerätebestellungen.
- **Playwright:** Shop-Kacheln und bestätigte Mengenbedienung, Checkout-
  Sperre/Erlaubnis, Kioskmerker, CMS-/Kiosk-Artikelfreigabe, Kontoaktionen,
  Kundenkarte, mobile Tastatur-/Touch-/Fokuszustände und vier Zielansichten.
- **Sicherheit:** Unauthentisierte GET/POST/PATCH/DELETE-Requests müssen
  vor Dataverse-Zugriff scheitern; Testfälle enthalten keine Live-Endpunkte.
- **Rollout:** kein Deployment, keine Remoteänderung, kein `shop-setup`-
  Aufruf. Ausstehende Gates werden in Spec und Resultat benannt.

## Risiken und Gegenmaßnahmen

| Risiko | Auswirkung | Gegenmaßnahme |
|---|---|---|
| TEST/dev und PROD/main teilen Dataverse | Testdaten oder Setup könnten Produktion verändern | Nur isolierte Fixtures/HTTP-Mocks; keinen Schreibrequest ausführen |
| Unbestätigte SEPA-/Gläubiger-/Speichertexte | Rechtlich unzulässiger Antrag | Request-Funktion bei fehlender freigegebener Konfiguration geschlossen halten |
| Schapfl-Nummer doppelt oder parallel vergeben | Falsche Zuordnung/Kundenabbuchung | Eindeutige Datenbankzuordnung, Versionsprüfung und Konflikttest |
| Fehlender/neuer JWT-/IBAN-Schlüssel | Anmeldung oder sicherer Antrag nicht möglich | Fail-closed; Setup/Deploy erst nach separater Konfigurationsfreigabe |
| Admin-API bisher teilweise offen | Bestellungen/Kundendaten öffentlich veränderbar | GET und mutationsabhängige Adminpfade verpflichtend serverseitig absichern |
| Umfangreiche Inline-Shoplogik | Regression in Bestellen/Historie/Favoriten | Funktionsmapping zuerst; kleine gezielte UI-Änderungen und Regression |
| Externe Mailantwort unklar | Doppelte Kundennachricht möglich | Status `unklar`, automatische Wiederholung stoppen, Personalprüfung verlangen |
| Große UI-Vereinheitlichung | Verlust bestehender Funktion oder unbedienbare Viewports | Mockup-Freigabe nutzen, vier echte Viewports und Funktion-für-Funktion-Abnahme |

## Umsetzung und Rollout

Implementierung ausschließlich im aktuellen Branch `dev`, ohne Push oder
Merge. Tests dürfen keine echte Kundendatenquelle, E-Mail, Push oder
Dataverse-Mutation ansprechen. Die Änderung an `shop-setup` wird nur durch
Mocks geprüft und nicht ausgeführt. Vor Produktivnutzung sind alle in der
Spec genannten Rechts-, Betriebs-, Bestands- und Migrationsgates getrennt
abzunehmen.

### Technische Bereitschaft ist ein eigenes Gate

- Erforderlich sind `SHOP_JWT_SECRET` (mindestens 32 Bytes), `CMS_AUTH_TOKEN`,
  `IBAN_ENCRYPTION_KEY` sowie die freigegebenen Werte
  `SHOP_SEPA_MANDATE_VERSION`, `SHOP_SEPA_CREDITOR_ID`,
  `SHOP_SEPA_CREDITOR_NAME`, `SHOP_SEPA_CREDITOR_ADDRESS` und
  `SHOP_SEPA_MANDATE_TEXT`. Kein Wert wird im Repository vorgegeben.
- Vor Aktivierung muss Dataverse optimistische Parallelitätskontrolle für
  Kunden unterstützen und ETags liefern. Änderungen und Checkout benötigen
  diese Versionskennung.
- Der Alternativschlüssel des Schapfl-Nummernregisters muss tatsächlich
  `EntityKeyIndexStatus = Active` melden. Angelegter, noch ausstehender oder
  fehlgeschlagener Index ist nicht bereit. Jede einzelne Setup-Antwort prüfen,
  nicht nur das übergeordnete `success`-Feld.
- Der Checkout benötigt Dataverse-Changesets mit atomarem bedingtem
  Kunden-PATCH und Bestell-POST. Die Offline-MIME-/Konflikttests ersetzen
  keine ausdrücklich freigegebene Dataverse-Interoperabilitätsabnahme.
- Registrierungs-/Reset-/Verifikationslinks enthalten keine E-Mail-Adresse.
  Bereits versendete alte Links bleiben gültig, soweit Kontostatus,
  Ablaufzeit und Token dies erlauben.

### Korrektur: Antrag übermitteln und Ergebnis bestätigen

- `api/shop-account/__init__.py`: Fehlende IBAN-Verschlüsselung weiterhin
  geschlossen behandeln, aber die fehlende sichere Speicherung verständlich
  benennen. Keine Abschwächung oder Ersatzspeicherung.
- `static-site/mein-konto.html`: Bestätigte Übermittlung über die bestehende
  Kontomeldung anzeigen, fokussieren und ins Sichtfeld scrollen. Ein Fehler
  beim anschließenden Statusabruf darf den bestätigten Antrag nicht als
  fehlgeschlagene Übermittlung darstellen.
- Bestehende Profilübernahme, Zustimmung, Idempotenz, Bankdatenbereinigung
  nach Erfolg und Personalprüfung bleiben unverändert.
- `tests/test_shop_account.py` und `tests/shop-kundenworkflow.spec.js`:
  fehlende Schlüsselkonfiguration, erfolgreiche Übermittlung, Erhalt bei
  Antragsfehlern und getrennte Behandlung eines Statusladefehlers prüfen;
  Browserprüfung auf allen vier Zielansichten (TC-F4-06..08).
- Betriebsfehler in TEST: Der bereits in PROD und der bisherigen Shop-App
  identisch vorhandene Schlüssel wird ohne Rotation in TEST ergänzt.
  Keine sonstigen App-Einstellungen ändern, keine echten Kundenanträge
  als Schreibtest übermitteln und keinen Schlüssel im Repository ablegen.

### Korrektur: volle Breite und separater Einstellungsdialog

- `shop-workspace.css`: Die feste 860-px-Begrenzung samt automatischer
  Zentrierung an der Quelle entfernen. `shop-konten.html` nutzt den gesamten
  verfügbaren Inhaltsbereich mit flexibler Höhe; Kundenliste und Detail
  scrollen innerhalb ihrer Spalten. Keine festen Mindesthöhen oder leeren
  Rasterzeilen nach dem Entfernen der Einstellungsgruppe.
- Die bisherige Lastschrift-Einstellungsgruppe vollständig in einen nativen
  `dialog` mit den vorhandenen `modal-head`-/`modal-body`-/`modal-foot`-
  Komponenten verschieben. Ein Lucide-Zahnrad in der Werkzeugleiste öffnet
  ihn. Kein neues visuelles Dialogsystem.
- Die existierenden Feld-IDs, Prüfungen, Standardtext und authentifizierten
  Lade-/Speicherendpunkte erhalten. Beim Öffnen gespeicherte Werte laden;
  bis dahin keine Bearbeitung. Bei Ladefehlern sichtbare Wiederholungsaktion.
  Abbrechen/Schließen/Escape setzen den Dialogentwurf zurück, niemals
  Kundenauswahl oder Profilentwurf. Beim Speichern gegen Doppelausführung
  und Schließen sperren; Erfolg und Fehler bleiben im Dialog sichtbar.
- `shop-kundenworkflow.spec.js`: zuerst die falsche 860-px-Begrenzung mit
  tatsächlicher Breitenmessung reproduzieren. Danach Breite in allen Reitern,
  Dialogablauf, Save-/Load-Fehler, Abbrechen, Fokus und sichtbare Footeraktionen
  auf allen vier Zielansichten prüfen (TC-F5-13..16).
- `docs/ui-designstandard.md` hält die ausdrücklich projektweit bestätigte
  Vorgabe gegen zentrierte, schmale Seiten fest. Keine fachliche Funktion
  entfällt und es erfolgen keine echten Datenänderungen oder Veröffentlichung.

### Lokal gebündelter Barcode

Code 128 wird mit **JsBarcode 3.12.3 (MIT)** ausschließlich im Browser
erzeugt. Paketquelle: <https://www.npmjs.com/package/jsbarcode/v/3.12.3>,
Upstream: <https://github.com/lindell/JsBarcode>. Das Paket ist exakt in
`package.json`/Lockfile fixiert. Der unveränderte Browser-Build und die
ursprüngliche MIT-Lizenz liegen gemeinsam unter `static-site/js/vendor`.
Es gibt keinen externen Barcode-Request und keinen Upload der Kundennummer.

Bei einer ausdrücklich beschlossenen Aktualisierung nach Paket-Restore:

```powershell
Copy-Item node_modules\jsbarcode\dist\JsBarcode.all.min.js static-site\js\vendor\JsBarcode.all.min.js
Copy-Item node_modules\jsbarcode\MIT-LICENSE.txt static-site\js\vendor\JsBarcode.LICENSE.txt
```

Die vorhandene ZXing-Bibliothek bleibt Scanner/Leser. Ihr gebündelter Writer
unterstützt hier Code 128 nicht (`No encoder available for format: 4`).
Der Browsertest decodiert deshalb den mit JsBarcode erzeugten Barcode wieder
mit ZXing und vergleicht den vollständigen Text einschließlich führender Nullen.
