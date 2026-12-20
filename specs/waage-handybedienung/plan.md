# Plan: Mobile Waage Bedienung

## Ansatz

Die bestehenden Kiosk- und CMS-Waagenkomponenten werden gezielt erweitert,
statt einen zweiten Transfermechanismus einzuführen. Im Kiosk kommen eine
explizite Aktualisierung und Mehrfachauswahl mit Bestätigung hinzu. Im
CMS-Angebotsdialog werden Auswahl, Löschprüfung und Bestätigung auf kleinen
Ansichten als geführte Schritte dargestellt; Desktop behält seine bestehende
Ansicht. Die Transferlogik aktualisiert nur ausgewählte Ausgabepositionen und
schlägt zusätzlich abgelaufene Angebotsbilder derselben Waagenart und
Umgebung vor.

Die Backend-Prüfung validiert Aktionszuordnung, Ablaufstatus, Umgebung,
Authentifizierung und Freigabe unabhängig von den Browserdaten. Schreibfolge
bleibt Upload aller ausgewählten Bilder, danach erst Löschungen.

## Datei-/Komponentenplan

| Bereich | Geplante Änderung |
|---|---|
| `static-site/js/kiosk-werbebilder.js` | Kiosk-Aktionsleiste, Mehrfachauswahl, Statusrefresh und Sammellöschbestätigung |
| `static-site/js/kiosk-werbebilder.js` Transferdialog | Auswahlzustand, mobile Schritte, Ausgabepositionsabgleich, abgelaufene Kandidaten |
| `api/waage-werbebilder/__init__.py` | Scope-, Aktions- und Ablaufprüfung für Angebots-POST/DELETE |
| `api/shared/waage.py` | Testbare Scope-, Aktions- und Ablaufregeln; keine Änderung des Brückenprotokolls |
| `static-site/js/angebote-editor.js` | Angebotskennung an verwaltete Transferoptionen weitergeben |
| `tests/cms-waage-werbung.spec.js` | Auswahlschritte, Seitenpositions-Teilupdate, Ablaufvorauswahl und Aktionsparameter |
| `tests/kiosk-werbebilder.spec.js` | Refresh, Multi-Delete, Teilfehler und Auswahlzustand |
| `tests/test_waage_relais_api.py` oder fokussierter API-Test | Scope-/Aktion-/Ablauf-Autorisierung und Negativfälle |
| `specs/waage-handybedienung/` | SDD-Spezifikation, Aufgaben und Testnachweise |
| direkt betroffene Kiosk-/Waagen-Specs | Verweise auf neue Anforderungen und unveränderte Systemverträge |

## Sicherheits- und Verhaltensentscheidungen

- „Aktualisieren“ lädt den Serverstatus; es löst keinen direkten Brückentransfer
  aus und zeigt dessen asynchronen Status unverändert an.
- Ablaufkandidaten stammen ausschließlich aus der serverseitig zurückgegebenen
  Liste der verwalteten Angebotsbilder. Für die Löschung muss der Server den
  Ablauf erneut anhand des Datums und des aktuellen Namespace bestätigen.
- Nicht ausgewählte Angebotsausgaben bleiben bestehen. Die Dateinummer wird
  als Ausgabeposition abgeglichen; identische neue Dateinamen werden ersetzt.
- Tests verwenden ausschließlich Fixture-/Fake-Daten und blockieren echte
  Angebotsschreibzugriffe.
- Gemeinsame UI-Tokens, bestehende Dialoge und Statusfarben wiederverwenden.
  Keine Funktion oder Eigenschaft außerhalb des freigegebenen Waagenablaufs
  zusammenlegen oder entfernen.

## Umsetzungskontrollen

1. Erst Spezifikation und vollständige Testfälle festlegen.
2. Mobile Kioskbedienung und CMS-Auswahl implementieren.
3. API-Autorisierung der ablaufbedingten Löschung ergänzen.
4. Gezielte API- und Playwrightfälle auf mobile, iPad, Desktop und
   Hochformat-Tablet ausführen; bestehende Waagenfälle regressionsprüfen.
5. Arbeitsbaum und Differenz prüfen. Bereitstellung/Push nur auf gesonderten
   ausdrücklichen Auftrag.
