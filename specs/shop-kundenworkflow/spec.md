# Shop, Artikelfreigabe und Kundenkonto — Produktionsspezifikation

> **Feature-ID:** SHOP-KUNDENWORKFLOW  
> **Status:** Zur Implementierung freigegeben; Produktivfreigabe bleibt gesperrt,
> bis die benannten Rechts-, Betriebs- und Umstellungsgates erfüllt sind.  
> **Scope-Freigabe:** Nutzerbestätigung „alles“ auf „Gesamtes Mockup: Shop,
> CMS/Kiosk-Artikelfreigabe und Konto-/Lastschrift-/Löschprozess“.

## Überblick und Ziel

Das freigegebene lokale Mockup wird in den bestehenden Azure-Static-Web-App-
Shop, die Artikelfreigabe in CMS/Kiosk und Mein Konto/Onlinekonten übertragen.
Die bestehende Anwendung und ihre Funktionen sind die Quelle für Verhalten,
die Mockup-Spezifikation und der verbindliche UI-Designstandard die Zielgestalt.
Es ist keine Erlaubnis, vorhandene fachliche Eigenschaften oder Funktionen
stillschweigend zu streichen.

Der Nutzer bestätigte folgende Produktregel bereits ausdrücklich: Shopkäufe
und Einkäufe auf Kundenkonto setzen ein vom Personal freigegebenes
Lastschriftverfahren voraus; die Regel gilt sofort auch für bisherige Konten.
Eine E-Mail-Bestätigung, ein aktives Konto, ein gespeichertes Mandat,
Personalprüfung und eine eindeutige Schapfl-Kundennummer sind voneinander
getrennte Voraussetzungen. Eine Prüfung der Berechtigung findet serverseitig
bei jeder Bestellung statt, nicht nur beim Anmelden oder im Browser.

Das Klickmodell und seine ausführliche Funktionsmatrix liegen in den
sessiongebundenen Mockup-Artefakten `shop-neuentwurf/mockup.html`,
`shop-neuentwurf/spec.md`, `shop-neuentwurf/plan.md` und
`shop-neuentwurf/abnahme.md`. Die produktive Übertragung muss jede bestehende
Funktion zuordnen und erhalten; insbesondere bleiben Mittagessen, unabhängige
Abholungen, Gerätebestellungen und die pausierte Fleischvorbestellung außerhalb
der neuen Lastschriftpflicht.

## Ziele

- Kompakte, responsive Dorfladen-Shopoberfläche entsprechend dem Mockup,
  einschließlich Sortiment, Kategorien, Suche, Favoriten, Listen-/Rasteransicht,
  Mengen, Warenkorb, Abholung und aller vorhandenen Bestell-/Historienaktionen.
- Dieselbe Artikelpflege und Freigabe aus CMS und Kiosk, mit bestätigtem
  Speichern, Gruppen-/Sammelauswahl, Tagesregeln und Bildpflege.
- Lastschrift-Antrag, Prüfung, Freigabe/Ablehnung, Widerruf, Kundenkarte,
  Kontoverwaltung und sichere Löschung im abgestimmten Umfang.
- Serverseitige fail-closed Berechtigungsprüfung, atomare/idempotente Vorgänge,
  keine Übermittlung oder Protokollierung unverschlüsselter Bankdaten.
- Erhalt aller bestehenden, nicht ausdrücklich geänderten Einkaufswege.

## Nicht-Ziele

- Keine automatische Schapfl-Anlage, -Änderung oder -Sperre; Personal erledigt
  dies manuell und bestätigt den tatsächlichen Abgleich im Kiosk.
- Keine Einzelnutzer-Personalkonten, kein neues Berechtigungsmodell für andere
  CMS-/Kiosk-Bereiche und kein automatischer Push mit Personendaten.
- Keine Bankeinzüge, SEPA-Dateien, Kassenabrechnung oder Behauptung, eine
  Freigabe sei ein Zahlungsnachweis.
- Keine echte Bestellung, E-Mail, Kunden-, Mandats-, Artikel- oder
  Dataverse-Änderung während lokaler Entwicklung/Prüfung.
- Kein Push, Merge, Deploy, Ändern von Azure-App-Einstellungen oder Ausführen
  einer Dataverse-Schemamigration in diesem Auftrag.
- Keine Umstellung der Mittagessen- oder unabhängigen Abholbestellungen auf
  Lastschrift.

## Abgestimmte fachliche Regeln

1. **Einkaufsrecht:** Nur aktives Konto + bestätigte E-Mail + freigegebenes,
   nicht widerrufenes Mandat + bestätigte Personalfreigabe + eindeutige
   Schapfl-Nummer erlauben einen Shopkauf. Die API liest dafür bei jeder
   Bestellung den aktuellen Kundendatensatz. Weder altes JWT noch gespeicherter
   Browserstatus gewähren ein Recht.
