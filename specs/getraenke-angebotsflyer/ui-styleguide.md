# Mobiler UI-Styleguide

Dieser Styleguide wurde anhand des interaktiven Mockups
`mockups/ui-styleguide-approval.html` freigegeben und ist die verbindliche
mobile Produktionsreferenz. Er basiert auf
`mockups/angebote-gestaltung-ohne-reiter-mockup.html` und dem aktuellen
Angebotsgestaltungs-Mockup. Aeltere Designer-Karten, Reiterleisten und
abweichende Einzellayouts sind keine Referenz.

## Aufbau

Jede mobile Gestaltungsseite verwendet dieselben Komponenten in derselben
Reihenfolge:

1. **Kopfzeile:** kompakter Zurueck-Button und Titel/Kontext.
2. **Kontextzeile:** eine Flyer-/Ziel-Pill plus Zoom und weitere Vorschauaktion.
3. **Vorschau:** freie, vollflaechige Motivflaeche; keine dauerhaft daneben oder
   darueber gestapelten Werkzeuge und keine schwebende Aktionsleiste ueber dem
   Motiv. Verschieben, Skalieren und Drehen liegen direkt in den passenden
   Eigenschaften, insbesondere im Bereich „Position“.
4. **Eigenschaftenblatt:** ueberlagert die Vorschau und folgt der Auswahl.
   `peek` und `expanded` sind die Zustaende. `expanded` passt seine Hoehe dem
   Inhalt an und waechst nur bei Bedarf bis maximal 50 Prozent der sichtbaren
   Hoehe; bei mehr Inhalt scrollt nur der Eigenschaftenbereich.
5. **Blattinhalt und Bereichs-Chips:** der Eigenschaftsbereich waechst vom
   Kopf nach oben und scrollt; die Bereichs-Chips sitzen fix am unteren Rand
   des Blatts, direkt ueber der Hauptleiste.
6. **Hauptleiste:** dauerhaft erreichbare Aktionen; sie bleibt unter dem Blatt
   sichtbar.

Auf Telefonen gibt es keine globale mobile Reiterleiste am Kopf. Kontextbezogene
Bereichs-Chips liegen fix am unteren Blattrand; Seiten-/Vorlagenwerkzeuge liegen
in passenden Blattgruppen oder im Kontextmenue. Bei einer
Objektauswahl zeigt das Blatt nur passende Eigenschaften; Transformations-
funktionen liegen in der jeweiligen Eigenschaftsgruppe statt in einer
schwebenden Leiste ueber der Vorschau. Auswahl- und Mehrfachaktionen bleiben
auch bei geoeffneten Objekteigenschaften im Eigenschaftenbereich erreichbar,
ohne die Vorschau zu ueberdecken. Bei
Mehrfachauswahl zeigt es Anzahl und gemeinsame Aktionen. Ohne Auswahl bleiben
Seitengestaltung und Vorlage erreichbar.

Eigenschaften nutzen die Blattflaeche ergonomisch: Beschriftung und Eingabe
stehen kompakt zusammen; Position, Groesse und Drehung verwenden Inline-
Stepper. Ein Zweispaltenraster ordnet Transformationsfelder platzsparend an.
Bei schmalen Ansichten stehen die Beschriftungen oberhalb der kompakten
Stepper; die Tasten bleiben mindestens 44 px gross und die Werte nahe bei den
Tasten. Redundante Statuszeilen entfallen.
Die Darstellung bleibt lesbar, Touch-Ziele mindestens 44 px und nur der
Eigenschaftsinhalt scrollt. Auf niedrigen Aufloesungen bleibt die gesamte
Shell im sichtbaren Viewport; seltene Aktionen wandern in das Mehr-Menue,
sichtbare Kurzlabels behalten eindeutige Accessible Names.

Bei 320x480 und 375x667 bleiben Kopf, Zielzeile, untere Bereichs-Chips und
Hauptleiste erreichbar. Das Blatt waechst dynamisch nur so hoch wie seine
Eigenschaften es erfordern, maximal jedoch auf 50 Prozent der sichtbaren
Hoehe. Aendern sich Inhalt oder Viewport, passt sich die Blattgroesse an; nur
bei begrenzter Maximalhoehe scrollt der Eigenschaftsinhalt intern. Die
Mockup-Auswahl zwischen Angebot und Design gehoert zur Abnahmeseite, nicht zur
Produkt-UI.

