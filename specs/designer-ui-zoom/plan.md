# Designer-Ansichtsmaßstab — Plan

**Spezifikation:** [spec.md](./spec.md)

**Status:** Isolierter Versuch F4 auf dev/TEST veröffentlicht und lokal sowie
auf TEST geprüft. Die nachfolgenden allgemeinen Integrationsvorschläge für F1–F3
bleiben zurückgestellt.

## Isolierter Versuch (F4)

- Eine eigene Testseite enthält unverkleinerte Beispiel-/Maßstabssteuerung
  und zwei getrennte Editorframes. Die Frames bleiben beim Beispielwechsel
  erhalten; die Entwürfe sind nur im Arbeitsspeicher vorhanden.
- Ein dediziertes Editordokument lädt die vorhandenen Styles und
  `angebote-editor.js` mit seinen gemeinsamen Komponenten. Ein nur dort
  geladener Adapter verwendet den bestehenden `CMSAngebote.mount`- und
  Dataverse-Adaptervertrag, um Beispieldaten zu öffnen und ausschließlich im
  Arbeitsspeicher zu speichern. Keine Änderungen an den Originalmodulen.
- Lebensmittel erhalten die bestehende CMS-Wochenvorlage aus
  `WochenangeboteRenderer.CFG_DEFAULTS`; Getränke verwenden den nativen
  Getränkesammelflyer. Produktbilder werden im Browser als PNG erzeugt und
  über den vorhandenen Bildcache registriert. Die zufällige Papiertextur
  bleibt nur im Beispieldatensatz ausgeschaltet, damit echte Änderungen
  und ihre Rücknahme auch pixelgenau vergleichbar sind.
- CSS-`zoom` wirkt nur auf den isolierten Frame. Der Rahmen bleibt passend
  zum verfügbaren Fenster; der Editor erhält entsprechend mehr virtuelle
  CSS-Fläche. Die vorhandenen responsiven Grenzen dürfen greifen.
- Der Maßstab ist ausschließlich unter 600 CSS-Pixeln äußerer Fensterbreite
  aktiv, entsprechend der bestehenden Handygrenze. Ein `matchMedia`-Listener
  blendet Auswahl und Reset ab 600 Pixeln aus und setzt auf 100 % zurück.
  Eine passende CSS-Mediaregel sichert den unverkleinerten Frame zusätzlich
  ab. Die virtuelle Framebreite entscheidet nicht über diese Freigabe.
  Größenwechsel erhalten die vorhandenen Frames und ihre Bearbeitung.
- Der Frame darf nur eigene statische Ressourcen und erzeugte Bilddaten
  laden. CSP `connect-src` beschränkt Verbindungen auf erforderliche lokale
  Bildressourcen; ein seitenlokaler Request-Adapter beantwortet ausschließlich
  die expliziten Demo-Lesepfade. Unbekannte oder schreibende Live-Funktionen
  werden ausdrücklich gesperrt.
- Die Testseite lädt weder CMS-Authentifizierung noch Service Worker und
  schreibt keine regulären Browser-Speicherschlüssel.

### Zusätzliche Dateien für den Versuch

| Pfad | Zweck |
| --- | --- |
| `static-site/designer-spielwiese.html` | Eigenständige Testseite mit Beispiel- und Maßstabsauswahl |
| `static-site/designer-spielwiese-editor.html` | Isolierter Einstieg in die echten Editor-Komponenten |
| `static-site/js/designer-spielwiese.js` | Teststeuerung und nur hier aktive In-Memory-Adapter |
| `static-site/css/designer-spielwiese.css` | Testhülle, ohne Überschreibung der Original-Designerregeln |
| `tests/designer-spielwiese.spec.js` | Echte Objekt-/Canvas-/Verlaufstests und Netzwerkisolation |