2. **Altbestand:** Es gibt keinen automatischen Bestandsschutz. Vorhandene
   Mandate gelten für diese neue Einkaufsfreigabe als ungeprüft, bis das
   Personal die Zuordnung geprüft und bestätigt hat. Kein bestehender Datensatz
   wird im Implementierungs- oder Testsauf ohne gesonderte Migration verändert.
3. **Basiskonto:** Konto ohne Bankdaten bleibt für eigenes Konto und bisherige
   Nicht-Shop-Wege möglich. Shopkäufe ohne freigegebene Lastschrift, auch „bar
   bei Abholung“, sind serverseitig gesperrt. Die ältere Gegenregel in
   [konto-ohne-bankdaten](../konto-ohne-bankdaten/spec.md) ist für Shopkäufe
   durch diese Freigabe abgelöst; Registrierung/Bestellhistorie bleiben.
4. **Antrag und Freigabe:** Neue und bestehende Konten können beantragen.
   Antrag vor E-Mail-Bestätigung ist möglich; Freigabe nicht. Personal legt den
   Kunden in Schapfl an bzw. gleicht ihn ab, trägt die Nummer unverändert als
   Text ein und bestätigt den manuellen Vorgang. Eine bereits vergebene Nummer
   darf nicht einer zweiten Person zugeordnet werden, auch nicht bei
   konkurrierenden Freigaben.
5. **Nachrichten:** Eingang, E-Mail-Verifikation, Freigabe/Ablehnung,
   Widerruf und Löschung bleiben unterscheidbare Ereignisse. Eine
   Freigabemail nennt die Schapfl-Nummer, niemals IBAN. Fehlversand rollt eine
   gespeicherte Freigabe nicht zurück. Fachliche API-Wiederholungen sind
   idempotent; bei unklarem Zustellstatus erfolgt kein automatischer Neuversand,
   sondern eine sichtbare Prüfung vor einem manuellen Retry. Exakt-einmalige
   Zustellung durch einen externen Maildienst wird nicht behauptet.
6. **Widerruf:** Sperrt neue Shopkäufe sofort. Basiskonto, Mittagessen und
   unabhängige Bestellungen bleiben. Das Personal erhält eine offene manuelle
   Schapfl-Sperraufgabe. Erneute Teilnahme erfordert einen neuen Antrag und
   eine erneute Personalprüfung.
7. **Löschung:** Kunden- und Personalweg sperren Anmeldung, Einkauf, Karte,
   Verifikations-/Resetzeichen und ausstehende Berechtigungen sofort.
   Bestellungen werden nicht still storniert. Erst nach dokumentierter
   Forderungs-/Aufbewahrungsklärung löscht bzw. anonymisiert Personal nur die
   Daten, die gelöscht werden dürfen. Aufbewahrungspflichtige Belege bleiben
   zweckgebunden. Alte direkte CMS-/API-Löschwege dürfen den Ablauf nicht
   umgehen.
8. **Schutz:** Personenbezogene Admin-Lese-/Schreibwege sind serverseitig
   authentifiziert. Fehlende Geheimnisse/Konfiguration sperren statt
   durchzulassen. Bankdaten liegen ausschließlich verschlüsselt; es gibt
   keinen Base64-/Klartext-Fallback. Logs, URL, E-Mail und Bestellpositionen
   enthalten keine IBAN und keine unmaskierten Bankdaten.
9. **Datenbestand:** TEST/dev und PROD/main können denselben Dataverse-Bestand
   verwenden. TEST-Code, getrennte SWA-Auslieferung oder lokale Fixtures sind
   keine Datenisolation. Alle Tests mocken Dataverse und Mail. Keine
   Live-Schreibprobe.

## Anforderungen und Testfälle

### F1: Funktionserhalt und Mockup-Zielbild

Die produktiven Shop-/Konto-/Freigabeseiten folgen dem gemeinsamen
Dorfladen-Designschema und dem verbindlichen UI-Standard. Bestehende
Funktionen erhalten vor Implementierung eine Vorher/Nachher-Zuordnung.
Mobile, iPad, Desktop und Hochformat-Ladentablet werden geprüft.

- **TC-F1-01:** Jede bestehende Shop-, Warenkorb-, Bestellhistorien-,
  Kundenkonto- und Artikelfreigabefunktion ist einer UI/API-Stelle zugeordnet.
- **TC-F1-02:** Alle vier Zielansichten ohne Dokumentüberlauf,
  abgeschnittene Pflichttexte oder unbedienbare Kontrollen; Touchziele
  mindestens 44 px.
- **TC-F1-03:** Hell-/Dunkelmodus, Tastatur, Fokus, Dialogschließen,
  Lade-/Fehler-/Leerzustände und Screenreader-Beschriftungen geprüft.
- **TC-F1-04:** Fleisch bleibt pausiert; Mittagessen, Gerätebestellungen und
  unabhängige Abholungen ändern ihr Einkaufs-/Zahlungsverhalten nicht.
