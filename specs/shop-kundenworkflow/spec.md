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

## Ergänzung: Kundenshop aus der Verwaltung

**TC-F5-29:** Unter „Verkauf“ öffnet „Shop“ den bestehenden Kundenshop
innerhalb des CMS. Derselbe Lazy-Load- und Erhaltungsmechanismus wie bei
Artikelfreigabe und Kundenbearbeitung bewahrt Warenkorb und Notiz beim
Bereichswechsel. Auf allen vier Ansichten bleibt das CMS bedienbar.
Bestellverwaltung, Artikelfreigabe und Kundenbearbeitung bleiben eigenständige
Einträge; Personalzugang gewährt keine Einkaufsberechtigung als Kunde.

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
- **TC-F2-05:** Shop und Bestell-API verwenden ausschließlich die
  Öffnungszeiten des Dorfladens, nicht der Postfiliale. Weitere
  Öffnungszeitgruppen führen weder zu falschen Abholzeiten noch zu einer
  uneindeutigen Bestellprüfung. Echte Regelabruf-Fehler sperren weiterhin.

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
- **TC-F3-07:** Ohne frisch bestätigte Einkaufsberechtigung sind Hinzufügen,
  Mengen-/Gewichtserhöhungen und Wiederbestellung bereits im Shop gesperrt.
  Ein dauerhafter kompakter Hinweis erklärt Anmeldung, fehlende
  Lastschriftfreigabe bzw. Prüfungsfehler und bietet Konto oder erneute
  Prüfung an. Beim Laden und bei Kontodienstausfall wird nicht freigegeben.
  Bestehende Warenkorbdaten und Notizen bleiben erhalten; Entfernen und
  Verringern bleiben möglich. Der Server prüft jede Bestellung weiterhin.
- **TC-F3-08:** Im Kunden-Shop gibt es keinen Verwaltungseinstieg.
  CMS und Personalzugänge bleiben unverändert.
- **TC-F3-09:** „Mein Konto“ öffnet aus dem Shop als zentriertes Modal
  mit derselben Kontoseite und deren eingebettetem Schließen-Button.
  Kein Seitenwechsel und kein Verlust von Warenkorb, Abholtermin oder
  Notiz. Tastatur, Browser-Zurück und Größenwechsel bleiben bedienbar;
  Kontoänderungen werden danach frisch im Shop geprüft.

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
- **TC-F4-09:** Registrierung bietet Lastschrift ausdrücklich optional an.
  Ohne Auswahl werden weder Bankdaten noch ein Mandat übermittelt. Bei Auswahl
  gelten dieselben Profil-, IBAN-, Textversions- und Zustimmungsprüfungen wie
  im bestehenden Konto. Verfügbarkeit und Rechtstext stammen aus derselben
  im Personalbereich gepflegten Konfiguration; kein eigener Umgebungs-Default.
  Beide bestehenden Einstiege (Kontoseite und Shopdialog) übermitteln einen
  stabilen Wiederholungsschlüssel und zeigen Konto-/Antragsteilergebnisse getrennt.
- **TC-F4-10:** Eine Registrierung mit Lastschrift verwendet denselben
  verschlüsselten Reservierungs-/Dataverse-Nachweis-/Bestätigungsablauf wie
  der Kontoantrag.
  Fehlende technische Voraussetzungen oder veralteter Text werden vor der
  Kontoanlage abgewiesen. Es entsteht kein ungeprüfter Altmandatsdatensatz.
- **TC-F4-11:** Antrag vor E-Mail-Bestätigung ist möglich, Einkaufsfreigabe
  nicht. Die Mandatskopie bleibt bis zur Bestätigung der zum Snapshot passenden
  E-Mail ausstehend und wird danach höchstens einmal automatisch versandt.
  Geänderte Empfänger, gesperrte Konten und unklare Versandversuche sperren
  einen automatischen Neuversand weiterhin.
- **TC-F4-12:** Scheitert der Mandatsablauf nach bestätigter Kontoanlage,
  benennt die Antwort beide Ergebnisse getrennt: Konto vorhanden, Antrag
  noch nicht bestätigt. Kein erneutes Registrieren erforderlich; ein bereits
  reservierter Antrag bleibt über das Konto wiederaufnehmbar. Kein
  vorgetäuschter Antragserfolg und keine rohe Bankverbindung in der Antwort.
