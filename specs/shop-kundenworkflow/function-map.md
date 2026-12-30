# Bestandsfunktionen — Vorher-/Nachher-Zuordnung

Dieses Mapping erfasst vorhandenes Verhalten vor der ersten produktiven
Codeänderung. Gewollte Verhaltensänderungen sind ausdrücklich benannt; alle
übrigen Funktionen bleiben erhalten. Referenzanforderungen und Regressionen
stehen in [spec.md](./spec.md).

## Kunden-Shop: `static-site/shop.html`

| Bestehender Bereich/Funktion | Vorher | Nachher | Regression / Spezifikation |
|---|---|---|---|
| Artikelladen und Kategorieübersicht | Shopkatalog mit Kategorien, Sortiment, Kategorienavigation | Beibehalten, kompaktes Mockup-Layout und responsives Raster | TC-F2-01, TC-F1-02 |
| Suche und Schnellfilter | Suche, Warengruppe, Beliebt, Nur-kurz, Angebote und Favoriten | Beibehalten; Filter/Zähler/Leerzustände dürfen keine Artikel verbergen | TC-F2-01, TC-F8-01 |
| Produktdaten | Bild/Platzhalter, Name, Warengruppe, Stückpreis, Angebot, Grundpreis und Einheit | Beibehalten; Zeilen umbrechen statt Inhalte abzuschneiden | TC-F2-01, TC-F1-03 |
| Raster-/Listenansicht | Ansichtsumschaltung und gespeicherter Ansichtsmodus | Beibehalten und zustandserhaltend | TC-F2-01 |
| Produktbilder | Laden, Popup/Details und gemeinsame Upload-/Bildverwaltung | Beibehalten; keine Bildfunktion im Shopeditor verlieren | TC-F2-01, TC-F8-02 |
| Favoriten | Laden/speichern und Favoritenansicht | Beibehalten; Login-/Offlinefehler sichtbar | TC-F2-01 |
| Stückmengen | Menge vor Hinzufügen einstellen und in Warenkorb weiter ändern | Mockup-Bedienung: kleines Plus addiert eine Einheit; die hinzugefügte Menge bleibt danach im Warenkorb bearbeitbar | TC-F2-01, TC-F2-04 |
| Gewichtsware | Grammmenge vor Hinzufügen festlegen | Grammwahl bestätigen, bevor Warenkorb verändert wird; korrekte Kilogramm-/Preisfaktoren erhalten | TC-F2-01, TC-F2-02 |
| Abholtag/-slot | Tage, Zeitfenster und Warenkorb-Verfügbarkeit | Beibehalten; nicht verfügbare Produkte bleiben mit verständlichem Fehler im Warenkorb | TC-F2-01..02 |
| Warenkorb | Position ändern/entfernen, Summe, Mindestbestellwert, Notiz, Abholslot und Checkout | Beibehalten; Checkout verlangt zusätzlich F3-Berechtigung; Eingaben bei Fehler behalten | TC-F2-01..04, TC-F3-01..05 |
| Bestellung und Bestätigung | Bestellung speichern, Nummer/Slot/Summe bestätigen, Bestellmail und Push | Nur für aktuell serverseitig freigegebene Konten; bestehende Bestätigungs-/Fehlerzustände beibehalten | TC-F2-04, TC-F3-04 |
| „Schon bestellt“/Wiederbestellung | Shopbestellungen anzeigen und Positionen einzeln/gesamt übernehmen | Beibehalten; Checkoutvalidierung gilt weiterhin beim tatsächlichen Absenden | TC-F2-01, TC-F2-04 |
| Eigene Bestellungen | Verlauf, Status/Details, Nachricht, Storno mit Grund und wiederholte Bestellung | Beibehalten und bestehende Statusregeln erhalten | TC-F2-01, TC-F2-04 |
| Fleisch-Vorbestellung | Banner und bestehender Verlauf ist im Bestand vorhanden, Prozess aktuell pausiert | Nicht aktivieren; vorhandene historische Anzeige bleibt getrennt und nicht bestellbar | TC-F1-04 |
| Login/Registrierung | E-Mail, Passwort, Bestätigung und Bestellhistorie; Basis-/Shopkonto-Auswahl | Beibehalten; Shopkonto-Antrag bleibt ausstehend und ist keine Freigabe | TC-F3-01, TC-F4-01 |
| Passwort zurücksetzen/Abmelden | Bestehender Reset- und Logoutweg | Beibehalten; gesperrte/gelöschte Konten erhalten keine neue Sitzung | TC-F7-02, TC-F9-02 |
| Navigation und mobile Warenkorbsteuerung | Kopf-/Menünavigation, Warenkorb-Badge und mobiler Warenkorb-Balken | Beibehalten; kompakter, mit zugänglichen Labels/Fokus | TC-F1-02..03 |
| Druck | Druck-/Kommissionierdarstellung | Beibehalten, Bedienchrome bleibt ausgeblendet | TC-F1-05 |

