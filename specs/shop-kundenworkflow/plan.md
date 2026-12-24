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