Die mit dem Hauptchat abgeglichenen Änderungen an `cms.js` und `angebote.css`
bleiben unangetastet. Referenz der lokalen Prüfung ist dessen dev-Stand
`0a9ace71`; die Spielwiese ist als separater Einstieg mit `3e37741c`
veröffentlicht, ohne diese Originaldateien zu verändern.

### Abnahme des Versuchs

TC-F4-01..05 mit dem vorhandenen Playwright-Runner auf den vier expliziten
Projekten durchführen: alle Maßstäbe nur auf Smartphonebreite, Desktop und
Tablets unverändert bei 100 %. Die Grenze bei 599/600 Pixeln und
Fensterwechsel mit bearbeitetem Entwurf prüfen. Eine zusätzliche
300×534-Prüfung ist eine schmale Layoutsimulation, keine echte
Android-Systemzoom-Abnahme. Nach lokalem Funktionstest die Seite öffnen.
Die inzwischen erteilte Freigabe erlaubt ausschließlich die separate
Spielwiese auf dev/TEST: eigene Einstiege, eigenes JS/CSS, eigener Test und
zugehörige SDD-Dokumente. Kein altes Mockup, kein Originaldesigner, kein PROD.

## Verfassungskonformität

- Spec ist vorhanden und enthält keine ungeklärten Platzhalter.
- Die bewusste Abweichung von der automatischen Zoom-/Schriftrespektierung
  ist auf einen manuell gewählten Designer-Maßstab begrenzt und ausdrücklich
  in der Spec dokumentiert.
- Browser- und Systemzoom bleiben unangetastet.
- Keine Geheimnisse, API-Änderungen oder Live-Datenänderungen.
- Alle vier Projekt-Viewports und Android-Systemanzeigegrößen werden geprüft.

## Technischer Ansatz

Die vorhandene gemeinsame Designeroberfläche erhält einen kleinen,
zugänglichen Maßstabsschalter. Eine gemeinsame UI-Hilfe liest und validiert
den browserlokalen Wert, wendet ihn nur auf die Designer-Shell an und stellt
ihn zurück. Die bestehende Feld-/Preview-Architektur bleibt zuständig; nach
Maßstabwechsel wird die Vorschau über den vorhandenen Größen-/Resize-Pfad
neu eingepasst.

Der Wert ist Präsentationszustand, nicht Motivzustand. Er darf keine
fachlichen Change-Handler, History-Adapter, Speicheraktionen oder
Export-Renderer auslösen. Keine automatische Ableitung aus
`devicePixelRatio`, `visualViewport` oder vermeintlicher Systemzoom-Erkennung.

## Entscheidungen

| Thema | Optionen | Entwurf |
| --- | --- | --- |
| Steuerung | Automatisch, manuell oder beides | Manuell; Browser können Systemanzeige nicht zuverlässig erkennen |
| Maßstäbe | Stufen oder freier Regler | 100/90/80/70 % als kompakte, zugängliche Stufen |
| Standard | Kleinster Wert oder neutraler Start | 100 %; kein unerwarteter Größenwechsel |
| Speicherung | Server/Konto, Sitzung oder lokal | `localStorage`; unabhängig pro Browser, kein API-/Benutzerdatenvertrag |
| Geltungsbereich | Ganze Website oder Designer | Nur die gemeinsame Designeroberfläche |
| Vorschau | Unabhängig lassen oder neu einpassen | Bestehende Preview-Resize-/Fit-Logik nutzen; Motiv und Export unverändert |
| Anordnung | Umstrukturieren oder erhalten | Vorhandene Anordnung erhalten |

Alle Werte in der Tabelle sind Vorschläge zur Mockup-Abnahme.

## Architektur

1. Maßstabsschalter in der gemeinsamen Designer-Werkzeugleiste.
2. Gemeinsame Präsentationshilfe verwaltet erlaubte Werte und lokale
   Persistenz.
3. Die Designer-Shell wendet den Maßstab an; Fachadapter und Motivcanvas
   verwenden unverändert ihre vorhandenen Daten- und Speicherpfade.
4. Vorhandene Resize-/Fit-Mechanik aktualisiert die Vorschau.