## Kundenkonto: `static-site/mein-konto.html`, `api/auth-*`

Konto schließen: Auf ausdrücklichen Wunsch ersetzt der Kopf-Textbutton
„Schließen“ das schwebende X nur im eingebetteten Konto (TC-KM-07).
Der Schließkanal und die Schließknöpfe anderer Popups bleiben erhalten.
Auf ausdrücklichen Folgewunsch kehrt das Konto zum Aufrufer zurück statt
pauschal zur Startseite. Untergeordnete Rückfragen erhalten einen eigenen
Zurück-Schritt; weitere Details und Nachweise stehen in `konto-modal`.
Auf TEST hält der gemeinsame Rahmen die gemessene Bannerfläche frei;
Öffnen, Schließen und Inhalte der anderen Popups bleiben erhalten.

Auf ausdrücklichen Wunsch ersetzt die direkte Übersichtskarte den bisherigen
„Kundenkarte anzeigen“-Button und den zusätzlichen Kartendialog (TC-F6-05).
Barcode, Nummer, Warnhinweis, Statusprüfung und Profilkarte bleiben erhalten.
Feldwerte verwenden normale Systemschrift statt kleiner Labelschrift.

| Bestehender Bereich/Funktion | Vorher | Nachher | Regression / Spezifikation |
|---|---|---|---|
| Basiskonto | Ohne Bankdaten registrieren, E-Mail bestätigen und eigene Bestellungen ansehen | Beibehalten; kein Mandat und kein Shop-Checkoutrecht | TC-F3-01, TC-F10-03 |
| Profil | Name/Telefon; E-Mail/Passwort mit aktuellem Passwort; neues Loginzeichen | Beibehalten; Kontosperren bleiben vorrangig | TC-F10-03 |
| Bestellübersicht | Eigene Bestellungen, Status, Nachricht, Storno und Verlauf | Beibehalten; Löschsperre entzieht Kontozugang, unabhängige Bestellungen bleiben fachlich erhalten | TC-F2-01, TC-F7-02 |
| Lastschriftantrag | Keine strukturierte Selbstbedienungs-/Personalfreigabe | Neu: Konto-/Mandatsstatus getrennt, ausstehender Antrag, geschützte Speicherung und Personalentscheidung | TC-F4-01..05 |
| Antragsrückmeldung | Erfolgstext unter dem Formular ohne Fokus; fehlende Bankdatenspeicherung nur allgemein gemeldet | Bestehende Übermittlung erhalten; Erfolg sichtbar fokussieren, Eingaben nur nach bestätigter Speicherung leeren und nachträglichen Statusladefehler getrennt erklären | TC-F4-06..08 |
| Widerruf/Löschung | Kein geführter Ablauf; bestehender Admin-DELETE konnte direkt löschen | Neu: sofortige Berechtigungssperre, offene manuelle Aufgabe und spätere geprüfte Bereinigung | TC-F7-01..05 |
| Kundenkarte | Keine Kundennummer/Barcode | Neu: nur bei frischer aktiver Freigabe; Nummer unverändert als lokaler Code 128 | TC-F6-03..04 |
| Kundenkonto-Profil: Schapfl-Nummer | Profilbearbeitung ohne direkt sichtbare Kundenkarte; aktive Karte separat über Dialog | Bei Profilaufruf wird eine vorhandene Schapfl-Nummer direkt als lokaler Code 128 gezeigt; bei gesperrtem Einkauf mit klarer Statuswarnung. Die Übersicht zeigt die berechtigte Karte ebenfalls direkt, ohne zusätzlichen Kartendialog. | TC-F5-12, TC-F6-04..05 |
| Profilnavigation und Kontofuß | Profilknopf zusätzlich zum Profilreiter; Abmelden zusätzlich im Kopf und Fuß; Fuß-Link zum Shop | Profilreiter bleibt einziger Profilwechsel; genau ein sichtbarer Abmeldeknopf pro Kontoansicht (im Fuß bleibt Abmelden im Profil bzw. Anmelden ausgeloggt); redundanter Shop-Link entfällt | TC-F5-12 |