- **TC-F4-13:** Nicht verfügbare Mandatsdienste sperren ausschließlich die
  Lastschriftoption, nicht das Basiskonto. Lade-/Antragsfehler bleiben sichtbar;
  Formulareingaben und bestehende Konten werden nicht verworfen. Die Option
  und ihre Felder sind auf allen vier Zielansichten erreichbar.
- **TC-F4-14:** E-Mail-Bestätigung und Mandatskopienversand haben getrennte
  Ergebnisse. Ein Versandproblem macht die bestätigte E-Mail nicht wieder
  unbestätigt; die Bestätigungsseite erklärt eine ausstehende Kopie und führt
  ins Konto, ohne eine Einkaufsfreigabe zu behaupten.
  Bereits bei der Registrierung wird ein nicht bestätigter Versand des
  Bestätigungslinks getrennt von Konto-/Antragserfolg angezeigt und erklärt,
  wie der Link über die bestehende Shop-Anmeldung erneut angefordert werden kann.
- **TC-F4-15:** Der vollständige Mandatsnachweis wird vor dem Setzen des
  Antragsstatus in einer eigenen Dataverse-Tabelle mit dem stabilen
  Vorgangsschlüssel angelegt. Der Dataverse-Eintrag enthält ausschließlich
  den mit dem vorhandenen Datenschlüssel authentisiert verschlüsselten
  Nachweis einschließlich Mandatskopie und einen Inhaltsfingerabdruck.
  Ein bestätigtes Neulesen muss denselben Eintrag und Inhalt ergeben.
  Wiederholung mit identischem Vorgang/Inhalt ist idempotent; ein abweichender
  Inhalt mit demselben Vorgangsschlüssel ist ein Konflikt. Fehlende Tabelle,
  inaktiver Alternativschlüssel, Schreib-/Lesefehler oder abweichender Inhalt
  sperren Antrag, Versand und Freigabe. Die API hat keinen Update-/Löschpfad
  für gespeicherte Nachweise.
- **TC-F4-16:** Personalansicht und Druck lesen den historischen Nachweis aus
  der zugehörigen Dataverse-Nachweiszeile, nicht aus aktuellem Kundenprofil
  oder aktuellem Mandatstext. Normale Ansichten zeigen maskierte Bankdaten;
  vollständige IBAN wird nur nach Personalautorisierung und ausdrücklichem
  Druckabruf entschlüsselt. Dataverse-Änderungsprotokollierung muss für die
  Nachweistabelle aktiviert und vor Betriebsfreigabe verifiziert sein.
  Dataverse garantiert damit keine Unveränderlichkeit gegenüber berechtigten
  Administratoren; weder Oberfläche noch API darf das als WORM/immutable
  bezeichnen. Ein Administrator kann Datensätze beziehungsweise Auditprotokolle
  ändern oder löschen.
- **TC-F4-17:** Das geschützte Setup kann die Nachweistabelle, notwendigen
  Felder und den eindeutigen Vorgangsschlüssel idempotent vorbereiten, ohne
  bestehende Tabellen oder Kundendaten umzubauen. Es meldet Schema,
  Alternativschlüssel und Auditkonfiguration getrennt. Es wird nicht
  automatisch beim Kundenrequest oder während lokaler Tests ausgeführt.

Die Dataverse-Variante verwendet die bereits vorhandene Dataverse-API-
Anbindung und den vorhandenen Verschlüsselungsschlüssel; kein zusätzlicher
Blob-Container oder Managed-Identity-Hosting wird für den Nachweis benötigt.
Für die Betriebsfreigabe müssen Nachweistabelle, aktiver eindeutiger
Vorgangsschlüssel, Dataverse-Änderungsprotokollierung, Lese-/Schreibrechte
des API-Anwendungskontos, Speicherkapazität, vertrauenswürdige
Quelladressenerfassung, freigegebener Rechtstext und privater Kopienversand
getrennt geprüft werden. Der gewählte Dataverse-Schutz ist nicht WORM und
benötigt eine ausdrücklich dokumentierte Aufbewahrungs-/Löschentscheidung;
fehlende Betreiberfreigaben werden nicht durch Code oder Platzhalter ersetzt.