- **TC-F1-05:** Druck-/Kommissionieransicht enthält keine Shopbedienung und
  bleibt als vorhandene Funktion nutzbar.

### F2: Shop und Warenkorb

Alle vorhandenen Such-, Kategorie-, Bild-, Favoriten-, Sortier-,
Listen-/Raster-, Preis-/Grundpreis-, Gewichts-/Stück-, Warenkorb-,
Abholslot-, Bestell-, Wiederbestell-, Nachrichten-, Storno- und Historienwege
bleiben erreichbar und fachlich gleich, soweit F3 keine neue Sperre vorschreibt.
Clientwerte für Preise, Gesamtbetrag, Verfügbarkeit und Einkaufsrecht sind
nicht vertrauenswürdig; der Server prüft Bestellpositionen und Gesamtbetrag
gegen den aktuellen bestellbaren Katalog und die Freigabe.

- **TC-F2-01:** Bestehende Shop-E2E-Fälle für Suche, Kategorien, Favoriten,
  Bilder, Raster/Liste, Einheiten, Warenkorb, Slots und Mindestbestellwert
  bestehen weiter.
- **TC-F2-02:** manipulierte Preise, unbekannte/gesperrte/abgelaufene Artikel,
  fehlerhafte Mengen und Tages-/Slotkonflikte werden serverseitig abgelehnt.
- **TC-F2-03:** Serverwert für Summe und gespeicherte Positionen basiert auf
  verifizierten Artikelstammdaten; Clientpreis erzeugt keinen Rabatt.
- **TC-F2-04:** Checkout und Historienaktionen bleiben auf vier Ansichten
  erreichbar; Fehler lassen Warenkorb und Formulareingaben erhalten.

### F3: Durchgängige Lastschrift-Einkaufsberechtigung

Registrierung ohne Bankdaten bleibt möglich, erzeugt aber kein Mandat und
ermöglicht keinen Shopkauf. Eine Shopbestellung setzt den jeweils aktuellen
serverseitigen Status und eine bestätigte E-Mail voraus. Die Anwendung gibt
keine Berechtigung aus einem JWT-Claim, lokalen Speicher oder clientseitiger
IBAN-Prüfung frei.

- **TC-F3-01:** neues Basiskonto ohne IBAN kann sich anmelden und eigene
  zulässige Daten einsehen; POST `shop-order` wird abgewiesen.
- **TC-F3-02:** bestehendes Konto mit altem JWT/alter aktiver IBAN ohne neue
  Personalprüfung kann keinen Shopkauf ausführen.
- **TC-F3-03:** E-Mail unbestätigt, Konto inaktiv, Antrag ausstehend,
  abgelehnt, widerrufen, Löschung beantragt oder Schapfl-Nummer fehlend:
  jede Shopbestellung wird serverseitig abgewiesen.
- **TC-F3-04:** frisches aktives, verifiziertes und freigegebenes Konto mit
  eindeutiger Schapfl-Nummer kann eine gültige Bestellung absenden.
- **TC-F3-05:** Widerruf direkt vor oder parallel zum Checkout blockiert die
  Bestellung; ein zwischengespeicherter Shop-/JWT-Zustand kann dies nicht
  überstimmen.
- **TC-F3-06:** Mittagessen-, Gerätebestellungs- und unabhängige
  Abhol-API-Tests zeigen unveränderte Berechtigung.

### F4: Antrag und sichere Speicherung

Für einen Lastschriftantrag werden bestehende Profilangaben,
Kontoinhaber, Bankverbindung und die ausdrücklich bestätigte, versionierte
Mandatserklärung geprüft. Kein bestehendes Mandat wird durch bloß vorhandene
Bankdaten oder Registrierung als genehmigt betrachtet. Bankdaten müssen mit
konfiguriertem starken Verschlüsselungsschlüssel geschützt werden; fehlt der
Schlüssel, werden Antrag und sichere Speicherung abgelehnt. Kein Fallback.

- **TC-F4-01:** Neuantrag und Antrag aus bestehendem Basiskonto erzeugen
  getrennte ausstehende Antragsdaten, nicht `active`/Einkaufsfreigabe.
- **TC-F4-02:** fehlende Adresse/Telefon, ungültige IBAN, fehlende
  Zustimmung/Textversion oder unvollständiges Profil werden abgelehnt;
  Formulareingaben bleiben erhalten.
- **TC-F4-03:** gleiche idempotente Wiederholung erzeugt keine zweite offene
  Anfrage; konkurrierende unterschiedliche Mandatsänderungen schlagen mit
  verständlichem Konflikt fehl.
- **TC-F4-04:** DB-Wert ist verschlüsselt, Entschlüsselung mit ungültigem/
  fehlendem Schlüssel schlägt geschlossen fehl; Logs, Antworten und Mail
  enthalten keine IBAN.