## Dateiänderungskarte

| Pfad | Änderung | Zweck |
| --- | --- | --- |
| `static-site/js/angebote-ui.js` | Bestehende gemeinsame UI-Hilfe erweitern | Maßstabsauswahl und lokale Persistenz |
| `static-site/js/angebote-editor.js` | Gemeinsamen Schalter anbinden | Angebotsgestaltung |
| `static-site/js/angebote-design.js` / `static-site/cms.js` | Gemeinsame Workspace-Mounts anbinden, falls nicht bereits über `AngeboteUI` abgedeckt | Unterstützte CMS-Designer |
| `static-site/css/angebote.css` / `static-site/css/angebote-ui.css` | Maßstab und kompakte Werkzeugsteuerung gestalten | Kein horizontaler Dokumentüberlauf |
| `tests/*designer*ui-scale*.spec.js` | Isolierte Browsertests ergänzen | Maßstäbe, Darstellung, Preview- und Speicherisolation |
| `docs/ui-designstandard.md` | Nur bei bestätigter Abweichung gezielt ergänzen | Manuelle, lokale Designer-Ausnahme dokumentieren |
| `specs/designer-ui-zoom/*` | Spec, Plan, Tasks aktuell halten | Rückverfolgbarkeit |

Die konkreten Mounts sind vor Implementierung gegen den aktuellen `dev`-Stand
zu bestätigen. Bereits vorhandene uncommittete Änderungen in
`static-site/css/angebote.css` und `static-site/cms.js` werden integriert,
nicht überschrieben.

## Teststrategie

- **Komponententests:** lokale Speicherung, erlaubte Werte, ungültige Werte,
  Zurücksetzen und Unabhängigkeit von Angebots-/Historydaten.
- **Playwright:** jede Stufe, aktiver Reiter/Objekt, Live-Preview, Fokus,
  Payload, Exportbild und horizontaler Überlauf.
- **Viewports:** 375×667, 768×1024, 1280×800 und 686×1095.
- **Android:** reale Anzeigegröße normal/erhöht, Bildschirmtastatur,
  Touchbedienung und Systemzoom; CSS-Pixelmessung allein reicht nicht.
- **Regression:** bestehende Designer-/Angebotsspezifikationen auf vier
  Projekten; keine Live-Schreibzugriffe.

## Risiken und Gegenmaßnahmen

| Risiko | Auswirkung | Gegenmaßnahme |
| --- | --- | --- |
| Systemzoom ist nicht zuverlässig erkennbar | Falsche automatische Gegenkorrektur | Keine automatische Erkennung; bewusste Nutzerauswahl |
| Kleiner Maßstab verkleinert Schrift und Touchflächen | Erschwerte Bedienbarkeit | Smartphone-Abnahme mit echter Anzeigegröße; Maßstab nicht automatisch anwenden |
| CSS-`zoom`/Alternative verändert Layout- oder Preview-Geometrie | Überlauf, falsche Trefferflächen oder falsche Vorschau | Gemeinsame Shell isolieren; auf Zielbrowsern prüfen; kein Transform-only Fallback ohne Layoutmaß |
| Browserzoom und App-Maßstab wirken gleichzeitig | Unerwartete Größe | Faktoren getrennt halten, jederzeit 100 % zurücksetzen |
| Uncommittete Änderungen in den Ziel-Dateien | Nutzerarbeit könnte verloren gehen | Änderungen vorher/nachher integrieren und nur gezielte Hunks bearbeiten |

## Rollout

Für F4 ist die Veröffentlichung der getrennten Spielwiese auf dev/TEST
freigegeben. Über den bestehenden dev-Workflow veröffentlichen, anschließend
dieselben Playwright-Fälle gegen TEST ausführen und die ausgelieferten neuen
Ressourcen prüfen. Keine Originaldateien oder fremden Änderungen mitnehmen.
F1–F3 und PROD sind nicht freigegeben.