### F5: Kiosk-Onlinekonten, Freigabe und Schapfl

CMS und Kiosk zeigen dieselbe geschützte Onlinekontenwarteschlange und
Kundenverwaltung. Bestehende gemeinsame Personalsitzung bleibt, wird aber
serverseitig geprüft. Der Merker zeigt Zahl neuer Anträge; Ladefehler zeigen
keine falsche Null. Personal bestätigt die tatsächliche Schapfl-Anlage/
Zuordnung und tippt die Nummer als Text.

Die Onlinekontenverwaltung folgt dem vom Nutzer ausdrücklich gewählten
Mockup **A: Klar getrennte Reiter**. Am Desktop bleibt die Kundenliste links
sichtbar, das rechts daneben gewählte Konto bietet die Reiter „Kundendaten“,
„Freigabe“, „Mandat“ und „Verlauf“. „Freigabe“ und „Mandat“ sind auf
ausdrücklichen Nutzerwunsch getrennt; dies erweitert das ursprüngliche Mockup
von drei auf vier Reiter. Neue Anträge öffnen direkt „Freigabe“, mit
kurzer Prüfübersicht, Nummernfeld, Schapfl-Bestätigung und Entscheidung vor
dem langen Mandatsnachweis. Auf dem Handy ist zuerst die Kundenliste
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
  freigegebenen Mockup und der ausdrücklich gewünschten Trennung:
  vier echte, zugängliche Tabs; am Desktop Liste links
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
  über die vier Tabs erreichbar und ihre bisherigen Guards und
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
  allen vier Reitern und nach Fenstergrößenänderungen. Keine breiten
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

#### Korrektur der Nummernreservierung und Reiter-Scrollfläche

- **TC-F5-17:** Neue Nummern werden mit `POST` angelegt, nicht mit einem
  bedingten `PATCH` auf einen noch nicht vorhandenen Datensatz. Vorher muss
  der eindeutige Schlüssel auf `dl_nummer` nachweislich aktiv sein. Fehlende
  oder nicht prüfbare Eindeutigkeit sperrt jede Anlage. Derselbe Eigentümer
  bleibt idempotent, andere Eigentümer werden abgewiesen; keine bestehende
  Zuordnung wird überschrieben. Ohne Reservierung keine Freigabe oder Mail.
- **TC-F5-18:** Beim Scrollen eines langen Mandats bleiben Reiter und mobiler
  Zurückweg fest außerhalb der Scrollfläche. Nur der Kontoinhalt scrollt;
  kein Text läuft oberhalb oder hinter der Reiterleiste durch. Alle Aktionen
  bleiben auf den vier Zielansichten erreichbar.

Die ausdrücklich genehmigte Betriebsprüfung darf die im Nutzerbild gezeigte
Nummer für genau das ausgewählte Konto reservieren. Keine Freigabe, Mail,
Mandatsänderung oder Testdatenanlage ist damit erlaubt.

- **TC-F5-19:** Neue Anträge öffnen „Freigabe“. Die kurze Übersicht und
  Freigabeaktion sind bei 375, 768, 1280 und 686 px ohne vorheriges Scrollen
  durch den Mandatstext erreichbar. „Mandat“ enthält weiterhin sämtliche
  historischen Nachweise und die ausdrückliche Druckaktion, aber keine
  Freigabe-/Löschaktionen. Alle bisherigen Personalaktionen stehen unter
  „Freigabe“. Stammdaten und Verlauf bleiben eigenständig.
  Auf dem Telefon teilen sich der eindeutig benannte Zurück-Pfeil und das
  horizontal scrollbar bleibende Reiterband eine feste Navigationszeile;
  die Zurückfunktion entfällt nicht und belegt keine zusätzliche Zeile.
- **TC-F5-20:** Direkt bei „Neue Anträge“ und am Onlinekonten-Einstieg in
  Kiosk und CMS steht die Anzahl tatsächlich beantragter Mandate. Andere
  offene Vorgänge zählen nicht als neue Anträge und bleiben weiterhin im
  bisherigen Arbeitsfilter erhalten. Nach Entscheidungen wird aktualisiert,
  außerdem beim Wiederkehren und periodisch. Auf dem Handy ist der
  Kiosk-Hinweis auch ohne Öffnen des Mehr-Menüs sichtbar. Ladefehler zeigen
  „Stand nicht aktuell“/`!`, niemals eine vermeintlich aktuelle Null.