- **TC-F4-05:** HTML/JS enthält keinen Mandatstext, Gläubigerwert oder
  Freigabe-Default, der ungeprüft Rechtswirksamkeit suggeriert. Nicht
  freigegebene Rechtstextversion deaktiviert den Antrag sichtbar.
- **TC-F4-06:** Erst nach bestätigter Speicherung erscheint eine sichtbare,
  fokussierte Erfolgsmeldung „Ihr Antrag wurde erfolgreich übermittelt“.
  Das Formular wird geschlossen, die IBAN und Zustimmung werden geleert,
  der Antrag bleibt bis zur Personalentscheidung ausstehend.
- **TC-F4-07:** Fehlt die sichere Bankdatenspeicherung, erklärt die Antwort
  das technische Hindernis und verweist an den Dorfladen. Es wird nichts
  gespeichert; Eingaben bleiben erhalten und es erscheint keine Erfolgsmeldung.
- **TC-F4-08:** Schlägt nur das Nachladen des Kontostatus nach bestätigtem
  Antrag fehl, bleibt die erfolgreiche Übermittlung ausdrücklich erkennbar.
  Die Meldung erklärt das Ladeproblem und fordert nicht zu einem zweiten Antrag auf.

### F5: Kiosk-Onlinekonten, Freigabe und Schapfl

CMS und Kiosk zeigen dieselbe geschützte Onlinekontenwarteschlange und
Kundenverwaltung. Bestehende gemeinsame Personalsitzung bleibt, wird aber
serverseitig geprüft. Der Merker zeigt Zahl neuer Anträge; Ladefehler zeigen
keine falsche Null. Personal bestätigt die tatsächliche Schapfl-Anlage/
Zuordnung und tippt die Nummer als Text.

Die Onlinekontenverwaltung folgt dem vom Nutzer ausdrücklich gewählten
Mockup **A: Klar getrennte Reiter**. Am Desktop bleibt die Kundenliste links
sichtbar, das rechts daneben gewählte Konto bietet die Reiter „Kundendaten“,
„Mandat & Freigabe“ und „Verlauf“. Auf dem Handy ist zuerst die Kundenliste
sichtbar; beim Öffnen erscheint eine eigene Kontoseite mit einer erreichbaren
Aktion „Zurück zur Kundenliste“. Die Auswahl entfernt oder vereinfacht keine
bestehende Kontoaktion; jede Aktion erhält in einer passenden Registerkarte
eine weiterhin auffindbare, beschriftete Stelle.

Die Onlinekontenverwaltung nutzt die volle verfügbare Inhaltsbreite und -höhe
mit den kleinen Außenabständen des gemeinsamen Arbeitsrahmens und passt sich
Fenstergrößenänderungen dynamisch an. Keine feste maximale Seitenbreite,
automatische horizontale Zentrierung oder leere Mindesthöhen-Zeilen;
Kundenliste und Kontodetail teilen sich den verfügbaren Raum und scrollen
innerhalb ihrer Spalten. Die Handy-Navigation und sämtliche Kontoaktionen
bleiben unverändert.

Die selten benötigten Lastschrift-Einstellungen stehen nicht als dauerhafte
Zeile über der Kundenbearbeitung. Ein beschrifteter Zahnrad-Button öffnet
einen eigenen modalen Einstellungsdialog im gemeinsamen Design. Gläubiger-ID,
Name, Anschrift, vollständiger Mandatstext, Standardtext, Verfügbarkeitsstatus
und Versionshinweis bleiben darin erhalten. Nur „Speichern“ schreibt Daten;
Schließen, Abbrechen und Escape verwerfen ungespeicherte Dialogeingaben.
Erfolg und Fehler werden im Dialog sichtbar gemeldet, Fehler erhalten die
Eingaben. Während des Speicherns bleibt der Dialog geöffnet und gesperrt.

Im Mandatsbereich zeigt Personal den zum Antrag gespeicherten Mandatstext,
Textversion, Gläubigerdaten, Referenz, Zustimmungszeit und Status, nicht
nachträglich den aktuellen Einstellungswert. Ein ausdrücklich angeforderter
Personal-Nachweis darf die entschlüsselte IBAN für Druck bzw. „Als PDF
speichern“ anzeigen. Listen und normale Kontoansicht geben sie nur maskiert
aus. Die Druckfassung bezeichnet die Zustimmung korrekt als online erfasst
und erfindet keine handschriftliche Unterschrift. Fehlt bei Altbeständen ein
damals erfasster Wert, wird „nicht dokumentiert“ ausgegeben statt den heutigen
Profil- oder Gläubigerwert als historischen Beleg einzusetzen. Dieses UI
behauptet nicht eigenständig eine Rechtswirksamkeit.

Der Filter „Alle Kunden“ enthält auch Basiskonten ohne Lastschriftantrag.
Diese Konten zeigen Status und bearbeitbare Stammdaten in denselben Reitern;
der Mandatsreiter erklärt „Noch kein Lastschriftantrag vorhanden“ und bietet
weder einen erfundenen Mandatsnachweis noch eine Druckaktion an. „Neue
Anträge“ bleibt auf Konten mit offenen Vorgängen beschränkt.