## Personal-Shop und Artikelfreigabe

Schapfl-Kundennummer: bisher nach Freigabe nur lesbar; künftig zusätzlicher
„Ändern“-Dialog (TC-F5-26..28). Bestehende Erstfreigabe, Nummernanzeige,
Reservierungen, Mailzustände, Mandat und Löschfunktionen bleiben erhalten.
Alte Nummern werden ausdrücklich nicht zur Wiedervergabe freigegeben.

| Bestehender Bereich/Funktion | Vorher | Nachher | Regression / Spezifikation |
|---|---|---|---|
| Bestellübersicht/Packen/Scan | `shop-admin.html`, CMS, Kiosk und Portal verwenden Shop-Admin-/Shop-Order-APIs | UI bleibt; `mode=cms`, Packen, Scannen und Adminmutationen erfordern immer gültige Personalsitzung | TC-F9-01, TC-F9-04 |
| Onlinekundenverwaltung | CMS zeigt `shop-admin?action=kunden`; Basisfelder änderbar, Konto direkt löschbar | Kundenliste bleibt; Konto-/Mandatszustände über geprüften Workflow; direkter DELETE wird gesperrt/umgeleitet | TC-F5-06, TC-F7-04 |
| Filter/Suche/Kundenauswahl | „Neue Anträge“/„Alle Kunden“, Suche, Refresh, Deep-Link auf ID, Liste über der Auswahl | Beibehalten links im Desktop-Zweispaltenlayout; „Alle Kunden“ enthält Basiskonten; am Handy Liste als eigene Einstiegsansicht, ausgewähltes Konto als getrennte Seite; Zurück bewahrt Suche, Filter und Listenposition | TC-F5-07..08a |
| Kontonavigation | Kundendaten, SEPA-Freigabe, Zusatzaktionen und Verlauf untereinander unter der Kundenliste | Dieselben Daten und Aktionen im Detail rechts in genau drei Tabs: „Kundendaten“, „Mandat & Freigabe“, „Verlauf“; am Handy dieselben Tabs innerhalb des ausgewählten Kontos | TC-F5-07..08, TC-F5-11 |
| Verfügbare Kontobreite | Gemeinsame Regel begrenzt den Kontoinhalt trotz seitenlokalem Gegenversuch auf 860 px und zentriert ihn | Kundenliste und Detail nutzen die verfügbare Inhaltsbreite mit kleinen Außenabständen; alle Reiter, Felder, Aktionen und mobile Navigation bleiben unverändert | TC-F5-13 |
| Lastschrift-Einstellungen | Dauerhafte Akkordeonzeile über der Kundenbearbeitung; Gläubiger-ID, Name, Anschrift, Mandatstext, Standardtext, Status, Version und Speichern | Vollständig im eigenen Einstellungsdialog hinter einem beschrifteten Lucide-Zahnrad; gleiche Feld-IDs und authentifizierte API. Laden mit Wiederholung, Speichern mit Rückmeldung, Abbrechen/X/Escape ohne Schreiben und mit Fokusrückgabe; Kunden- und Profilzustand bleiben erhalten | TC-F5-14..16 |
| Bisherige CMS-Profilpflege | Name, Telefon, Adresse und Konto-aktiv im Kundendialog speichern | Erhalten; Listen liefern ETag, der alte Speicherweg verwendet dieselbe versionsgeschützte Profil-/Löschprüfung wie die neue Onlinekontenverwaltung | TC-F5-05..06, TC-F7-04 |
| Bisheriges Personal-Passwortsetzen | CMS setzt ein neues Passwort über `auth-reset` | Erhalten; zwingende Personalsitzung und aktueller, nicht gesperrter Kontostatus; bedingter Passwort-PATCH verhindert eine konkurrierende Löschänderung | TC-F7-02, TC-F9-01 |
| Basiskonto ohne Mandat | Alle-Kunden-Datensatz; keine SEPA-/Freigabeangaben und keine Druckansicht | In „Alle Kunden“ auffindbar; Kundendaten editierbar, Mandat-Tab nennt klar „Noch kein Lastschriftantrag vorhanden“, Drucknachweis nicht angeboten | TC-F5-08a |
| Mandatsbeleg | Antrag speichert versionierten Wortlaut, Gläubiger, Referenz, Zustimmungszeit, Kontoinhaber und maskierte IBAN im Antragssnapshot; normale Personalwarteschlange liefert kein Roh-JSON/IBAN | „Mandat & Freigabe“ lädt ein minimiertes, geschütztes Detail aus dem Antragssnapshot; ausdrücklicher Personal-Druckaufruf fragt nach Authentisierung entschlüsselte IBAN ab und bietet eine druckbare Fassung/PDF. Alte fehlende Snapshotfelder bleiben als nicht dokumentiert sichtbar; keine heutige Profil-/SEPA-Angabe als Historie ausgeben | TC-F5-09..10, TC-F9-06 |
| Mandatsstatus und Schapfl-/Mail-/Löschvorgänge | Antrag, Freigabe/Ablehnung, Mailstatus/-retry, manueller Schapfl-Abgleich/-Sperre und geprüfte Löschung mit Verlauf | Unverändert im Tab „Mandat & Freigabe“ bzw. „Verlauf“ gruppiert; bestehende Statusguards, Personalbestätigung, ETags, Meldungen und Ereignisse bleiben | TC-F5-11, TC-F6-01..02, TC-F7-01..05 |
| Artikelfreigabe | `shop-freigabe.html`/`api/shop-freigabe`: laden, suchen, Filtern, Einzel-/Sammeländerungen, explizit speichern | Gleiche Felder und Speichergrenzen, gemeinsames kompaktes Design und serverseitiger Schutz | TC-F8-01..04 |
| Gültigkeit und Verfügbarkeit | Aktiv, kurzfristig, Gültig-bis, Tage Mo-Sa und Artikelstammwerte | Beibehalten; Shop-Checkout prüft dieselben Freigaben serverseitig | TC-F2-02, TC-F8-02 |
| Bildverwaltung | Upload, Vorschau, Löschen, Datei/Paste/Drop über Shopbilder | Beibehalten; kein Stammpreis-/Artikelstamm-Write durch Freigabe | TC-F8-02 |
| CMS/Kiosk-Zugang | CMS kann Editor öffnen; Kiosk hat keinen gleichwertigen Einstieg | Dieselbe Artikelfreigabe aus beiden Umgebungen erreichbar, ohne zweite Editorimplementierung | TC-F5-06, TC-F8-01 |
| Kundenshop aus dem CMS | Kein eigener Zugang in der Verkaufsnavigation | Zusätzlicher Reiter „Shop“ unter „Verkauf“, bestehender Kundenshop als erhaltenes iframe; keine Personalsitzung wird zur Kundenfreigabe | TC-F5-29 |
| Freigabefilter (ausdrücklich vom Nutzer geändert) | Combobox „Alle / Freigegeben / Nicht freigegeben / Nur kurz“ | Reiter links: Alle · Nicht freigegeben · Nur kurz (je mit Anzahl). „Freigegeben“ ist die ständig sichtbare rechte Seite, auf schmalen Ansichten ein vierter Reiter | TC-F8-01 |
| Freigabe-Checkbox „Im Shop freigeben“ | im Detailbereich je Artikel | Links „+“ (hinzufügen/sperren) und rechts „×“ (Freigabe entfernen); derselbe Entwurfs- und Speicherweg | TC-F8-01 |
| Detailbereich Tage/Datum/kurz/Bild/Stammdaten | rechter Detailbereich eines gewählten Artikels | Aufklappbar je Artikel in der rechten Freigabeliste; gleiche Felder, Texte und Bildpflege | TC-F8-02..04 |
| Rechte Warengruppen | Nicht bedienbare Zwischenüberschriften, durchgehend sichtbare Artikel | Native aufklappbare Gruppen mit Zähler und unabhängig erhaltenem Öffnungszustand; Artikel-Editor, Entwürfe und explizites Anzeigen bleiben erhalten | TC-F8-05 |
| Rechte Karten-/Editorfläche | Eine Karte pro Zeile unabhängig von verfügbarer Breite | Containerabhängig mehrere Kartenspalten, offener Editor nutzt volle Gruppenbreite; sämtliche Felder, Tage, Datum, Bildwege und Speichern unverändert | TC-F8-06 |
| Neue Freigabeentwürfe | Sofort zwischen gespeicherten Artikeln in ihrer Warengruppe | Eigene obere Gruppe bis zur bestätigten Einzel-Speicherung, ursprüngliche Warengruppe bleibt sichtbar; Entfernen, Verwerfen, Sammelfreigabe und Teilfehler verwenden denselben Speicherweg | TC-F8-07 |
| Regel-/Entwurfskennzeichnung | Sonderregel-Badges rechts, Entwurf links nur als Text | Textliche Badges für Sonderregeln und Bearbeitungsstand beidseitig; keine fachliche Regel entfällt oder wird zusammengeführt | TC-F8-08 |
| Kriterienfilter | Suche und bestehende Reiter | Zusätzlich fünf kombinierbare UND-Kriterien über gemeinsamen nativen Dialog, aktueller Entwurf als Datenbasis; Suche, Reiter und unabhängige Auswahl bleiben erhalten | TC-F8-09 |
| Spaltenbreiten | Feste Zweispaltenaufteilung ab 1000 px | Verstellbarer zugänglicher Separator innerhalb von Mindestbreiten; echtes Karten-/Feld-Reflow ohne Neurendern oder Zustandsverlust; schmale Reiteransicht erhalten | TC-F8-10 |
| Produkt-Thumbnails | Bilder können aus kompakten Artikelzeilen herausragen | Begrenzter Thumbnail-/Bildrahmen mit unverzerrtem Contain; Vorschau-, Lade-, Upload- und Bildverwaltungsfunktionen erhalten | TC-F8-11 |
| Onlinekontenfreigabe | Kein geschützter Antragseingang/Personalworkflow im Kiosk | Neue Onlinekontenwarteschlange, Merker, bestätigte Schapfl-Zuordnung, Ablehnung, Widerruf, Löschklärung und Mailstatus | TC-F5-01..05, TC-F6-01..02, TC-F7-01..05 |