## Vorgeschlagene Tokens

Die Werte sind ein Vorschlag fuer das Abnahme-Mockup. Nach Freigabe werden sie
zentral in `static-site/css/angebote-ui.css` gepflegt und nicht je Seite neu
definiert.

| Token | Wert | Verwendung |
|---|---:|---|
| `--an-ui-brand` | `#195b43` | Primaeraktion, aktive Auswahl |
| `--an-ui-brand-strong` | `#173c30` | Kopfzeile, Haupttext |
| `--an-ui-brand-soft` | `#e3efe4` | aktive Pill und Auswahlflaeche |
| `--an-ui-page` | `#f0f3ee` | Seiten-/Vorschauhintergrund |
| `--an-ui-surface` | `#ffffff` | Blatt, Pill, Aktionsflaeche |
| `--an-ui-text` | `#173c30` | primaerer Text |
| `--an-ui-muted` | `#6b7c70` | Kontext und Hilfstext |
| `--an-ui-line` | `#dce6de` | Begrenzung und Trennlinie |
| `--an-ui-focus` | `#ac7624` | Tastaturfokus |
| `--an-ui-tap-min` | `44px` | Mindest-Trefferflaeche |
| `--an-ui-radius-*` | `10px / 14px / 18px` | Kontrolle / Blatt / Karte |

Schrift ist System-UI. Farben, Abstaende, Radien und Schatten werden ueber
Tokens oder gemeinsame Komponenten geregelt.

## Gemeinsame Komponenten

`static-site/js/angebote-ui.js` stellt den gemeinsamen Blattkopf und den
Zustandswechsel fuer Angebot und Design bereit. `static-site/css/angebote-ui.css`
enthaelt die gemeinsamen Tokens sowie Basisstile fuer Blattkopf, Zeile,
Griff, Umschalter und Fussbereich. Beide Fachmodule verwenden dieselbe
Blattkopf-Komponente (`.an-ui-sheet-head`) und dieselbe Zustandslogik; Inhalt,
Kontext, Vorschau und Fachaktionen bleiben in ihren jeweiligen Modulen.

Die gemeinsame Komponente nimmt Titel, Kontext und bestehende Controls als
Text bzw. Slots entgegen. Handler, IDs, Formularwerte und Speicherwege bleiben
bei den Fachmodulen; die gemeinsame Komponente erzeugt keine zweite Daten-
oder Aktionslogik. Neue gemeinsame Shell-Elemente werden zuerst hier
zentralisiert und duerfen nicht als abweichende Einzelvarianten entstehen.

## Bedienbarkeit und Barrierefreiheit

- Interaktive Flaechen sind mindestens `44px` gross; auf Touch ist Abstand
  zwischen benachbarten Aktionen sichtbar.
- Zustandswechsel haben sichtbare aktive/deaktivierte Zustaende und passende
  Accessible Names; Farbe ist nie das einzige Signal.
- Fokus ist sichtbar. Kontextmenues und Auswahlblaetter behalten Escape- und
  Tastaturbedienung.
- Text und wesentliche Aktionen werden nicht abgeschnitten. Bei wenig Breite
  werden kurze sichtbare Labels verwendet, Accessible Names bleiben eindeutig.
- Die Vorschau bleibt bei geoeffnetem Blatt sichtbar; Blattinhalt und
  Elementlisten scrollen innerhalb ihrer Flaeche.
- Tablet/Desktop behalten die geteilte Arbeitsanordnung. Die Werkzeugspalte
  bleibt standardmaessig schmaler und ist auf hoechstens die Haelfte der
  Arbeitsflaeche begrenzt, damit die Vorschau mindestens ebenso viel Platz hat.

## Aenderungsregel und Abnahme

UI-Aenderungen an Angebot oder Design muessen zuerst diese Komponenten und
Tokens verwenden. Neue Einzelregeln sind nur zulaessig, wenn der konkrete
Inhalt es erfordert und sie die gemeinsamen Komponenten nicht duplizieren.
Nach einer Aenderung werden Angebot und Design nebeneinander auf
`375x667`, `320x480`, `768x1024` und `1280x800` geprueft; mobile Screenshots
werden gegen das freigegebene Mockup verglichen.