- **TC-F5-21:** „Kunden suchen“ steht direkt oberhalb der Kundenliste in
  derselben Spalte, nicht in der globalen Werkzeugleiste. Die Suche bleibt
  beim Scrollen der Liste sichtbar. Auf dem Telefon gehört sie zur
  Listenansicht; Auswahl, Suchbegriff, Filter und Listenposition bleiben beim
  Wechsel zum Konto und zurück erhalten.
- **TC-F5-22:** Freigabe-, Ablehnungs-, Lösch- und Druckaktionen verwenden
  ihre natürliche Beschriftungsbreite samt normalen Innenabständen statt
  einer gestreckten Formularbreite. Beschriftung und Touchbedienmaß bleiben
  erhalten; Kunden-Auswahlzeilen und Reiter sind davon nicht betroffen.
- **TC-F5-23:** Ein benannter „Kontotyp / Status“-Filter steht zusammen mit
  der Suche fest oberhalb der Liste. Er unterscheidet die vorhandenen
  Statusanzeigen (Basiskonto, Antrag in Prüfung, freigegeben, gesperrt,
  widerrufen, abgelehnt und Löschzustände). Die Auswahl eines konkreten
  Kontotyps wechselt ausdrücklich zu „Alle Kunden“ und kombiniert sich mit
  dem Suchbegriff. „Neue Anträge“ setzt den Typfilter zurück. Filteränderungen
  setzen nur die Listenposition zurück, nicht unbestätigt bearbeitete
  Kundendaten; mobile Rücknavigation erhält den gewählten Typ.
  Der Server liefert die tatsächliche Einkaufsberechtigung auch in der
  Personalliste, damit freigegebene Konten nicht fälschlich als gesperrt gelten.
- **TC-F5-24:** „Artikelfreigabe“ und „Kundenbearbeitung“ sind eigene
  Menüpunkte der CMS-Gruppe Verkauf und öffnen wie ausdrücklich gewählt
  direkt im CMS-Arbeitsbereich. Dieselben geschützten Editoren werden ohne
  Funktionskopie eingebettet, beim ersten Öffnen geladen und beim
  Bereichswechsel nicht zerstört. Entwürfe bleiben erhalten; alle Kunden
  einschließlich Basiskonten sind erreichbar. Doppelte Seitenköpfe und
  TEST-Banner entfallen innerhalb des eingebetteten Editors, nicht im CMS.
  Die Arbeitsfläche nutzt volle verfügbare Breite/Höhe; der Menüpunkt
  Kundenbearbeitung zeigt denselben Antragseingang. Bestehende
  Bestell-/Kundenpflege und eigenständige Kiosk-Seiten bleiben erhalten.
- **TC-F5-25:** Der ausdrücklich freigegebene kompakte Kundenentwurf zeigt
  bei 375×667 einschließlich TEST-Banner sämtliche Stammdatenfelder,
  Kontoschalter und Speichern ohne Formularscrollen, eigenständig und im
  CMS. Feldbeschriftungen bleiben dauerhaft sichtbar innerhalb der
  Feldumrandung; kurze Felder stehen nebeneinander. Trefferflächen bleiben
  mindestens 44 px hoch. Der E-Mail-Bestätigungsstatus steht wie gesondert
  genehmigt am E-Mail-Feld statt in einer doppelten Kopfzeile. Die ebenfalls
  ausdrücklich genehmigten Sitzungs-/Schapfl-Hinweise bleiben vollständig
  im Info-Dialog erreichbar, nicht in einer dauerhaften Fußleiste. Die
  doppelte Antragszählung entfällt nur in der mobilen Detailansicht;
  Filterbadge und Listenzählung bleiben. Keine Aktion, Sperre oder
  Sicherheitsinformation entfällt. Info öffnen/schließen erhält Entwürfe
  und Fokus; alle Reiter, Aktualisierung und Einstellungen bleiben erreichbar.