## Bewusst verändertes Verhalten

| Korrektur | Vorher | Nachher | Nachweis |
|---|---|---|---|
| Neue Schapfl-Nummer | Bedingtes PATCH auf nicht existierende Zuordnung liefert in TEST 404 | POST-Anlage nach Prüfung des aktiven eindeutigen Datenbankschlüssels; vorhandene Eigentümerzuordnung und Freigabe-/Mailguards unverändert | TC-F5-17 |
| Detail-Scrollen | Desktop-Regel erzwingt Blocklayout; Sticky-Reiter überlagern scrollenden Mandatstext | Detail-Grid mit separatem scrollendem Kontoinhalt; Reiter und mobiler Zurückweg bleiben außerhalb | TC-F5-18 |
| Freigabe und Personalaktionen | Unter dem vollständigen Mandatsnachweis | Eigener Reiter „Freigabe“, bei neuen Anträgen direkt geöffnet; Übersicht, Freigabe, Ablehnung, Mailstatus/-retry, Schapfl-Aufgabe, Löschbeginn/-prüfung/-abschluss bleiben mit denselben Guards erhalten | TC-F5-19 |
| Mandatsnachweis und Druck | Gemeinsamer Reiter mit Freigabeaktionen | Eigener Reiter „Mandat“, sämtliche Nachweisdaten, Lade-/Fehlerzustände und ausdrücklicher Druckabruf unverändert | TC-F5-10, TC-F5-19 |
| Antragsmerker | Separater Text auf Kontoseite; Kiosk-Badge zählt auch andere Aufgaben und ist mobil versteckt; kein CMS-Merker | Badge am Filter und den Kiosk-/CMS-Einstiegen zählt tatsächlich neue Anträge, aktualisiert sich und zeigt unbekannten Stand ausdrücklich; sonstige Aufgaben bleiben im Arbeitsfilter | TC-F5-20 |
| Kundensuche und Listenposition | Suche in globaler Leiste, gesamte Listenspalte scrollt | Suche fest über der Liste, nur bestehende Kundenliste scrollt; Such-/Filter-/Auswahllogik und mobile Positionswiederherstellung unverändert | TC-F5-21 |
| Aktionsbutton-Breiten | Grid streckt Freigabe-, Ablehnungs-, Lösch- und Druckaktionen über die ganze Formularbreite | Natürliche Beschriftungsbreite; sämtliche Aktionen, Beschriftungen und Bedienmaße bleiben erhalten; Listen-/Reiterbreiten unverändert | TC-F5-22 |
| Kontotyp-/Statusfilter | Nur Suche und offene/alle Vorgänge | Zusätzlicher nativer Filter über der Liste nach bestehenden Statusbeschriftungen; konkrete Auswahl öffnet alle Kunden, „Neue Anträge“ setzt ihn zurück; Suche, Dirty-Guard und Rücknavigation erhalten | TC-F5-23 |
| Status freigegebener Konten | Personalliste lässt die für die vorhandene Statusbeschriftung erforderliche Einkaufsberechtigung aus | Dieselbe serverseitige `account_can_shop`-Prüfung wie im Kundenkonto wird als boolesches Feld geliefert; keine neue Berechtigungsregel | TC-F5-23 |
| CMS-Menüzugang | Artikel-/Kundeneditoren nur als zusätzliche Links unter Bestellungen bzw. Kopf | Eigene Menüpunkte unter Verkauf mit denselben erhaltenen Editoren im CMS-Arbeitsbereich; eigenständige Seiten, bisherige Pflege, Auth und alle Funktionen bleiben erhalten | TC-F5-24 |
| Kompakte Freigabegruppen | Kleine Warengruppen nebeneinander; mehrspaltige Artikel ohne sichtbare Spaltentrennung | Alle Gruppen vollbreit untereinander; Artikel innerhalb der Gruppe weiterhin responsiv mehrspaltig mit sichtbaren Trennlinien; geöffnete Editoren vollbreit; Bilder, Regeln, Aktionen und Zustände unverändert | TC-F8-06, TC-F8-12 |
| Kompakte mobile Kundenpflege | Doppelte E-Mail-Zeile, hohe Feldblöcke, Dauerfußleiste und doppelte Detailzählung | Abgenommene 46-px-Felder, kurze Daten mehrspaltig; separat genehmigt: E-Mail/Bestätigung am Feld zusammengeführt, vollständige Dauerhinweise im Info-Dialog, Zählung nur mobil im Detail entdoppelt; alle Felder, Aktionen, Sperren und Entwürfe erhalten | TC-F5-25 |