- **TC-F5-01:** Antrag erhöht Merker und erscheint trotz unbestätigter
  E-Mail als nicht freigabefähig; erfolgreiche Entscheidung aktualisiert ihn.
- **TC-F5-02:** nicht angemeldete, fehlende, falsche oder abgelaufene
  Personalsitzung kann keine Onlinekonten lesen, ändern, freigeben, ablehnen
  oder löschen; keine Mutation vor Authprüfung.
- **TC-F5-03:** E-Mail nicht verifiziert, Mandat nicht beantragt, manuelle
  Schapfl-Bestätigung fehlt oder Nummer fehlt/dupliziert: Freigabe abgelehnt.
- **TC-F5-04:** `00012345` bleibt exakt als String in Datenbank,
  Anzeige, Bestätigungsmail und Code-128 erhalten.
- **TC-F5-05:** zwei parallele Freigaben mit gleicher Nummer können höchstens
  eine Zuordnung speichern; Parallelbearbeitung mit veraltetem ETag erzeugt
  Konflikt statt stiller Überschreibung.
- **TC-F5-06:** CMS-/Kiosk-Wechsel verwenden denselben Serverzustand und
  zeigen Lade-/Speicherfehler offen; Stammkunden-/Mittagstischpflege bleibt
  unverändert.
- **TC-F5-07:** Variante A entspricht funktional und strukturell dem
  freigegebenen Mockup: drei echte, zugängliche Tabs; am Desktop Liste links
  und Kontodetail rechts, kein Formularblock unter der Liste. Suche, Filter,
  Auswahl, Status und alle bisherigen Kontofunktionen bleiben erhalten.
- **TC-F5-08:** Bei 375 px erscheint eine eigene Kontoseite ohne gleichzeitig
  sichtbare Kundenliste. „Zurück zur Kundenliste“ stellt Suche, Filter,
  Scrollposition und Kundenauswahl wieder her; 768, 1280 und 686 px bleiben
  im zweispaltigen Aufbau bedienbar.
- **TC-F5-08a:** „Alle Kunden“ enthält Basiskonten ohne Mandat. Deren
  Stammdaten sind weiterhin bearbeitbar; im Mandatsreiter steht klar, dass
  noch kein Antrag vorliegt, und es gibt keinen Mandatsausdruck. Der Filter
  „Neue Anträge“ nimmt ein solches Basiskonto ohne offenen Vorgang nicht auf.
- **TC-F5-09:** Die normale Personalliste und Kontodetailantwort enthalten
  höchstens eine maskierte IBAN, nie verschlüsselte IBAN-Rohwerte oder das
  vollständige rohe Mandats-JSON. Die vollständige IBAN wird nur über den
  geschützten, explizit ausgelösten Druckabruf an eine berechtigte
  Personalsitzung ausgegeben; unberechtigte Requests scheitern vor dem
  Kundendatenzugriff.
- **TC-F5-10:** Die Druckvorschau/PDF enthält ausschließlich die beim Antrag
  gespeicherten Mandats- und Zahlerdaten, Referenz, Textversion, Status,
  Erteilungszeitpunkt, vollständige IBAN und bestätigten Wortlaut. Alte
  Datensätze ohne historische Momentaufnahme kennzeichnen fehlende Angaben
  ausdrücklich; das heutige Profil oder aktuelle SEPA-Einstellungen werden
  nicht als damals bestätigte Daten ausgegeben. Kein Ausdruck behauptet eine
  handschriftliche Unterschrift.
- **TC-F5-11:** Bestehende Profiländerung, Kontoaktivierung/-sperre,
  Passwort-Reset, Antrag, Freigabe, begründete Ablehnung, Mailstatus/-retry,
  manuelle Schapfl-Sperre, Löschprüfung/-abschluss und Vorgangsverlauf sind
  über die drei Tabs erreichbar und ihre bisherigen Guards und
  Fehlerbehandlungen bleiben wirksam.
- **TC-F5-12:** Im Kundenkonto-Profil wird eine vorhandene Schapfl-Nummer
  direkt als lokal erzeugter Code-128-Barcode samt Nummer gezeigt, auch wenn
  der Shopzugang aktuell gesperrt ist; die Statusmeldung macht klar, dass dies
  keine Einkaufsfreigabe bedeutet. Unnötige doppelte Profil-/Abmeldeaktionen
  und der Shop-Link im Kontofuß entfallen; der Anmeldeweg für ausgeloggte
  Nutzer bleibt erreichbar.
- **TC-F5-13:** Bei 375, 768, 1280 und 686 CSS-px füllen Kontoinhalt und
  Kunden-/Detailaufteilung die verfügbare Breite und Höhe des Inhaltsbereichs
  bis auf höchstens 1 px Rundungsabweichung. Das gilt nach Kundenauswahl, in
  allen drei Reitern und nach Fenstergrößenänderungen. Keine breiten
  zentrierten Außenränder oder Dokumentüberläufe; lange Kundenlisten und
  Kontodetails bleiben in ihren Spalten vollständig scrollbar. Die mobile
  Liste-/Detailnavigation bleibt erhalten.
