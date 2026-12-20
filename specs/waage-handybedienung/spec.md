# Mobile Waage Bedienung

## Zweck und Geltung

Auf Telefonen müssen Waagenbilder im Kiosk aktualisiert und gelöscht sowie
Angebotsbilder artikelweise für die Waage ausgewählt und übertragen werden
können. Die vorhandenen Desktop-Abläufe, Bildformate und Sicherheitsgrenzen
bleiben erhalten. Die Bedienung verwendet die gemeinsamen UI-Tokens und
Komponenten gemäß [UI-Designstandard](../../docs/ui-designstandard.md).

Die freigegebene mobile Entwurfsskizze aus der Unterhaltung ist die
Gestaltungsreferenz für die neue Auswahl- und Schrittfolge. Es werden keine
Live-Angebote durch Tests geändert oder gelöscht.

## Anforderungen

### Kiosk: Waagenbilder

- **F1** Die Liste zeigt auf mobilen Ansichten eine beschriftete Aktion
  „Aktualisieren“. Sie lädt Bilder und Brückenstatus erneut aus der API, löst
  aber selbst keine Übertragung oder Löschung aus. Angezeigte Cloud- und
  Waagenbestätigung bleiben unterscheidbar.
- **F2** „Auswählen“ aktiviert eine Mehrfachauswahl für Bilder der aktuell
  gewählten Werbeart. Jedes Bild zeigt Miniatur, verständlichen Dateinamen,
  Größe und Status. Die Auswahlzahl und eine erreichbare Aktion
  „Löschen (n)“ bleiben beim Scrollen sichtbar.
- **F3** Abbrechen der Löschbestätigung sendet keine Anfrage. Bestätigtes
  Löschen betrifft ausschließlich die ausgewählten Namen der gewählten
  Werbeart; Erfolg und Fehler werden angezeigt. Die vorhandene Einzel-Löschung
  bleibt ebenso verfügbar.
- **F4** Dateiauswahl, Drag-and-drop, Zwischenablage, Kamera, Bildanpassung,
  Vorschau, Einzelupload, Ersetzen und Uploadfehler bleiben funktionsfähig.

### CMS: Angebotsbilder

- **F5** Im Angebot ist die Waagenaktion auf mobilen Ansichten direkt
  erreichbar. Sie führt durch drei Schritte: neue Bilder auswählen, alte
  Bilder zum Ersetzen/Löschen prüfen, Übertragung ausdrücklich bestätigen.
- **F6** Im ersten Schritt lassen sich Übersicht und Einzelartikelbilder
  einzeln sowie über „Alle“/„Keine“ auswählen. Einzelartikel zeigen ihren
  Artikelnamen und vorhandene Preisangaben anstelle eines technischen
  Dateinamens. Vorschau bleibt antippbar. Die Liste zeigt Auswahlzahl und
  erreichbare Fortsetzung.
- **F7** Im zweiten Schritt werden alte Bilder derselben Aktion für die
  tatsächlich ausgewählten Ausgabepositionen zum Ersetzen vorgeschlagen.
  Nicht ausgewählte aktuelle Ausgabepositionen bleiben erhalten. Die
  Zuordnung erfolgt über die nummerierte Ausgabeposition der verwalteten
  Angebotsdatei (`21_<scope>_<aktion>_<revision>_<von>_<bis>_<seite>.jpg`);
  exakt gleichnamige neue Dateien werden überschrieben und nicht zusätzlich
  gelöscht.
- **F8** Zusätzlich werden abgelaufene Angebotsbilder derselben Waagenart und
  desselben `scale_scope` aus allen Aktionen automatisch zur Löschung
  vorgeschlagen. Nutzende können jedes Bild abwählen. Aktive/geplante
  Fremdaktionen, Wochenpläne, sonstige Werbung, andere Waagenarten und andere
  Umgebungen werden dadurch nicht zur Löschung vorgeschlagen.
- **F9** Serverseitige Angebots-Schreibprüfungen verlangen CMS-Authentifizierung
  und aktivierten Angebotsversand. Uploads sind nur für die angegebene Aktion
  im aktuellen `scale_scope` erlaubt. Löschungen sind nur für die angegebene
  Aktion oder – mit expliziter Kennzeichnung – für ein serverseitig als
  abgelaufen erkanntes Angebotsbild im selben `scale_scope` erlaubt. Andere
  Umgebungen und Dateitypen sind weder auswählbar noch löschbar. Die
  Browserauswahl allein ist keine Berechtigung. Der bisherige Kiosk-Einzellöschpfad
  bleibt als ausdrücklich markierter Kiosk-Aufruf getrennt erhalten.
- **F10** Vor Bestätigung wird eine verständliche Zusammenfassung der neuen,
  ersetzten und ablaufbedingt zu löschenden Bilder samt Endbestand angezeigt.
  Bei Abbruch gibt es keine POST-/DELETE-Anfrage. Bei einem fehlgeschlagenen
  Upload wird kein ausgewähltes Altbild gelöscht. Löschen erfolgt erst nach
  erfolgreichem Upload aller ausgewählten neuen Dateien.
- **F11** Ein Klick auf „Status aktualisieren“ prüft den Cloud-/Brückenstatus,
  behauptet aber keine sofortige Geräteübertragung. Die Brücke gleicht ihre
  Sollvorgabe weiterhin selbstständig ab; „wartet auf Bestätigung“ bleibt
  sichtbar, bis ein Bericht die Übertragung bestätigt.
- **F12** Die mobile Ansicht hat keinen horizontalen Dokumentüberlauf,
  mindestens 44 CSS-px große Touch-Ziele für wesentliche Aktionen und einen
  beim Scrollen erreichbaren Aktionsbereich. Desktop behält die bisherige
  zweispaltige Dialogbedienung.