| Verhalten | Vorher | Freigegebene Änderung | Gültigkeit |
|---|---|---|---|
| Shopkauf ohne Bankdaten | `shop-order` konnte „Bar bei Abholung“ erzeugen | Shopbestellung nur mit verifiziertem Konto, freigegebenem Mandat und Schapfl-Zuordnung | TC-F3-01..05 |
| Registrierung mit IBAN | `auth-register` konnte Mandat als aktiv schreiben, bevor E-Mail-/Personalprüfung | Jede Registrierung/Antrag bleibt ausstehend; erst Personalfreigabe aktiviert Einkauf | TC-F4-01, TC-F5-03 |
| Alte Mandate | Vorhandene Bankdaten wurden beim Shopkauf als Lastschrift verwendet | Altbestand ungeprüft; Personal bestätigt Zuordnung vor erneutem Shopkauf | TC-F3-02 |
| Personal-GETs | `shop-order?mode=cms`, `shop-admin`-Listen und Freigabe-GET teils offen | Sensible Reads und Änderungen serverseitig authentifizieren | TC-F5-02, TC-F8-04, TC-F9-01,04 |
| Konto-DELETE | Physisches `shop-admin`-DELETE ohne Löschprozess | Sofort sperren, Forderungs-/Aufbewahrungsklärung; danach zulässige Löschung/Anonymisierung | TC-F7-02..04 |
| Verschlüsselung | Neue Anmeldung konnte auf Base64-Fallback zurückfallen; Leser akzeptierten Legacy-Base64 | Nur starke konfigurierte Verschlüsselung; sonst Antrag fail-closed | TC-F4-04 |
| Optionale Lastschrift bei Registrierung | Kontoseite registriert ausschließlich ohne Bankdaten; alte API liest nur Umgebungswerte und schreibt einen separaten ungeprüften Mandatssnapshot | Ausdrückliche optionale Wahl, gepflegter gemeinsamer Rechtstext und derselbe bestätigte Reservierungs-/Dataverse-Nachweisablauf wie im Konto; Basiskonto unverändert möglich | TC-F4-09..10,13,15 |
| Mandatsnachweis | Vollständiger Nachweis musste in einem privaten, gesperrten Azure-Blobcontainer liegen; die TEST-SWA ohne Managed Identity und der fehlende Container blockierten Antragstellung | Eigene Dataverse-Tabelle mit einzigartigem Vorgangsschlüssel, verschlüsseltem Dokument, Hash, Create-only-API und verifiziertem Readback; Admin-Mutierbarkeit wird ausdrücklich nicht als WORM ausgegeben | TC-F4-15..17 |
| Personalansicht/-druck des Mandats | Historische Angaben stammen aus dem Kunden-Datensatz; vollständige IBAN wird aus dem Konto-IBAN-Feld entschlüsselt | Historischen Nachweis aus der verifizierten Dataverse-Belegzeile projizieren; IBAN ausschließlich für den authentisierten ausdrücklichen Druckabruf entschlüsseln | TC-F4-16 |
| Antrag vor E-Mail-Bestätigung | Spezifikation erlaubt Antrag, gemeinsamer Workflow lehnt ihn jedoch ab | Antrag bleibt nach sicherer Speicherung ausstehend; Versand und Einkaufsfreigabe benötigen weiterhin bestätigte passende E-Mail | TC-F4-11 |
| E-Mail-Bestätigung | Bestätigt die Adresse ohne ausstehende Mandatskopie aufzunehmen | Bestätigt unverändert die Adresse und nimmt nur den sicheren, noch ausstehenden Kopienversand auf; unklarer Versand wird nicht automatisch wiederholt | TC-F4-11,14 |
| Teilweise erfolgreiche Registrierung | Gemeinsame Erfolgsaussage ohne Nachweis des Mandatsablaufs | Kontoanlage und Antragsergebnis getrennt; bereits angelegtes Konto bleibt erreichbar, reservierter Antrag wiederaufnehmbar, keine erneute Registrierung verlangt | TC-F4-12 |
| Registrierung im Shopdialog | Eigene Basiskonto-/Lastschriftwahl, aber kein Wiederholungsschlüssel und keine Anzeige eines unbestätigten Mandats | Bestehende Wahl/Felder erhalten; stabiler Antragsschlüssel, Doppelklicksperre und dieselben getrennten Ergebnismeldungen wie auf der Kontoseite | TC-F4-09,12 |