- **TC-F5-14:** Lastschrift-Einstellungen belegen im normalen Arbeitsbereich
  keine eigene Zeile. Der zugänglich benannte Zahnrad-Button öffnet einen
  modal benannten Dialog; alle bisherigen Felder, Standardtext, Status,
  Versionshinweis und die ausdrückliche Speicheraktion bleiben vorhanden.
  Schließen/X, Abbrechen und Escape schreiben nichts, verwerfen Entwürfe
  und geben den Fokus an den Auslöser zurück. Kundenauswahl und Reiter bleiben.
- **TC-F5-15:** Nach bestätigtem Speichern erscheint die Erfolgsmeldung im
  Dialog. Bei Speicherfehlern bleiben Dialog und Eingaben erhalten; beim
  Wiederöffnen wird der gespeicherte Stand geladen. Fehlgeschlagenes Laden
  sperrt die Bearbeitung und bietet „Erneut laden“. Kein automatisches
  Öffnen und kein Speichern ohne vollständiges Laden.
- **TC-F5-16:** Der Einstellungsdialog passt in alle vier Zielansichten,
  einschließlich Touchbedienung, Tastaturfokus und Escape. Nur sein Inhalt
  scrollt; die Schließen-/Speicheraktionen bleiben im sichtbaren Fenster.
  Der gesperrte Hintergrund erhält weder Eingaben noch Seitenüberlauf.

### F6: Freigabemail und Kundenkarte

Freigabe und ausstehender Mailversand sind getrennte, nachvollziehbare
Zustände. Kunden sehen ihre aktuelle Einkaufsberechtigung und können die
Schapfl-Nummer als lokalen Code 128 anzeigen, sofern sie aktuell freigegeben
und verifiziert sind. Kein fremder Barcode-Dienst erhält Kennungen.

- **TC-F6-01:** erfolgreiche Freigabe speichert Nummer und einen
  wiederholungsfesten Mailauftrag.
- **TC-F6-02:** bestätigter Mailfehler bleibt sichtbar und wiederholbar;
  Freigabe bleibt bestehen. Ein unklarer Provider-Ausgang wird nicht
  automatisch wiederholt, sondern vor manueller Wiederholung zur Prüfung
  angezeigt.
- **TC-F6-03:** ausstehendes, unbestätigtes, widerrufenes, gesperrtes oder
  gelöschtes Konto zeigt keine aktive Karte.
- **TC-F6-04:** Kundenkarte zeigt dieselbe Nummer mit führenden Nullen und
  keinerlei Bankdaten; kein externer Request enthält die Nummer.

### F7: Widerruf, Löschung und alte Bypass-Wege

Eigener, bestätigter Kundenwiderruf und geprüfte Personalprozesse sperren
unmittelbar. Zugangssperre macht vorhandene Tokens unwirksam. Endgültige
Bereinigung ist erst nach dokumentierter Klärung erlaubt; Historien werden
nicht als Nebeneffekt zerstört. Direkte Alt-DELETE-Wege werden auf den
geprüften Ablauf umgeleitet oder geschlossen.

- **TC-F7-01:** Widerruf verlangt Bestätigung, entzieht Checkout und Karte
  sofort und erzeugt eine manuelle Schapfl-Sperraufgabe.
- **TC-F7-02:** Löschantrag sperrt Login, altes JWT, Verifikation,
  Passwort-Reset, Checkout und Karte sofort; Bestellungen werden nicht
  automatisch storniert.
- **TC-F7-03:** offene Forderung/Aufbewahrungsklärung verhindert endgültige
  Löschung; nach dokumentierter Freigabe sind nur zulässige Daten entfernt/
  anonymisiert, Belege bleiben erhalten.
- **TC-F7-04:** alter Shop-Admin-DELETE und bisheriger CMS-Kunden-DELETE
  löschen kein Kundenkonto direkt und können F7-01..03 nicht umgehen.
- **TC-F7-05:** revoked/deleted/inactive Status wird bei jeder
  Authentisierung, Bestellung, Kundenkarte und Kontoabfrage frisch geprüft.

### F8: Artikelfreigabe und Datenpflege

Die bestehende Artikelfreigabe wird nach Mockup und UI-Standard gestaltet,
in CMS und Kiosk identisch angeboten und bleibt explizit gespeichert.
Stammpreise/Artikelstamm werden nicht durch Freigabeänderungen verändert.

- **TC-F8-01:** Suche, Filter, Gruppen, Einzel-/Sammelauswahl und alle
  Artikel bleiben erreichbar; CMS/Kiosk zeigen dieselben gespeicherten Werte.