- **F13** Keine Angebots-, Layout-, Preis-, Druck-, Speicher- oder
  Designer-Eigenschaft wird entfernt oder zusammengelegt. Änderungen an
  Waagenbildern werden nicht still in CMS-Angebotsdaten gespeichert.

## Vorher-/Nachher-Mapping

| Vorhandene Funktion/Eigenschaft | Nach der Änderung |
|---|---|
| Einzelbild löschen im Kiosk mit Rückfrage | Bleibt erhalten; zusätzlich sichere mobile Mehrfachauswahl |
| Werbeart Vollbild/Dauerwerbung | Bleibt getrennt; Aktionen gelten nur für die aktuell gewählte Art |
| Liste, Reihenfolge, Miniatur, Status und Brückenpolling | Bleiben erhalten; mobile Refresh-Aktion lädt den aktuellen Zustand |
| Dateiwahl, Drag-and-drop, Kamera, Zwischenablage und Bildanpassung | Bleiben unverändert |
| CMS-Aktionsvorschau, Wochenplan, Plakat und Einzelbilder | Bleiben; nur Angebotsbilder erhalten die beschriebene Auswahl |
| „Alle“/„Keine“, gleichnamiger Ersatz, 99-Bilder-Grenze | Bleiben und gelten für die explizite Auswahl |
| Alte Dateien derselben Aktion werden ersetzt | Nur ausgewählte Ausgabepositionen werden ersetzt; nicht ausgewählte bleiben |
| Namespace-/Token-Schutz für Angebotsbilder | Bleibt und wird um serverseitige Aktions- und Ablaufprüfung ergänzt |
| Upload vor Löschung; Uploadfehler verhindert Löschen | Bleibt unverändert |
| Automatischer Brückenabgleich und getrennte Cloud-/Gerätestatus | Bleiben; manuelles Aktualisieren löst keinen vorgetäuschten Transfer aus |

## Testfälle

- **TC-WHM-01** Mobile Kiosk-Liste: „Aktualisieren“ lädt Liste/Status erneut,
  sendet aber weder POST noch DELETE.
- **TC-WHM-02** Mobile Mehrfachauswahl: Abbruch sendet nichts; Bestätigung
  löscht genau die ausgewählten Bilder der aktuellen Werbeart.
- **TC-WHM-03** Einzel-Löschen bleibt mit Rückfrage verfügbar; Upload,
  Kamera-/Zwischenablageauswahl und Großvorschau bleiben erreichbar.
- **TC-WHM-04** Mobile Angebotsdialog führt durch Auswahl, Altbildprüfung und
  Bestätigung; Artikelname/Preis, Vorschau, Auswahlzahl und Touch-Ziele sind
  sichtbar/erreichbar.
- **TC-WHM-05** Nicht ausgewählte neue Ausgabepositionen behalten ihre alten
  Dateien; ausgewählte Positionen ersetzen nur die passenden alten Dateien.
- **TC-WHM-06** Abgelaufene Dateien anderer Aktionen desselben `scale_scope`
  und derselben Waagenart sind vorausgewählt und abwählbar. Aktive/geplante
  Aktionsdateien, fremde Arten und nicht verwaltete Dateien bleiben abgewählt.
- **TC-WHM-07** API akzeptiert explizit abgelaufene, scopegleiche
  Angebotslöschung, lehnt aktive/geplante Fremdaktion, fremden Scope, fehlende
  Kennzeichnung, fehlende Authentifizierung und falsche Aktion ab.
- **TC-WHM-08** Kein DELETE vor erfolgreichem Abschluss aller ausgewählten
  POSTs; ein Uploadfehler lässt Altdateien unangetastet.
- **TC-WHM-09** Anzahl-/99-Grenze und Zusammenfassung stimmen bei Teil- und
  Vollauswahl; gleichnamige Uploads werden ersetzt, nicht doppelt gezählt.
- **TC-WHM-10** Statusaktualisierung zeigt „wartet“ bis zur Brückenbestätigung
  und meldet Fehler verständlich, ohne gespeicherte Auswahl still zu verlieren.
- **TC-WHM-11** Mobile, iPad, Desktop und Hochformat-Tablet: keine
  Dokumentbreite über Viewport, wesentliche Touch-Ziele mindestens 44 px;
  bestehende Waagen-, CMS-, Angebots- und Uploadtests bleiben grün.

## Validierung

- Die acht gefilterten `TC-WHM`-Playwright-Läufe bestanden in den Projekten
  Mobile, iPad mini, Desktop und Hochformat-Tablet.
- `tests/test_waage_relais_api.py` bestand vollständig, einschließlich der
  Autorisierungs- und Ablaufprüfungen.
- JavaScript-Syntaxprüfungen und `git diff --check` bestanden.
- Ein zusätzlicher Gesamtlauf beider Playwright-Specs wurde nicht
  abgeschlossen: Der mobile Test `TC-F16-01/02` lief in ein Timeout. Dieser
  Gesamtlauf wird daher nicht als bestanden gewertet.

## Nicht Teil dieser Änderung

- Einen sofortigen FTP-Befehl an die Waage senden oder den Pollmechanismus der
  Brücke verändern.
- Automatische Löschung ohne Bestätigung.
- Andere Werbearten, Wochenpläne, nicht verwaltete Dateien oder andere
  Umgebungen als Ablauf-Löschkandidaten freigeben.
- Änderungen am Desktop-Editor, Drucklayout, Waagenprofil, Produktdaten oder
  Vorlagenverhalten.