## Außerhalb dieser Zuordnung

| Kunden-Shop | Vorher | Gewünschtes Verhalten | Prüfung |
|---|---|---|---|
| Abholzeiten | Dorfladen und Postfiliale vermischt; Serverabfrage pro Tag uneindeutig | Ausschließlich Dorfladen-Zeiten, weiterhin strenge Terminprüfung | TC-F2-05 |
| Warenkorb-Eingänge | Sperre erst beim Bestell-POST | Sichtbarer Hinweis und gesperrtes Hinzufügen/Erhöhen/Wiederbestellen ohne aktuelle Freigabe; Entwürfe und Entfernen erhalten | TC-F3-07 |
| Verwaltung | Personal-Link im Kundenmenü | Nur aus dem Kunden-Shop entfernt; CMS und Personal unverändert | TC-F3-08 |
| Kontoaufruf | Vollseitenwechsel aus dem Shop | Zentriertes Modal mit unveränderter Kontoseite; Warenkorb, Termin und Notizen erhalten | TC-F3-09 |

`static-site/kiosk.html` bestehende Stammkundenpflege, Mittagstisch,
Gerätebestellungen, unabhängige Abholungen sowie sonstige CMS-/Kiosk-
Arbeitsabläufe bleiben unverändert. Die neue Shoppflicht ist auf `shop-order`
beschränkt. Es gibt keine automatische Schapfl- oder Dataverse-
Bestandsumstellung.

