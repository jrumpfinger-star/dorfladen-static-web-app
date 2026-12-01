# Designer: vier Reiter und kompakte Elementwerkzeuge

Freigegebene Grundlage: `mockups/designer-reiter-mockup.html`, inklusive
aller vorhandenen Getraenkeflyer-Elemente und Preisschild-Vorlage beim Preis.
Der Nutzer hat Umsetzung und TEST-Deployment auf `dev` beauftragt.

## F1 Navigation und Funktionserhalt

Plakat, Einzelflyer, Getraenkeflyer, Getraenke-Einzelflyer und deren
Waagenstandards erhalten Look, Vorlagen, Elemente und Ansicht.
Homepage- und Wochenplan-Konfiguration behalten ihre eigene Navigation.
Der Aktionseditor unter Angebote verwendet dieselben vier Gestaltungsreiter.
Seine Artikelpflege bleibt unter Elemente erreichbar, die uebergeordnete
Ausgabe-/Artikelnavigation bleibt erhalten. Telefon-Motivblatt und dessen
Ruecknavigation werden nicht ersetzt.

| Vorher | Nachher |
| --- | --- |
| Stil, Farbpalette, globale Farben, Hintergruende und Dekoration | Look |
| Eigene Vorlagen samt Name, Anlegen/Speichern, Laden und Loeschen | Vorlagen |
| Schrift-, Bild-, Preis-, Stattpreis- und Markerfelder | Elemente; bestehender eigener Eigenschaftenrahmen |
| Preisschild-Vorlage und Preisschildform | Elemente / Preis, nicht Gesamtvorlagen |
| Elementauswahl und Ausrichten/Verteilen | Elemente / vorhandene Elementliste |
| Drehen, Vergroessern/Verkleinern, Verschieben, Breite, Hoehe, Seitenverhaeltnis | Elemente / kompakte Werkzeuggruppe |
| Vorschauformat, Zoom, Aktualisieren, Auto und Hilfe | Ansicht; direkte Vorschau-Zoomleiste bleibt |
| Speichern, Verwerfen, Standard, Undo/Redo, Vollbild | bisherige erreichbare Aktionsorte |
| Dropdown "Element in der Vorschau" | entfaellt zugunsten der freigegebenen Elementliste |

Alle Datenfelder werden als dieselben DOM-Knoten weiterverwendet.
Keine Farbfelder fachlich zusammenlegen, keine neuen Schreibvorgaenge.
Objektfelder bleiben ausserhalb ihres aktiven Rahmens in einer internen
Feldbibliothek; kein zusaetzliches Gesamt-Preisformular unter der Elementliste.
Vorhandene Vorlagenlisten von Plakat/Einzelflyer einschliesslich Laden/Loeschen
muessen sichtbar bleiben. Die vorhandene Feldinventur prueft den Erhalt jedes
Feldschluessels vor/nach dem Aufbau.

TC-DR-F1-01: Exakt vier Reiter, per Maus, Tastatur und mobiler Auswahl bedienbar;
Feldinventur ohne verlorene Datenfelder, Navigation schreibt keine Daten.
TC-DR-F1-02: Preisvorlage beim Preis, Gesamtvorlagen mit Laden/Loeschen;
alle vorhandenen Elementtypen sind ueber die Liste erreichbar.

## F2 Kompakte Bedienung

Kurze Zahlenfelder stehen nebeneinander; Transformationsbuttons wachsen nicht
ueber die gesamte Spaltenbreite. Breite und Hoehe haben eindeutige Labels.
Seitenverhaeltnis und erreichbare Hilfe passen in dieselbe kompakte Gruppe.
Maustasten ab 600 px: 32 px hoch; Telefon/Touch: mindestens 44 px.
Einzeilige Reiter statt sechs grosser Kacheln in zwei Zeilen. Bei knapper
Containerbreite ersetzt die vorhandene Werkzeugauswahl die Reiter.
Die geteilte Arbeitsflaeche startet mit etwa 60 % Eingaben und 40 % Motiv.
Der Splitter bleibt verstellbar; bei schmalen Designstandards wird dieselbe
Aufteilung untereinander verwendet, statt der Vorschau pauschal 50 dvh zu geben.
In der gestapelten Telefonansicht bezieht sich der Motivanteil auf die
tatsaechliche geteilte Arbeitsflaeche (Ziel etwa 40 %, mindestens 35 %),
nicht auf die gesamte Fensterhoehe inklusive Kopf- und Werkzeugleisten.

TC-DR-F2-01: 375x667, 768x1024, 1280x800 und 686x1095 ohne Seitenueberlauf,
ueberlappende Felder oder abgeschnittene Labels. Breite/Hoehe teilen bei
ausreichend Platz dieselbe Zeile; Buttons halten die Bedienmasse ein.

## F3 Bestehende Bearbeitung

Elementliste und Motivklick oeffnen dieselben vorhandenen Eigenschaften.
Preis, Stattpreis und Marker behalten ihre eigenen Rahmen. Auswahl und
Ansichtswechsel aendern weder Werte noch Undo-Stand. Geometriewerkzeuge,
Mehrfachauswahl und Ausrichten bleiben wirksam.