- **TC-F8-02:** Aktiv, Nur-kurz, Gültig-bis, Mo-Sa, Barcode/EDEKA/Name/Preis,
  Bild-Vorschau/Upload/Paste/Drop/Löschen und Abbruch bleiben erhalten.
- **TC-F8-03:** erst explizites Speichern ändert öffentliche Shopansicht;
  Lade-, Gesamt- und Teilspeicherfehler sind korrekt und Entwurf bleibt.
- **TC-F8-04:** private Freigabedaten und mutierende Requests sind
  serverseitig geschützt; GET-/POST-/DELETE-Tests prüfen die Sitzung.

### F9: Serverauthentisierung und Datensicherheit

Alle personenbezogenen und mutierenden Onlinekonto-Endpunkte sind fail-closed
authentifiziert; die bestehende CMS-Personalsitzung wird wiederverwendet.
JWT-Signaturgeheimnisse haben keinen fest codierten Fallback. Token werden
bei Löschung/Sperre durch Datenbankstatus ungültig. Keine PII in technischen
Logs, URLs oder ungeschützten GETs.

- **TC-F9-01:** fehlende/falsche/abgelaufene `X-CMS-Auth` sperrt
  personenbezogene GET/POST/PATCH/DELETE vor Dataverse-Zugriff.
- **TC-F9-02:** fehlendes `SHOP_JWT_SECRET` verhindert Ausgabe/Validierung
  von Kundentokens; es wird kein Default-Geheimnis verwendet.
- **TC-F9-03:** tokenbezogene GETs verwenden ausschließlich Konto-ID aus
  verifiziertem Token; ID-/E-Mail-Manipulation im Body kann kein fremdes Konto
  lesen/ändern.
- **TC-F9-04:** Shop-Admin-Orders, Kundenlisten und Pack-/Scanvorgänge sind
  nicht unauthentisiert öffentlich; Kundenwege für eigene Bestellungen bleiben
  getrennt verfügbar.
- **TC-F9-05:** Dataverse-/Mail-Fehler werden ohne Erfolgsschein, PII oder
  Geheimnisleck protokolliert und gemeldet.
- **TC-F9-06:** `scope=mandate` und `scope=mandate_print` lehnen fehlende,
  falsche und abgelaufene Personalauth vor Dataverse-Zugriff ab; reguläre
  Kunden-/Warteschlangen-GETs enthalten keine vollständige IBAN. Nur der
  ausdrücklich angeforderte Druckabruf liefert sie.

### F10: Datenmigration, UI-Regression und Rollout-Sicherheit

Der Schemastand wird als versionierte, idempotente Migration vorbereitet,
aber in diesem Auftrag nicht gegen Dataverse ausgeführt. TEST und PROD können
gemeinsame Daten nutzen; keine automatisierte Live- oder Testschreibprobe.
Veröffentlichung erfordert separate Nutzerfreigabe.

- **TC-F10-01:** Migration/Setup ist idempotent, prüft erwartete
  Dataverse-Attribute und schlägt bei fehlender Berechtigung klar fehl.
- **TC-F10-02:** kein Test ruft Live-Dataverse, echte Mail, Push oder
  Bestellendpoint auf; alle HTTP-Integrationen sind gemockt.
- **TC-F10-03:** vorhandene Konto-, Profil-, Login-/Reset-, Shop-,
  Bestell-, Kiosk-, CMS-, Mittagessen- und Gerätebestellungstests bleiben grün.
- **TC-F10-04:** Vorher-/Nachher-Mapping und Abnahme für alle vier Zielansichten;
  keine Datenmigration oder Sperrung realer Bestandskunden ohne getrennte
  fachlich/betriebliche Durchführung.

## Daten- und API-Vertrag

- Kundenidentität wird ausschließlich aus verifiziertem `X-Shop-Token` und
  dessen `sub` entnommen; E-Mail aus dem Body ist nie Identifikator.
- Personalzugriff nutzt vorhandene `X-CMS-Auth`-Sitzung; API prüft sie
  unbedingt auf jedem sensiblen Request, unabhängig vom optionalen globalen
  `CMS_AUTH_ENFORCE`.
- Personalwarteschlange und normale Kontodetailansicht verwenden eine
  minimierte Mandatsprojektion: historische Daten stammen ausschließlich aus
  dem gespeicherten Antragssnapshot; IBAN bleibt maskiert. Zwei getrennte,
  geschützte Personal-GETs liefern (a) den Antragssnapshot zum Anzeigen und
  (b) nach ausdrücklichem Druckaufruf den Snapshot samt entschlüsselter IBAN.
  Keine Antwort enthält verschlüsselte Rohwerte oder unselektierte
  Dataverse-Kundendatensätze.