## Korrektur des Mockup-Transfers

Die erste veröffentlichte Shopfassung war kein vollständiger Mockup-Transfer.
Das freigegebene Ziel ist verbindlich: 48-px-Kopf, 48-px-Suche mit einem
Filter- und einem Ansichtsbutton; Warengruppen im Filter, nicht als zusätzliche
permanente Leiste. Der Einstieg zeigt auch angemeldet alle Artikel. Verlauf,
Wiederbestellung und historische Fleischbestellungen bleiben bewusst wählbar
unter Bestellungen bzw. „Schon bestellt“, nicht vor dem Startsortiment.
Raster und Liste verwenden dieselbe Artikelkomponente und direkte Korbmengen.
Bildhöhe 56 px; drei Spalten bei 1280 px inklusive 320-px-Warenkorb; Navigation
unterhalb 1000 px wie im Mockup. Gesetzte Listen-/Rasterpräferenzen bleiben
erhalten. Gramm-Packungen zeigen zusätzlich den anschließend angeforderten
Kilopreis. Diese Preisergänzung ersetzt keine übrige Mockupanforderung.

Die Desktop-Reihenfolge bleibt Abholung, Konto, Bestellungen, Favoriten,
weitere Aktionen. Der kompakte Abholknopf zeigt Datum und früheste Abholzeit;
das vollständige Zeitfenster bleibt im Auswahlmenü und Tooltip erhalten.
Im Personalbereich sind die Kundendaten wie im Mockup zunächst geöffnet.
Schapfl-Nummer und manuelle Bestätigung stehen direkt im Antragsakkordeon,
nicht in einem abweichenden Freigabedialog. Bestehende Profilentwürfe werden
vor einer anderen Aktion nicht still verworfen.

Der bisherige CMS-Löschknopf öffnet statt einer direkten Löschung das
ausgewählte Konto im gemeinsamen Prüfprozess. Nur die nichtsprechende interne
Datensatzkennung wird als Fragment verwendet, nicht Name, E-Mail, IBAN oder
Schapfl-Nummer. Der Fragmentwert wird nicht als HTTP-Parameter übertragen;
der Personalbereich bleibt unabhängig davon serverseitig geschützt.