- **TC-F5-26:** Eine vorhandene Schapfl-Kundennummer lässt sich im Reiter
  Freigabe über „Ändern“ korrigieren. Der bestehende Entscheidungsdialog zeigt
  die bisherige Nummer, eine neue Nummer, manuellen Schapfl-Abgleich und
  Prüfvermerk. Führende Nullen bleiben erhalten; leer, unverändert oder
  nicht numerisch wird abgewiesen. Abbrechen schreibt nichts.
- **TC-F5-27:** Nur Personal mit aktueller ETag darf ändern. Löschgesperrte
  Konten sind ausgeschlossen. Alte und neue Nummer bleiben beim selben Kunden
  reserviert (ausdrücklich gewählt); fremde Reservierungen verhindern das
  Speichern. Bei Dienst-/Speicherfehler bleibt die Eingabe erhalten.
- **TC-F5-28:** Nur Nummer und dokumentierter Verlauf werden aktualisiert.
  Freigabe, Mandat, Mailstatus und Bankdaten bleiben unverändert; kein Mail-
  oder Schapfl-Schreibaufruf. Der Verlauf zeigt alte/neue Nummer und Prüfvermerk.
  Bedienung und Dialog passen an allen vier Zielansichten.
- **TC-F5-29:** Feldwerte in Personal- und Kundendialogen verwenden dieselbe
  normale Systemschrift wie Fließtext, nicht die kleine halbfette
  Beschriftungsschrift. Labels, Titel und Buttons behalten ihre Schema-Rollen.

### F6: Freigabemail und Kundenkarte

- **TC-F6-05:** Die Kundenübersicht zeigt die freigegebene Kundenkarte sofort
  als lokalen Code 128 samt Kundennummer und bestehendem Sicherheitshinweis,
  ohne zusätzlichen Karten-Dialog oder Anzeige-Button. Profilkarte bleibt
  erhalten. Beim Laden, Dienstfehler oder Berechtigungsverlust wird die
  Übersichtskarte verborgen; führende Nullen bleiben im Barcode erhalten.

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
- **TC-F8-05:** Die Warengruppen der rechten Freigabeliste sind einzeln
  auf- und zuklappbar, mit Gruppenname und Artikelzahl. Sie sind anfangs
  geöffnet wie die bisher sichtbaren Artikel. Der Öffnungszustand bleibt
  bei Suche, Reiterwechsel, Artikeländerungen und erneutem Rendern erhalten;
  explizites Anzeigen eines freigegebenen Artikels öffnet seine Gruppe.
  Eingaben, Auswahl, Artikel-Detailzustand und ungespeicherte Entwürfe gehen
  beim Einklappen nicht verloren. Tastatur und Touch bedienen dieselben
  nativen Details-Gruppen wie in der linken Liste.
- **TC-F8-12:** Alle Warengruppen einschließlich „Neu hinzugefügt“
  stehen unabhängig von Artikelzahl und verfügbarer Breite untereinander
  und nutzen die volle Gruppenfläche. Nur Artikel innerhalb einer Gruppe
  dürfen mehrspaltig stehen. Geschlossene Gruppen bleiben kompakt.
  Artikelname, Preis, ursprüngliche Warengruppe, Sonderregeln,
  Produktbild und beide Aktionen bleiben sichtbar und bedienbar.
  Name und Zusatzinformationen nutzen gemeinsame Zeilen, wenn sie passen;
  gemeinsame Schriftrollen und unverkleinerte Touch-Trefferflächen.
  Die bestehende kompakte Mausbedienung bleibt erhalten. Kurze Einzelartikel mit
  einem Regelhinweis benötigen in einer mindestens 340 px breiten Gruppe
  höchstens 64 px Zeilenhöhe, ansonsten höchstens 80 px. Diese Prüfung
  berücksichtigt tatsächlich platzbelegende Symbole, nicht leere Icon-Stubs.