- Der beim Antrag gespeicherte Mandatssnapshot enthält zum Erteilungszeitpunkt
  vorhandene Zahleridentität und Anschrift neben Gläubiger, Wortlaut,
  Textversion, Mandatsreferenz, Erteilungszeitpunkt, Kontoinhaber und
  maskierter IBAN. Fehlende ältere Momentaufnahmen werden nicht aus
  veränderlichen aktuellen Profil- oder Konfigurationswerten rekonstruiert.
- Onlinekonten trennen mindestens Kontostatus, E-Mail-Verifikation,
  Mandatsantrag/-status, Personalfreigabe, Schapfl-Nummer, manuelle Aufgaben,
  Mailausgang und Lösch-/Aufbewahrungsstatus. Mehrere Vorgänge sind
  nachvollziehbar; Änderungen nutzen Dataverse-Version/ETag und eindeutige
  Schapfl-Zuordnung.
- Der aktuelle Zustand und ein begrenzter, versionsgeprüfter Vorgangsverlauf
  liegen am Kundendatensatz (`dl_shopkonto_status`,
  `dl_konto_status`, `dl_schapfl_kundennummer`,
  `dl_shopkonto_prozess_json`, `dl_sepa_textversion`). Die Nummer wird vor
  Freigabe über ein eigenes `dl_shopkundennummer`-Register mit eindeutiger
  Dataverse-Alternativschlüsselspalte reserviert. Wiederholungen derselben
  Zuordnung sind idempotent; eine Nummer, die einem anderen Konto gehört,
  wird konfliktfrei abgewiesen.
- `shop-order` prüft die aktuelle Konto-/Mandats-/Freigabeberechtigung,
  Artikelstatus, Slot/Tagesverfügbarkeit und Preise serverseitig unmittelbar
  vor dem Speichern.
- IBAN-Entschlüsselung erfolgt nur mit `IBAN_ENCRYPTION_KEY`; kein
  Base64-Fallback. E-Mail-/SEPA-Text ist nicht frei erfunden. Ohne freigegebene
  versionierte Rechtstexte und belastbare Gläubigerdaten ist Antragstellung
  gesperrt.
- Dataverse-Tabellen-/Attributmigration wird nicht durch UI-Aufruf oder
  CI-Tests ausgeführt. Das gemeinsame TEST/PROD-Datenziel erfordert separates
  Betriebsfenster und ausdrückliche Migrationfreigabe.

## Vor Produktivfreigabe notwendige Gates

Diese Gates blockieren den Rollout, nicht die Implementierung einer sicheren
Offline-/Mock-Testlösung:

1. Rechts-/Geschäftsfreigabe von SEPA-Mandatstext und Textrevision,
   Gläubigeridentität, akzeptierter elektronischer Erteilungsform,
   Ausdruck/Nachweis, Speicher-/Löschfristen sowie Kundenkommunikation.
2. Betrieb bestätigt Verschlüsselungs-/JWT-/Personal-Auth-Einstellungen und
   die verantwortliche manuelle Schapfl-Anlage/-Sperre.
3. Doppelte/offene Schapflnummern und alte Bestandsmandate werden vor einer
   produktiven Aktivierung nachvollziehbar geprüft; keine stille
   Bestandsmigration.
4. Schemamigration und eingeschränkter TEST-/PROD-Rollout erhalten separate
   Freigaben; gemeinsamer Dataverse-Bestand ist explizit berücksichtigt.
5. Echte Scanner-/E-Mail-/Kunden- und Dataverse-Abnahme durch berechtigtes
   Personal in einem kontrollierten, ausdrücklich freigegebenen Ablauf.

## Klärungsstatus

Keine fachlichen Implementierungsentscheidungen offen. Gesamtumfang,
Voraussetzung der bestätigten E-Mail, exakte Schapfl-Nummer als Text,
sofortiger Widerruf, sofortige Löschsperre, sofortige Einkaufsregel für
Bestandskonten, gemeinsamer Personalzugang und Ausschluss einer automatischen
Schapfl-Schnittstelle wurden bereits abgestimmt. Die fünf Vorproduktionsgates
sind ausdrückliche Rollout-Sperren und dürfen nicht durch Code-Defaults
umgangen werden.

## Traceability

| Requirement | Test Cases | Plan section | Tasks |
|---|---|---|---|
| F1 | TC-F1-01..05 | UI/component approach | T010,T070 |
| F2 | TC-F2-01..04 | Shop contracts | T050,T070 |
| F3 | TC-F3-01..06 | Auth/state model | T030,T040,T050 |
| F4 | TC-F4-01..05 | Account request API | T030,T040 |
| F5 | TC-F5-01..11 | Staff workflow + Variante A | T030,T060,T113 |
| F6 | TC-F6-01..04 | Outbox/card | T030,T060 |
| F7 | TC-F7-01..05 | Lifecycle/legacy deletion | T030,T040,T060 |
| F8 | TC-F8-01..04 | Article approval | T020,T060 |
| F9 | TC-F9-01..06 | Authentication | T030,T040,T050,T060,T113,T115 |
| F10 | TC-F10-01..04 | Migration/release gates | T010,T070 |