TC-DR-F3-01: Liste und 250-ms-Motivklick oeffnen passende Eigenschaften;
erneutes Oeffnen, Wechsel und Schliessen verlieren keine Felder.
Der aktive Rahmen wird in den sichtbaren Werkzeugbereich gescrollt.
Undo/Redo und Ausgabezielwechsel behalten einen offenen Rahmen bei und
aktualisieren dessen Werte; bedingt unpassende Felder bleiben ausgeblendet.
TC-DR-F3-02: Breite/Hoehe und Transformation veraendern die Vorschau,
Undo/Redo und expliziter Speicherruecklauf bleiben wirksam.
TC-DR-F3-03: Sonder- und Getraenkeaktionen behalten Artikelpflege, alle
Elemente, eigene Vorlagen und Ausgabewechsel; Look und Elemente zeigen nur
zugeordnete Felder, Preisvorlage beim Preis. Kompakte Rahmen bleiben erreichbar.

## F4 Ziehgriffe und freie Bildbreite

Unter Angebote verkleinert und vergroessert Ziehen mit gedrueckter Maustaste das ausgewaehlte
Bild sichtbar, auch bei hohen Produktfotos und gedrehten Bildern. Eine
Bildanpassung darf nicht durch die automatische Ausgangs-Einpassung aufgehoben
werden. Ein Klick ohne Bewegung bleibt eine reine Auswahl.

Bei freiem Seitenverhaeltnis aendern seitliche Griffe nur die Breite;
der Eckgriff kann Breite und Hoehe getrennt aendern. Bei festem Verhaeltnis
skaliert der Eckgriff proportional. Das gilt auch fuer CMS-Wochenmotive in
Sonderaktionen, nicht nur fuer native Getraenkemotive. Bestehende Motive
ohne getrennte Breiten-/Hoehenwerte behalten ihre bisherige Ausgangsgroesse.
Die Werte bleiben je Ausgabeziel getrennt, funktionieren mit Undo/Redo
und nach explizitem Speichern/erneutem Oeffnen. Keine neuen Schreibzugriffe.

TC-DR-F4-01: Sonder- und Getraenkeaktion mit Sammel-/Einzelflyer:
echte, zeitlich gestreckte Maus-Ziehfolgen verkleinern und vergroessern;
seitliche Griffe aendern nur die Breite.
TC-DR-F4-02: Sonder- und Getraenkeaktion, jeweils Sammel-/Einzelflyer:
hohes Produktbild, langsames Ziehen, freie Breite/Hoehe, feste Proportion,
gedrehte Auswahl; Pixel und echte Render-Geometrie aendern sich gemeinsam.
TC-DR-F4-03: Undo/Redo stellt die Ausgangs-/Zielmasse wieder her;
Speicherruecklauf und erneutes Oeffnen erhalten die geaenderten Masse,
ohne andere Artikel oder Ausgabeziele zu veraendern.
Alle vier Zielansichten werden geprueft; am Telefon darf fuer das Ziehen
bewusst zur Motivansicht gewechselt werden.
Die Designstandards werden nicht umgestaltet, sondern nur auf Nebenwirkungen
an den gemeinsam verwendeten Griffen geprueft.

## F5 Eigenschaftenrahmen nach Mockup

Freigegebene Grundlage: `mockups/preisschild-panel-mockup.html`
(Preisschild-Panel mit Dropdown-Vorlage), vom Nutzer auf alle
Eigenschaftenrahmen erweitert (Schrift, Bild, Stattpreis, Ersparnismarker).

Regeln fuer das Preisschild-Panel und alle geoeffneten Objekt-Rahmen:
Beschriftung gehoert direkt zu ihrem Feld; Farbzeilen sind gleich grosse
Knoepfe mit Farbname und Farbfeld, der Hex-Code steht nur als Quickinfo
auf dem Farbfeld, nicht als Text im Panel. Slider-Werte stehen rechtsbündig
in der Beschriftungszeile, der Regler darunter in voller Breite. Zahlenfelder
nutzen die volle Breite. Das Preisschild-Panel gliedert sich in „Vorlage und
Form“, „Farben“, „Form und Maße“, „Ersparnismarker“ sowie die Aufklappbereiche
„Stattpreis“ und „Feineinstellungen · Position“; leere Bereiche entfallen.
Preis-Rahmen zeigen das gruppierte Panel komplett, damit Vorlage, Farben und
Masze zusammen bleiben. Vorlage bleibt ein Dropdown. Kein Feld entfaellt oder
wird fachlich zusammengelegt; Werte, Undo und Speichern bleiben unveraendert.
Kurze Eigenschaftenlabels bleiben im Kontext knapp (z. B. „Vorlage“ und
„Form“). Zusammenpassende kurze Felder stehen auch auf dem Telefon nebeneinander,
wenn Beschriftung, Auswahlwert und Trefferflaeche vollstaendig passen; lange
Auswahllisten duerfen die ganze Zeile nutzen. Der aktive Inhalt bleibt ohne
Seiten- oder horizontalen Ueberlauf intern erreichbar.

TC-DR-F5-01: Plakat-, Einzelflyer- und Getraenkestandard: Panelgruppen,
Hex-freie Farbzeilen mit Quickinfo, Slider-Wert in der Kopfzeile, keine
Feldinventar-Aenderung vor/nach dem Oeffnen und Schliessen.
TC-DR-F5-02: Sonder- und Getraenkeaktion: Preis- und Stattpreis-Rahmen
zeigen dieselben Regeln; bedingt unpassende Felder bleiben ausgeblendet,
Live-Pixel und Undo bleiben wirksam.
TC-DR-F5-03: Alle vier Zielansichten ohne Seitenueberlauf oder
ueberlappende Felder; bestehende Klick-, Zieh- und Speicherpruefungen
bleiben gruen.
TC-DR-F5-04: Am Telefon bleiben kurze Feldnamen einzeilig, Vorlage und Form
nutzen zwei Spalten, lange Auswahllisten behalten genug Breite, und das aktive
Eigenschaftenfenster bleibt intern vollstaendig bedienbar.