- **TC-F8-06:** Freigegebene Artikel stehen innerhalb einer geöffneten
  Warengruppe bei mindestens 608 px nutzbarer Kartenfläche in mindestens
  zwei Spalten (300 px Mindestbreite und 8 px Abstand), darunter einspaltig.
  Zwischen den Artikelspalten stehen sichtbare Trennlinien mit gemeinsamen
  Farb-Tokens in Hell und Dunkel. Einspaltige Zeilen und vollbreite Editoren
  erhalten keine zusätzliche Spaltentrennung.
  Ein geöffneter Artikel-Editor nutzt die volle Gruppenbreite; sämtliche
  bisherigen Felder, Bildwege, Markier-/Sammelaktionen und Speichergrenzen
  bleiben erhalten. Keine verkleinerte Schrift oder Dokumentüberläufe.
  Auch mit dem TEST-Banner bleibt der vollständige Arbeitsrahmen im
  sichtbaren Fenster. Alle vier Zielansichten werden geometrisch geprüft.
- **TC-F8-07:** Gegenüber dem gespeicherten Stand neu aktivierte Artikel
  stehen rechts zuerst in einer eigenen Gruppe „Neu hinzugefügt“, nicht
  zusätzlich in ihren bisherigen Warengruppen. Ihr ursprünglicher
  Warengruppenname bleibt an der Karte sichtbar. Das gilt auch für
  Sammelfreigaben. Die Gruppe dient zur Nachbearbeitung; sie bleibt bis zur
  bestätigten Speicherung bestehen. Nur erfolgreich bestätigte Artikel
  wechseln in ihre regulären Gruppen, bei Teil-/Gesamtfehlern bleiben die
  übrigen als Entwürfe erhalten. Entfernen/Verwerfen nutzt die bisherigen
  Entwurfsregeln, ohne einen zusätzlichen Datenbank-Schreibweg.
- **TC-F8-08:** Sonderregeln (Nur kurz, Ablaufdatum, tatsächlich
  eingeschränkte Wochentage) sind an Artikelkarten rechts und Artikelzeilen
  links textlich und über bestehende Hinweis-Badges erkennbar, auch bei
  zugeklapptem Artikel-Editor. Neue Artikel und andere Entwürfe bleiben
  unterscheidbar. Nicht ausschließlich Farbe vermittelt den Zustand.
- **TC-F8-09:** Eine direkt sichtbare Schnellfilter-Leiste (umschaltbare
  Chips mit `aria-pressed`, kein Dialog und keine aufklappbare Box) bietet
  „Neu hinzugefügt“, „Ungespeicherte Änderungen“,
  „Nur kurz“, „Mit Ablaufdatum“ und „Eingeschränkte Wochentage“. Mehrere
  Kriterien werden wie ausdrücklich gewählt mit UND kombiniert und gelten
  zusätzlich zur Suche bzw. dem bestehenden linken Reiter. Gefiltert wird
  nach dem aktuellen Entwurf, nicht nur nach gespeicherten Werten.
  Aktive Filterzahl, Zurücksetzen und unterscheidbare Leerzustände bleiben
  sichtbar. Filterung oder Gruppierung allein speichert nichts; Auswahl
    und Entwürfe bleiben erhalten. Tastatur/Touch und die bisherigen
  Einzel-, Sammel-, Teilfehler- und Bildwege funktionieren auf vier Ansichten.
- **TC-F8-10:** In der vorhandenen zweispaltigen Artikelansicht ab 1000 px
  lässt sich die Trennleiste zwischen Liste und Freigaben per Maus/Touch und
  Tastatur verschieben. Linke/rechte Seite bleiben mindestens 300/320 px
  breit; Pfeiltasten verstellen, Pos1/Ende erreichen die Grenzen.
  Der Separator ist fokussierbar, benannt und meldet seinen aktuellen Wert.
  Fensteränderungen erhalten das gewählte Verhältnis innerhalb der Grenzen;
  Kartenraster und Feldaufteilung reagieren auf die reale Pane-Breite.
  Unter 1000 px bleibt der bestehende Reiterwechsel ohne aktive Trennleiste
  erhalten. Verstellen verändert weder Entwürfe, Auswahl, geöffnete Gruppen
  noch Serverdaten.
- **TC-F8-11:** Hoch-, querformatige und quadratische Produktbilder bleiben
  vollständig innerhalb ihres Vorschaurahmens und ihrer Artikelzeile,
  insbesondere bei geschlossenem Editor. Bilder werden unverzerrt mit
  `contain` eingepasst und überdecken keine Nachbarzeilen oder Gruppen.
  Dynamisch geladene Bilder und Spaltenänderungen erfüllen dieselbe Geometrie.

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
