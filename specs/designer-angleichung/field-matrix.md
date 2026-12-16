# Feld- und Funktionsmatrix: CMS-Designer auf `dev`

Stand: Code-Inventur und isolierte Browser-Fixture-Tests auf lokalem Branch
`dev`; keine Live-Daten geladen und keine Live-Schreibpfade getestet.
Die Inventur unterscheidet statische HTML-Felder von dynamisch erzeugten
Controls. Die 210 statischen Eingaben/Selects sind vollständig nach den
CMS-ID-Präfixen erfasst; Aktionsbuttons, Vorschau-DOM und dynamische Controls
sind darin nicht mitgezählt.

## 1. Statische Felder

Notation: `id:type[min..max]`. Nicht angegebene Grenzen sind im Markup nicht
als `min`/`max` gesetzt. Optionswerte stehen in `cms.html`; Standardwerte
kommen aus den genannten Konfigurationsobjekten bzw. geladenen Overrides.

### Homepage global — 28 Controls

- Farben/Verläufe: `hcfg-priColor:color`, `hcfg-priColor2:color`,
  `hcfg-priColorDir:select`, `hcfg-priColorPct:range[10..90]`,
  `hcfg-priHover:color`, `hcfg-priHover2:color`,
  `hcfg-priHoverDir:select`, `hcfg-priHoverPct:range[10..90]`,
  `hcfg-accColor:color`, `hcfg-accColor2:color`,
  `hcfg-accColorDir:select`, `hcfg-accColorPct:range[10..90]`,
  `hcfg-bgColor:color`, `hcfg-bgColor2:color`,
  `hcfg-bgColorDir:select`, `hcfg-bgColorPct:range[10..90]`,
  `hcfg-textColor:color`.
- Hero/Website: `hcfg-heroOverlay:range[0..100]`,
  `hcfg-heroFontSize:range[1.2..3.5,step 0.1]`,
  `hcfg-baseFontSize:range[12..20]`,
  `hcfg-borderRadius:range[0..24]`.
- Sichtbarkeit: `hcfg-showTopbar:checkbox`,
  `hcfg-showPromoBar:checkbox`, `hcfg-showMeatPromo:checkbox`,
  `hcfg-showDoGehIHi:checkbox`, `hcfg-showInfoCards:checkbox`,
  `hcfg-showWhatsApp:checkbox`, `hcfg-showCookie:checkbox`.
- Defaults: `HPCFG_DEFAULTS` in `cms.js`. Vorschau-/Datenadapter:
  `hpCfgReadUI` / `hpCfgApplyUI` und Homepage-Vorschau.
- Persistenz: `hp_design_config`; Custom Defaults separat unter
  `hp_design_config_defaults`. Die vier Abschnitts-Speicherbuttons und
  „Als Standard speichern“ verwenden denselben Handler und speichern
  standardmäßig das gesamte `hp_design_config`-Objekt. Ist eine Wochenplan-
  Vorlage geladen, aktualisiert „Speichern“ stattdessen diese Vorlage in
  `wp_design_presets`; „Als Standard speichern“ bleibt davon getrennt.
- Offline-Fixture-Nachweis: `heroOverlay`, `heroFontSize`, `showTopbar`,
  `priColor`, Basis-Schrift und Radius aktualisieren die lokale Homepage-
  Vorschau unmittelbar; Änderungen erzeugen dabei keinen
  `hp_design_config`-Schreibaufruf. Die bestehende reguläre Homepage wendet
  `showTopbar=false` und Farbverlaufswerte beim erstmaligen API-Laden weiterhin
  nicht an: `app.js` initialisiert Sichtbarkeits-/Gradient-CSS vor dem
  asynchronen CMS-Config-Abruf und wendet diese Werte nach `applyHeroCfg`
  nicht erneut an. Dieser Produktions-Ladebefund ist von der neuen lokalen
  Vorschau getrennt und wurde nicht geändert.

#### Kompakte Homepage-Farben: Vorher/Nachher

| Bestand | Neuer Ort und Erhalt | Nachweis |
| --- | --- | --- |
| Fünf Grundfarben | Dieselben `hcfg-*`-Inputs in beschrifteten gemeinsamen Farbzeilen; kleine Farbmuster statt voller Farbbalken. | TC-F4-02, TC-F12-01 |
| Vier Verlaufsschalter | Weiter je Farbe erreichbar; zugänglicher Name nennt die zugehörige Farbe. | TC-F4-03 |
| Zweite Farbe, Richtung, Farbstopp und Verlaufsbild | Dieselben IDs und Handler innerhalb der jeweiligen Farboption; beim Abschalten weiterhin ausgeblendet, nicht gelöscht. | TC-F4-03 mit Preview- und Payloadprüfung |
| Abschnitts- und Standardspeicherung | Vorhandene Aktionen bleiben getrennt erreichbar; unveränderter Schlüssel `hp_design_config` samt Verlaufswerten. | TC-F4-03, TC-F11-01/TC-R10-01 |
| Sichtbare Hexausgabe | Auf Nutzerwunsch aus gemeinsamen Farbzeilen entfernt; native Farbwerte und Quickinfo bleiben erhalten. | TC-F4-02; gemeinsamer Sechs-Designer-Farbtest |
| Platznutzung | Eine Spalte unter 440 px Werkzeugbreite, zwei ab 440 px, drei ab 720 px; Reaktion auch auf Splitterbewegungen. Alte CMS-Karten-Schriftverkleinerung gilt nicht mehr für die migrierten Farbcontrols. | TC-F4-02 auf vier Zielansichten; höchstens 300 px Inhaltshöhe ohne aktive Verläufe, mindestens 14 px Maus-/16 px Touch-Beschriftung |

Die Homepage-Suite besteht mit 16/16 isolierten Tests über vier Viewports.
Zusätzlich bestehen der gemeinsame Farb-/History-Test über sechs Designer
und drei gezielte Wochenplan-Waagenregressionen auf Desktop. Sämtliche
Schreibprüfungen verwenden lokale API-Fixtures; Screenshots enthalten keine
Live-Daten. Die Schriftauswahl wurde nicht erweitert: Die vorhandenen
Desktop- und Waagen-Mockups bieten dieselben vier Familien wie der Bestand.

### Wochenplan allgemein — 23 Controls

- Kompatibilitäts-/verdeckte Felder:
  `hcfg-wpHeaderFrom:hidden`, `hcfg-wpHeaderTo:hidden`,
  `hcfg-wpDishColor:hidden`, `hcfg-wpPriceColor:hidden`,
  `hcfg-wpStripeColor:hidden`, `hcfg-wpDayColor:hidden`.
- Vorlage/Anzeige: `hcfg-wpHomeTemplate:select`,
  `hcfg-wpShowCard:checkbox`, `hcfg-wpShowOeko:checkbox`,
  `hcfg-wpShowVorbestell:checkbox`, `hcfg-wpShowPhone:checkbox`,
  `hcfg-wpShowWaShare:checkbox`, `hcfg-wpShowWaInfo:checkbox`,
  `hcfg-wpDishFontSize:range[10..24,step 1]`,
  `hcfg-wpPriceFontSize:range[10..24,step 1]`,
  `hcfg-wpFlyerTemplate:select`,
  `hcfg-wpCanvasDaySize:range[10..22,step 1]`,
  `hcfg-wpCanvasDishSize:range[10..22,step 1]`,
  `hcfg-wpCanvasPriceSize:range[10..22,step 1]`,
  `hcfg-wpHintColor:color`, `hcfg-wpFooterColor:color`,
  `hcfg-wpHintOpacity:range[10..100,step 5]`,
  `hcfg-wpFooterOpacity:range[10..100,step 5]`.
- Defaults: `HPCFG_DEFAULTS`; template-specific fallback/override data:
  `WP_TPL_COLOR_DEFAULTS`, `wpTplColors`. Vorschau: Wochenplan Homepage/Flyer
  renderer and `AngeboteDesign.mountWeek`.
- Persistenz: `hp_design_config`; Vorlagen separat unter
  `wp_design_presets`.

### Wochenplan-Templatefarben — je 9 Controls

- Homepage:
  `hcfg-wpTpl-home-wpHeaderFrom:color`,
  `hcfg-wpTpl-home-wpHeaderTo:color`,
  `hcfg-wpTpl-home-wpHeaderDir:select`,
  `hcfg-wpTpl-home-wpDishColor:color`,
  `hcfg-wpTpl-home-wpPriceColor:color`,
  `hcfg-wpTpl-home-wpStripeColor:color`,
  `hcfg-wpTpl-home-wpDayColor:color`,
  `hcfg-wpTpl-home-wpDayBg:color`,
  `hcfg-wpTpl-home-wpBgColor:color`.
- Flyer: dieselben neun Felder mit `home` durch `flyer` ersetzt.
- Exakte Flyer-IDs: `hcfg-wpTpl-flyer-wpHeaderFrom:color`,
  `hcfg-wpTpl-flyer-wpHeaderTo:color`,
  `hcfg-wpTpl-flyer-wpHeaderDir:select`,
  `hcfg-wpTpl-flyer-wpDishColor:color`,
  `hcfg-wpTpl-flyer-wpPriceColor:color`,
  `hcfg-wpTpl-flyer-wpStripeColor:color`,
  `hcfg-wpTpl-flyer-wpDayColor:color`,
  `hcfg-wpTpl-flyer-wpDayBg:color`,
  `hcfg-wpTpl-flyer-wpBgColor:color`.
- Defaults/Overrides: `WP_TPL_COLOR_DEFAULTS` und
  `hp_design_config.wpTplColors[home|flyer:template]`.
- Vorschau: jeweilige Wochenplan-Templatevorschau; Zurücksetzen löscht
  zielbezogene und Legacy-Farb-Overrides, nicht den gesamten Wochenplan.
- Offline-Fixture-Nachweis: Eine Änderung von `wpDishColor` verändert den
  SHA-256-Hash des gerenderten Homepage-Wochenplanbilds; es wird dabei kein
  Speicherpfad aufgerufen.

### Gemeinsam Plakat/Flyer — 35 Controls

`cfg-compactMode:checkbox`, `cfg-live-auto-wp-home:checkbox`,
`cfg-live-auto-wp-flyer:checkbox`, `cfg-bgColor:hidden`,
`cfg-titleColor:hidden`, `cfg-plakatTemplate:select`,
`cfg-priceFontPlakat:range[24..54]`,
`cfg-savingsScalePlakat:range[80..170]`,
`cfg-flyerTemplate:select`, `cfg-priceFontFlyer:range[40..90]`,
`cfg-savingsScaleFlyer:range[80..170]`, `cfg-leafColor:color`,
`cfg-tagColor:color`, `cfg-stattColor:color`,
`cfg-imgRotation:range[0..45]`, `cfg-imgFreistellen:checkbox`,
`cfg-imgThreshold:range[200..252]`,
`cfg-imgMaxScale:range[1..6,step 0.5]`, `cfg-tagPreset:select`,
`cfg-tagShape:select`, `cfg-tagRadius:range[0..40]`,
`cfg-tagSkew:range[0..30]`, `cfg-decoLeafColor:color`,
`cfg-decoTitleColor:color`, `cfg-decoBgColor:color`,
`cfg-decoFooterColor:color`, `cfg-showLeaf:checkbox`,
`cfg-leafSize:range[16..50]`, `cfg-showBag:checkbox`,
`cfg-showTexture:checkbox`, `cfg-savingsStarStyle:select`,
`cfg-savingsMarkerType:select`, `cfg-savingsPalette:select`,
`cfg-live-auto-plakat:checkbox`, `cfg-live-auto-flyer:checkbox`.

- Defaults/Overrides: `CFG_DEFAULTS` und `design_config.tplColors`; pro
  Ausgabe gelten zusätzlich Vorlagen- und per-Ziel-Overrides.
- Vorschau: Plakat-/Flyer-Vorschauen; Farbänderungen werden über
  `cfgReadUI`, `cfgApplyUI`, Farbpaletten-Adapter und Auto-Vorschau
  synchronisiert.
- Persistenz: `design_config`; Custom Defaults:
  `design_config_defaults`; Vorlagen: `design_presets`.

### Plakat-Templatefarben — 14 Controls

`cfg-tpl-plakat-bgColor:color`, `cfg-tpl-plakat-bgColor_c2:color`,
`cfg-tpl-plakat-bgColor_dir:select`,
`cfg-tpl-plakat-bgColor_pct:range[10..90]`,
`cfg-tpl-plakat-titleColor:color`, `cfg-tpl-plakat-tagColor:color`,
`cfg-tpl-plakat-cardBg:color`, `cfg-tpl-plakat-cardBorder:color`,
`cfg-tpl-plakat-textColor:color`, `cfg-tpl-plakat-detailsColor:color`,
`cfg-tpl-plakat-imgBg:color`, `cfg-tpl-plakat-imgBg_c2:color`,
`cfg-tpl-plakat-imgBg_dir:select`,
`cfg-tpl-plakat-imgBg_pct:range[10..90]`.

### Plakat-spezifisch — 27 Controls

`cfg-plakat-savingsMarkerType:select`,
`cfg-plakat-savingsPalette:select`, `cfg-plakat-nameFont:select`,
`cfg-plakat-nameWeight:select`, `cfg-plakat-detailsWeight:select`,
`cfg-plakat-nameSize:number`, `cfg-plakat-nameColor:color`,
`cfg-plakat-tagPreset:select`, `cfg-plakat-tagShape:select`,
`cfg-plakat-priceImageColor:color`, `cfg-plakat-priceOutlineColor:color`,
`cfg-plakat-priceStripColor:color`, `cfg-plakat-priceOldColor:color`,
`cfg-plakat-priceStrikeColor:color`, `cfg-plakat-tagRadius:range[0..40]`,
`cfg-plakat-tagSkew:range[0..30]`, `cfg-plakat-tagScale:range[50..150]`,
`cfg-plakat-imgScale:range[50..200]`,
`cfg-plakat-decoLeafColor:color`, `cfg-plakat-decoTitleColor:color`,
`cfg-plakat-decoBgColor:color`, `cfg-plakat-decoFooterColor:color`,
`cfg-plakat-vorratColor:color`, `cfg-plakat-showLeaf:checkbox`,
`cfg-plakat-leafSize:range[16..50]`, `cfg-plakat-showBag:checkbox`,
`cfg-plakat-showTexture:checkbox`.

### Flyer-Templatefarben — 14 Controls

`cfg-tpl-flyer-bgColor:color`, `cfg-tpl-flyer-bgColor_c2:color`,
`cfg-tpl-flyer-bgColor_dir:select`,
`cfg-tpl-flyer-bgColor_pct:range[10..90]`,
`cfg-tpl-flyer-titleColor:color`, `cfg-tpl-flyer-tagColor:color`,
`cfg-tpl-flyer-cardBg:color`, `cfg-tpl-flyer-cardBorder:color`,
`cfg-tpl-flyer-textColor:color`, `cfg-tpl-flyer-detailsColor:color`,
`cfg-tpl-flyer-imgBg:color`, `cfg-tpl-flyer-imgBg_c2:color`,
`cfg-tpl-flyer-imgBg_dir:select`,
`cfg-tpl-flyer-imgBg_pct:range[10..90]`.

### Einzelflyer — 34 Controls

`cfg-flyer-savingsMarkerType:select`,
`cfg-flyer-savingsPalette:select`, `cfg-flyer-nameFont:select`,
`cfg-flyer-nameWeight:select`, `cfg-flyer-detailsWeight:select`,
`cfg-flyer-nameSize:number`, `cfg-flyer-nameColor:color`,
`cfg-flyer-tagPreset:select`, `cfg-flyer-tagShape:select`,
`cfg-flyer-priceImageColor:color`, `cfg-flyer-priceOutlineColor:color`,
`cfg-flyer-priceStripColor:color`, `cfg-flyer-priceOldColor:color`,
`cfg-flyer-priceStrikeColor:color`, `cfg-flyer-tagRadius:range[0..40]`,
`cfg-flyer-tagSkew:range[0..30]`, `cfg-flyer-tagScale:range[50..150]`,
`cfg-flyer-imgScale:range[50..200]`,
`cfg-flyer-imgWidthPct:range[20..80]`,
`cfg-flyer-imgAnchorX:hidden`, `cfg-flyer-imgAnchorY:hidden`,
`cfg-flyer-priceAnchorX:hidden`, `cfg-flyer-priceAnchorY:hidden`,
`cfg-flyer-decoLeafColor:color`, `cfg-flyer-decoTitleColor:color`,
`cfg-flyer-decoBgColor:color`, `cfg-flyer-decoFooterColor:color`,
`cfg-flyer-vorratColor:color`, `cfg-flyer-showLeaf:checkbox`,
`cfg-flyer-leafSize:range[16..50]`, `cfg-flyer-showBag:checkbox`,
`cfg-flyer-showTexture:checkbox`, `cfg-flyer-borderWidth:range[0..20]`,
`cfg-flyer-borderColor:color`.

- Defaults/Overrides for both areas: `CFG_DEFAULTS`, `PERSEC_COLORS`,
  `PERSEC_RANGES`, `PERSEC_CHECKS`, `PERSEC_SELECTS`, and
  `design_config.tplColors`.
- `AngeboteDesign.mountCms` already converts these sections into shared
  workspace groups and family/palette controls. Browser-level parity and
  whether every generated property remains reachable still need verification.

### Homepage-Sonderangebote — 17 Controls

`hpang-gridBg:color`, `hpang-cardBg:color`, `hpang-cardBorder:color`,
`hpang-nameColor:color`, `hpang-detColor:color`, `hpang-tagBg:color`,
`hpang-tagText:color`, `hpang-badgeBg:color`, `hpang-stattColor:color`,
`hpang-tagSkew:range[-10..10,step 1]`,
`hpang-tagRadius:range[0..20,step 1]`, `hpang-headerBg:color`,
`hpang-headerText:color`, `hpang-cardRadius:range[0..30,step 1]`,
`hpang-imgSize:range[60..140,step 5]`, `hpang-showLeaf:checkbox`,
`hpang-showBasket:checkbox`.

- Defaults: `AngeboteKunden.homepageDefaults`.
- Vorschau: `hpangRenderPreview`, mit lesend geladenen
  Homepage-Angeboten und Produktbildern.
- Offline-Fixture-Nachweis: Farbfläche, Kartenname/-kopf, Preisetikett-
  Farben/-Radius/-Neigung, Kartenradius, Bildhöhe und Dekorationsschalter
  aktualisieren die gerenderte Karte; keine Schreibanfrage wird ausgelöst.
- Persistenz: `design.homepage` über `/api/angebote-verwaltung?view=design`
  mit Versionsprüfung; Save, Verwerfen, Reset und History bleiben eigene
  Aktionen.
- Bereits an `AngeboteDesign.mountHomepage` und gemeinsame Farbpaletten-/
  Workspace-Komponenten angebunden.

## 2. Dynamisch erzeugte Controls

### Plakat-/Flyer-Stil und Paletten

`AngeboteDesign.mountCms` erzeugt pro Ziel Stilfamilie/Variante,
Vorlagenauswahl, Farbpalette und zusätzliche Editoren für Preisschildform,
Schriftfamilie/-größe/-stärke, acht benannte Farben, Zielgrößen und
Ersparnis-Marker. Interne Schlüssel verwenden `data-style` bzw.
`data-cms-config`; sie sind keine zusätzlichen statischen IDs.

Bei Bedarf erzeugt `cfgEnsurePalette` weitere Farbcontrols für
Detail-/Textfarben; `AngeboteDesign.palettePicker` erzeugt die gemeinsame
Palette als Aktionsbuttons. Das endgültige Inventar muss nach dem Mount mit
`AngeboteDesign.fieldInventory(root)` auf fehlende Vorher-Felder geprüft
werden.

### Angebot-/Getränke- und Waagen-Designer

`AngeboteDesign.mount` baut gemeinsame Einstellungsgruppen dynamisch auf:

- Vorlage, Dichte `4/6`, Schrift, Preisform.
- Angebots-/Hintergrund-/Marken-/Text-/Karten-/Preisschildfarben.
- Name/Preis/Details-Größe `[14..100]`, Bilddrehung `[-180..180]`,
  Bildgröße `[20..200]`.
- Marker: Typ, Palette, Größe `[80..180]`; Stattpreis-Größe `[60..160]`,
  Schriftfamilie und Durchstreichungsstil.
- Preisschild: Farbvorlage, Radius `[0..40]`, Neigung `[0..30]`,
  Skalierung `[50..150]`.
- Deko: Blatt, Tasche, Textur, Rahmen/Kartenrahmen und deren Farben.
- Hintergründe: Verlauf, zweite Farbe, Richtung, Farbstopp `[10..90]`;
  Bildhintergrund/Verlauf und Farbstopp, Bildbreite `[20..80]`,
  Bildposition `x[-1000..1000]`, `y[-1500..1500]`,
  Preisposition `x[-1000..1000]`, `y[-1500..1500]`.
- Weitere Flächenfarben: Kopf, Akzent, Datum, Trennlinie, Preisleiste,
  Kontur und Preisschild-Bildfläche.

Waagen-Wochenplan (`wpWaageMount`) bleibt derzeit ein eigener CMS-Editor:
fünf Farben (Hintergrund, Streifen, Gericht, Wochentag, Preis),
Schriftart (`Arial`, `Georgia`, `Verdana`, `Trebuchet MS`) und Schriftgröße
`[16..34]` px. Standardwerte kommen aus `wpWaageDefaults` je Profil
(groß/klein). Save schreibt derzeit direkt `wp_waage_design`; für lokalen
Live-Lese-Modus muss dieser Schreibpfad durch einen isolierten Adapter
abgesichert werden.

### Vorschauobjekte, Auswahl und History

- Objekt-Inspector gruppiert vorhandene Controls nach Schrift, Preisschild,
  Bild, Stattpreis und Ersparnismarker. Werte kommen aus
  `data-style`/`data-cms-config`; Ursprung und Reset hängen am jeweiligen
  Fachadapter.
- `AngeboteVorschauEditor` stellt Objektwahl, Größen-/Rotationshandles,
  Mehrfachauswahl, Alignment (links/zentriert/rechts, oben/mittig/unten,
  horizontal/vertikal verteilen) und Kontextmenü bereit.
- Die gemeinsame Workspace-UI bietet Tabs, kompakte Select-Navigation,
  Vorschau-Tools, Splitter, Viewport/Zoom und Actions. Objekteigenschaften
  werden nur im Objekt-Inspector geführt; globale Homepage-Einstellungen
  bleiben separate Gruppen.
- History-Adapter existieren für CMS-Plakat/Flyer, Wochenplan und
  HP-Sonderangebote. Waagen-Wochenplan und die globalen Homepage-Felder
  haben eigene bzw. derzeit keine gemeinsame History-Anbindung; das muss
  vor Migration gegen den Funktionsbestand getestet werden.

## 3. Ist-Zustand gemeinsamer Komponenten auf `dev`

| Bereich | Bereits gemeinsam angebunden | Noch zu verifizieren / verbleibender Gap |
|---|---|---|
| Plakat / Einzelflyer | `AngeboteDesign.mountCms` adaptiert CMS-Karten in den gemeinsamen internen Workspace; Familien-/Palette-Controls und History sind gemeinsam. | Vier-Viewport-Verhalten und Mehrfach-/Alignment-Verhalten in allen CMS-Zielen noch abnehmen |
| Wochenplan Homepage / Flyer | `AngeboteDesign.mountWeek`, Palette, Workspace und History | Feldparität, Speicheraktionen je Ziel und Scroll-/Gruppenverhalten |
| HP-Sonderangebote | `AngeboteDesign.mountHomepage` gruppiert `hpang-*`-Kartenfelder in den gemeinsamen Workspace; gemeinsame Palette und History. | Dies ist nicht die globale Homepage-Konfiguration `hcfg-*`; Live-Read-only-Adapter und Feld-/Payload-Parität bleiben offen. |
| Getränke / Einzelflyer / Waage groß/klein | `AngeboteDesign.mount` verwendet den gemeinsamen Workspace und `AngeboteVorschauEditor`. | CMS-Übernahme nicht voraussetzen; Datenquellen/Save in lokaler Iteration blockieren. |
| Angebots-Aktionseditor | `AngeboteEditor.editorWorkspace` nutzt bereits `AngeboteDesign.controls`, `objectProperties`, `split`, `fullscreen`, `expandGroups`, `historyShortcut` und `AngeboteVorschauEditor`. | Der Shell-Builder und die Aktionsschritte sind separat; gemeinsame Komponenten müssen Angebots-/CMS-Adapter und getrennte Speicheraktionen behalten. |
| Wochenplan Waage groß/klein | Eigenes `wpWaageMount` mit Preview und Profilzustand | Noch kein gemeinsamer Workspace; direkter Live-Save muss lokal isoliert werden |
| Homepage global | 28 Felder in vier gemeinsamen Workspace-Gruppen; lokale Homepage-Vorschau synchronisiert Entwürfe ohne Speichern und bietet vier Viewport-Presets. Bestehende Abschnitts-/Standard-/Reset-Aktionen bleiben erhalten. | Read-only-Live-Abgleich und reguläres Homepage-API-Initialverhalten noch prüfen; Wochenplan-Waage ist weiterhin nicht in den gemeinsamen Workspace integriert. |

Die aktuelle Codebasis benötigt daher **keine pauschale Extraktion aller
Angebotskomponenten**. Zuerst werden bestehende APIs und deren konkrete Lücken
nachgewiesen; nur fehlende, wirklich gemeinsame Bausteine werden extrahiert
oder erweitert.

`AngeboteDesign.workspace()` ist in `angebote-design.js:1865` definiert, aber
nicht exportiert. Die CMS-Design-Mounts rufen es intern auf
(`angebote-design.js:2019–2179`); der Angebotseditor baut separat
`AngeboteEditor.editorWorkspace()` (`angebote-editor.js:1239`) und verwendet
bereits einzelne gemeinsame Helfer. Ein `static-site/js/angebote-ui.js` und
ein globales `AngeboteUI` sind im aktuellen `dev`-Stand nicht vorhanden.
`AngeboteDesign` hängt außerdem direkt an `window.AngeboteModel`; diese
Modellabhängigkeit darf nicht in ein generisches Präsentations-API rutschen.

## 4. Mockup als Referenz

Das Mockup bleibt Referenz für die mit dem Nutzer besprochenen Konzepte:
kompakte linke Eingaben, gruppierte Properties, Vorschau rechts, klare
Werkzeugnavigation und gemeinsame Controls. Die ausdrücklich gewünschte
Entfernung des sichtbaren „Mehrfach“-Knopfs wird als UI-Anforderung geprüft;
Auswahl- und Alignment-Funktionen werden nicht stillschweigend entfernt.

Der Mockup-HTML-/Observer-Patch wird nicht als Implementierungsbasis kopiert.
Die Mockup-Dateien liegen nicht im aktuellen `dev`-Branch, sondern im
separaten detached Arbeitsstand. Die lokale Anwendung selbst ist die
Review-Oberfläche; ein zusätzliches Mockup wird nur bei erneut bestätigtem
Bedarf als dünner Einstieg in dieselben echten Komponenten erstellt.

## 5. Laufzeit- und Payload-Evidenz

Alle Prüfungen liefen lokal gegen `tools/statischer-server.js`; Playwright
fing API-Aufrufe mit isolierten Fixtures ab und blockierte fremde Origins.
Es wurden keine Live-Daten geladen und keine Live-Schreibzugriffe ausgeführt.

- `angebote-paletten.spec.js` / GF102: bestanden. Für Plakat, Einzelflyer,
  Getränke, Wochenplan Homepage/Flyer und HP-Sonderangebote war
  `fieldInventory.missing` leer; alle erfassten Felder hatten einen
  Workspace-Tabbesitzer; keine Fixture-Schreibzugriffe oder Browserfehler.
- Homepage global: 28 Controls im UI vorhanden. Eine Änderung von
  `heroOverlay` auf `63` wurde über den sichtbaren Standard-Speicherbutton
  als `hp_design_config`-Fixture-Payload mit numerischem Wert `63`
  aufgezeichnet; die Home- und Flyer-Farbdefaults für `classic-red` blieben
  dabei vollständig und getrennt im Payload. `heroOverlay` und `heroFontSize`
  wirken nach Laden des gespeicherten API-Payloads auf die Homepage-CSS.
  `showTopbar=false` und `priColor`-Verlaufswerte sind korrekt im Payload,
  führen beim ersten Homepage-Aufruf jedoch weder zum Ausblenden der
  Kontaktleiste noch zu einem `hp-grad-colors`-Stylesheet (siehe oben).
- HP-Sonderangebote: Farbfläche, Kartenname/-kopf, Preisetikett-
  Farben/-Radius/-Neigung, Kartenradius, Bildhöhe und Dekorationsschalter
  verändern die gerenderte Karte im Offline-Fixture; keine Schreibanfrage
  oder Browserfehler.
- Wochenplan-Homepage und -Flyer: `wpDishColor`-Änderungen verändern den
  SHA-256-Hash des jeweiligen Bildes nach explizitem Aufruf von
  `wpLivePreview(kind)`; außerdem aktualisiert ein echter Flyer-Farbinput
  automatisch die Flyer-Vorschau. Keine Schreibanfrage oder Browserfehler.
- Bestehender TC-F61-04-Renderertest: 2 von 3 gezielten Palette-Tests
  bestanden. Der gemeinsame Magenta-Testwert für `vorratColor` wird durch
  die Kontrastkorrektur der Druckfußzeile neutralisiert; ein kontrastreiches
  Gelb verändert Flyer-Pixel. Beim Plakat bleibt die Pixeländerung auch mit
  kontrastreichem Wert aus, obwohl `getOfferTheme` den neuen Wert liefert.
  Dieser Renderer-Befund bleibt offen; in dieser Inventuriteration wurde
  kein Anwendungscode geändert.
- T002 gezielter Desktop-Baseline-Lauf: 13/15 Tests bestanden
  (`angebote-flyer.spec.js`, `angebote-paletten.spec.js`,
  `cms-waage-design.spec.js`). `TC-F16-01/04` scheitert vor den
  Speichern-/Reset-Prüfungen, weil sein Test ein verborgenes
  `[data-preview-element]`-Select bedient; `TC-F61-04` bleibt wegen fehlender
  Pixelwirkung von `vorratColor` rot. Der Lauf verwendete nur den lokalen
  Server und isolierte API-Fixtures; er hat keinen Live-Dienst angesprochen.
- GF102 prüft jetzt für jedes Feld in sechs Mounts zusätzlich den erwarteten
  `dataKey`-Pfad. Nur die beiden expliziten UI-Felder für Vorlagennamen und
  -auswahl haben absichtlich keinen direkten Konfigurationspfad; sie steuern
  getrennte Vorlagenaktionen. Der gezielte Lauf von GF102 und dem
  Homepage-Default-/Payloadtest bestand mit 2/2 Tests.
- HP-Sonderangebote: GF102 bestätigt Feldinventur/Tabbesitz; die bestehenden
  Speicherkonflikt-/Verwerfen-/Reset-Tests und der Vorschaufehler-Retry-Test
  bestanden mit Fixtures. Ein weiterer Homepage-Designer-Test scheitert vor
  der Interaktion an einem veralteten Tabnamen: Er sucht „2“, der aktuelle
  Workspace-Tab heißt „Layout“ (Index 2).
- Plakat/Flyer-Farbrollen: Zwei gezielte Pixel-/Palette-Tests bestehen.
  `TC-F61-04` zeigte, dass sein identischer Magenta-Wert bei `vorratColor`
  für beide Formate von der Kontrastkorrektur neutralisiert wird. Ein
  kontrastreiches Gelb änderte Flyer-Pixel, aber beim Plakat änderte sich
  trotz effektiv aktualisiertem Theme-Wert kein Pixel; das bleibt ein
  offener Renderer-Befund.
- `cms-waage-design.spec.js`: 10 von 11 Desktop-Tests bestanden. Der
  verbleibende Test `TC-F80-01/02` scheitert an einem veralteten
  Navigationsselector: Er sucht Tabindex 5 bzw. einen Desktop-Select, während
  die aktuelle Objekt-Navigation vier Tabs nutzt und der Select am Desktop
  absichtlich verborgen ist. Der Test sollte `data-designer-key="elements"`
  verwenden; dies ist kein Fehler aus einer aktuellen Codeänderung.
- `angebote-paletten.spec.js` / TC-F60/63: bestehender
  Sechs-Designer-Layout-Baseline-Test fehlgeschlagen. Desktop 1280×800
  bestand; auf 375×667, 768×1024, 686×1095 sowie den zusätzlichen
  320×568- und 686×432-Prüfungen melden Wochenplan Homepage, Wochenplan
  Flyer und HP-Sonderangebote horizontales Überlaufen bzw. abgeschnittene
  Slider/Wertanzeigen. Das betrifft insbesondere `hcfg-wpPriceFontSize`,
  `hcfg-wpCanvasDishSize` und `hpang-imgSize`. Diese offenen Layoutprobleme
  sind vor einer späteren Abnahme zu beheben; sie wurden hier nicht verändert.

Die Fixture-Prüfungen verifizieren Code-/Payloadpfade, nicht die
Live-Konfiguration. Der Live-Leseabgleich und die endgültige
Vier-Viewport-Abnahme bleiben offen.

## 6. Feld-, Preview- und Payload-Zuordnung

| Bereich / Feldfamilie | Datenzuordnung und Default | Vorschauwirkung | Speicherziel / Nachweis |
|---|---|---|---|
| Plakat / Einzelflyer, gemeinsame Felder | `cfg-*` → Top-Level-Felder; `cfg-plakat-*` / `cfg-flyer-*` → `plakat_*` / `flyer_*`. Beim Laden werden gespeicherte `design_config`-Werte über `CFG_DEFAULTS` gelegt. | `cfgLivePreview(kind)` rendert vorhandene Angebotsdaten, ersatzweise Beispieldaten, über Plakat-/Einzelflyer-Renderer. Auto-Vorschau ist je Ziel schaltbar. | `design_config`; eigene Vorlagen separat `design_presets`; Custom Defaults `design_config_defaults`. GF102 weist Feldbestand/Tabbesitz nach. |
| Plakat / Einzelflyer, Vorlagenfarben | `cfg-tpl-{kind}-{feld}` → `tplColors["{kind}:{aktuelle Vorlage}"].{feld}`; Verlaufsfelder ergänzen `_grad`, `_c2`, `_dir`, `_pct`. Nicht angezeigte Vorlagen-Overrides werden beim Lesen erhalten. | Vorlage, Farbpalette und Gradient wirken auf das ausgewählte Motiv; Palette-Rollentests prüfen Pixeländerung ohne Geometrieänderung. | Im selben `design_config`-Objekt; Palette-/History-/Speichern-Roundtrip besteht in isolierten Tests. |
| Wochenplan Homepage / Flyer | `hcfg-*` → gleichnamige Felder in `hp_design_config`; Templatefarben → `wpTplColors["home|flyer:{template}"]`. Die flachen Legacy-Farbwerte werden aus dem Homepage-Template synchronisiert. Fehlende Werte kommen aus `HPCFG_DEFAULTS`, Templatefarben aus `WP_TPL_COLOR_DEFAULTS`. | `wpLivePreview(kind)` rendert den Wochenplan; Vorlagenfarben beeinflussen Homepage-/Flyer-Renderer. Expliziter Render und Flyer-Farbinput aktualisieren die jeweils richtige Vorschau. Die gemeinsamen Mounts stellen Controls, Gruppen, History und Aktionen bereit. | Standard `hp_design_config`, Custom Defaults `hp_design_config_defaults`, Wochenplanvorlagen `wp_design_presets`. Fixturetests bestätigen getrennte Home-/Flyer-Pixelwirkung und Auto-Preview ohne Schreibzugriff. |
| Homepage global | 28 Controls → `hp_design_config`; fehlende Werte werden mit `HPCFG_DEFAULTS` ergänzt. Vier Gruppen verwenden den gemeinsamen Workspace; Änderungen gehen per `postMessage` als lokaler Entwurf an `/index.html?cmsPreview=1`. | Vollständige lokale Homepage-Vorschau. Fixtures prüfen Farben, Sichtbarkeit, Hero-Overlay/-Titelgröße, Basis-Schrift und Radius in vier Viewport-Konfigurationen. Live-CMS-Payloads werden nicht gespeichert. Das reguläre Homepage-Laden wendet Sichtbarkeit/Verläufe aus dem ersten API-Payload weiterhin nicht erneut an. | `hp_design_config`; Abschnitts-/Standard-/Reset-Aktionen bleiben erhalten. Die isolierten Playwright-Tests prüfen die getrennten Save-Payloads und bestätigen für Entwurfsänderungen keine Schreibanfrage. |
| HP-Sonderangebote | `hpang-*` → `design.homepage.{feld}`; fehlende Werte aus `AngeboteKunden.homepageDefaults`. | `hpangRenderPreview` wendet alle Werte auf Homepage-Karten an. Vorschauartikel werden lesend aus `/api/angebote`, `/api/angebote-flyer` und `/api/angebote-flyer?view=homepage` geladen; fehlende Bilder werden nachgeschlagen. Fehlerzustand bietet Retry statt einer Erfolgsvorschau. | Versioniertes `PUT /api/angebote-verwaltung?view=design`; Reset setzt lokale UI-Defaults, Verwerfen lädt den gespeicherten Stand, History bleibt separat. GF102 plus Konflikt-/Reset-/Retry-Fixturetests. |
| Wochenplan-Waage groß / klein | Dynamische `data-wpw`-Felder → `wp_waage_design.large|small.{feld}`. Ausgangswerte kommen je Profil aus dem Wochenplan-Template; die Schriftgröße startet bei 28 bzw. 22 px. | `waageWochenplan` rendert echte Wochenplandaten, bei leerer Woche gekennzeichnete Beispieldaten, in 800×462 bzw. 800×280. Farb- und Schriftänderungen aktualisieren das Bild; Fehler werden sichtbar angezeigt. | GET `/api/cms-config`; Speichern schreibt ausschließlich den gewählten Profilzweig unter `wp_waage_design`. Isolierter Test bestätigt einen Schlüssel und unverändertes anderes Profil. |
| Getränke / Einzelflyer / Waagen-Designstandard | Dynamische `data-style`-Felder → `design[kind]`; `decoration.*` liegt verschachtelt in `design[kind].decoration`. Angebot, Stilfamilie und Vorlage bestimmen Ziel und Defaults. | Gemeinsamer Renderer erzeugt Papier-, Karten- oder Waagenvorschau; Vorschauobjekte sind über Auswahl-/Inspector-Adapter bearbeitbar. | Versioniertes `PUT /api/angebote-verwaltung?view=design`; Presets liegen getrennt. GF102 bestätigt Feldinventur auf Getränke-Mount; keine Save-Aktion im Feldinventurtest. |

Die `fieldInventory`-Datenpfade sind eine mechanische ID-Zuordnung, keine
Garantie, dass jeder einzelne Controlwert im jeweiligen Renderer sichtbar
wirkt. Bei `cfg-lp-*` ist die Zuordnung ausdrücklich „UI only · preview“.
GF102 vergleicht jetzt jeden berechneten `dataKey` gegen ein explizites
Soll-Mapping; das prüft den Zuordnungsvertrag, ersetzt aber keine
feldspezifische Preview- oder End-to-End-Speicherwirkung.
Einheiten kommen aus Control-Labeln und Renderern: z. B. Schrift-/Rahmengröße
in px, Neigung/Drehung in Grad bzw. Prozent je Kontrolle, Skalierung in
Prozent, Verläufe aus Richtung/Farbstopp und Waagen-Bildposition in px. Für
alle Legacy-Felder ist noch kein isolierter Vorher/Nachher-Pixeltest vorhanden.

## 7. Ergänzende Befunde aus der Funktionsprüfung

`docs/designstandards/designer-funktionspruefung.md` liegt im ursprünglichen
detached Arbeitsstand, basiert auf `origin/main` bei `85a3fec1` und ist eine
Codeprüfung ohne Live-Bedientest. Diese Befunde müssen gegen `dev` geprüft
werden; sie sind nicht automatisch bestätigte Fehler oder Änderungsfreigaben:

- `AngeboteDesign.persist('preset')` wechselt bei fehlendem Vorlagenindex
  aktuell auf `standard`. Das ist ein möglicher unerwarteter Wechsel des
  Speicherziels. Vor einer Verhaltensänderung Entscheidung und Test ergänzen.
- Eigene Vorlage, Bereichsstandard und konkrete Aktion sind getrennte
  Speicherobjekte. Beschriftung und Kontext müssen das Geltungsgebiet zeigen.
- Die Ausgabeziele sind zielabhängig; Waage groß = 800 × 462 px,
  Waage klein = 800 × 280 px. Die bereits vorhandene Größenbeschriftung ist
  zu bewahren.
- `AngeboteDesign.mount` blendet 4/6 bei Waagenzielen aus; 4/6 bleibt auf
  passende Sammelflyer beschränkt.
- Getränke-Vorschauen laden vorhandene Artikel/Bilder als Muster. Ladefehler
  werden als Status gemeldet; sie dürfen nicht als leere, fertige Gestaltung
  missverstanden werden.
- Picker-Abbruch- und Aktionsdialog-Rückkehrbefunde betreffen andere Abläufe;
  sie werden nur aufgenommen, falls die gemeinsame Dialogkomponente in
  diesem Vorhaben geändert wird.

## 8. Verbleibende Validierung nach T001

T001 ist auf Inventur- und repräsentativer Fixture-Ebene abgeschlossen. Die
folgenden Nachweise sind bewusst nicht Teil dieses Abschlusses und bleiben
T002 bzw. späteren Umsetzungs-/Abnahmetasks zugeordnet:

- Feldweise Preview- und End-to-End-Payloadwirkung sowie jeder Save-/Reset-
  Fall sind nicht einzeln geprüft; GF102 belegt die Feldzuordnung und die
  ausgewählten Fixtures belegen repräsentative Wirkungen.
- Dynamische Optionslisten und effektive Defaults mit gespeicherten
  Overrides sind noch anhand isolierter Fixtures abzugleichen; Live-Werte
  werden nicht in die Matrix kopiert.
- Ein lokaler Live-Leseabgleich muss von isolierten Save-/Reset-Tests
  getrennt und mit technisch blockierten Schreibmethoden durchgeführt werden.
- Vier Viewports, Tastatur-/Touch-Auswahl, Gruppen-Scrollen und
  Mehrfachauswahl-Stabilität sind in der laufenden Oberfläche noch abzunehmen.

## 9. T003 – Gemeinsame API-Verträge und belegte Lücken

| Verantwortlichkeit | Bereits vorhandener gemeinsamer Baustein | Adapter-/Grenzvertrag |
|---|---|---|
| Workspace, Navigation, Gruppen, Splitter und Ansichtswechsel | `AngeboteUI.workspace(root, options, helpers)`; CMS-Mounts und Standarddesigner rufen ihn über den Adapter `AngeboteDesign.workspace()` auf. | Shell erhält Panel-/Gruppenknoten, Vorschau, Aktionen und UI-Helfer als Eingaben. `angebote-ui.js` kennt weder `AngeboteModel` noch Dataverse-Schlüssel oder Angebots-/CMS-Speicherzustand. |
| Controls, Property-Dialoge und Hilfen | `AngeboteDesign.controls`, `objectProperties`, `expandGroups`, `compactHelp`, `compactActions` | Render-/Interaktionshelfer bleiben gemeinsam; Feldwerte und Aktualisierungsaktionen kommen aus dem jeweiligen Adapter. |
| Vorschau, Auswahl, Mehrfachauswahl und Alignment | `AngeboteVorschauEditor.mount`, `mountSelection`, `mountContextMenu`, `alignmentMoves` | Vorschau liefert Elemente und Callbacks; Speichern/History bleibt beim aktiven Zieladapter. |
| Ansicht, Zoom/Vollbild und History | `AngeboteDesign.pictureViewport`, `fullscreen`, `history`, `historyShortcut` | UI-Bedienung wird geteilt; jede Workflow-History erhält eigene `read`-/`restore`-Callbacks und darf keine fremden Zielzustände verändern. |
| Aktionsablauf und Aktionshistorie | `AngeboteEditor.editorWorkspace` ordnet Artikel, Gestaltung und Ausgabe; der Editor verwaltet Aktionszustand und Save-/Publish-Wege. | Aktionsschritte und Veröffentlichung nicht in den CMS-Designer übernehmen oder zu einer globalen Speichern-Aktion vereinfachen. |
| CMS-Kontext und Persistenz | `mountCms`, `mountWeek`, `mountHomepage` plus Handler in `cms.js` | `design_config`, `hp_design_config`, `design_presets`, Wochenplanvorlagen und profilbezogene Waagenwerte bleiben getrennte Payloads und Ziele. |

**Belegte Lücke und erster Umsetzungsschritt:** Aktionen/Controls/Preview-
Tools waren teilweise gemeinsam, der Arbeitsrahmen selbst jedoch nicht:
`AngeboteDesign.workspace()` und `AngeboteEditor.editorWorkspace()` waren
getrennte Builder. Die bestehende CMS-Shell wurde daher nach
`AngeboteUI.workspace()` verschoben; `AngeboteDesign` bleibt ihr Adapter und
übergibt die vorhandenen fach-/designspezifischen Helfer. Alle drei CMS-
HTML-Einstiegspunkte laden das Modul vor `cms.js`. Damit bleibt die CMS-
Bedienung unverändert; der Angebotseditor verwendet weiterhin
`editorWorkspace()` und muss in einem separaten, ebenfalls baseline-
gesicherten Schritt angebunden werden. Diese Extraktion führt keine
Aktionsschritte, Feldwerte oder Speicheraktionen zusammen.

**Erster Shell-Slice – Verifikation:** Die CMS-Shell-/Feldinventur-Tests
(`TC-F60/61/63`, `GF102`, `TC-F1-01`) bestehen lokal mit isolierten
Playwright-Fixtures. `TC-DR-F1-01/02 F2-01 F3-01` bestätigt die CMS-
Objektliste, das Öffnen des Bild- und Preispanels und die Vorschauinteraktion.
CMS und Angebotseditor nutzen nun `AngeboteUI.tabbedPanels()`; `TC-F16-02`
bestätigt die Pfeiltastennavigation samt Fokus im Angebotseditor. Alle sechs
CMS-Designer bestehen mit dieser gemeinsamen Panelstruktur auf Desktop;
`sec-drinks` besteht zusätzlich auf Telefon, iPad mini und Ladentablett.
`TC-F10-01..04` und `TC-F52-04` verwenden dagegen den alten Selektor
`[data-object-properties=…]`; die aktuelle Navigation verwendet
`[data-preview-properties-for]`. Ihre Fehler sind veraltete Testannahmen,
kein nachgewiesener Fehler der Shell-Extraktion. Der übrige
Angebotseditor-Schrittaufbau ist noch nicht auf die gemeinsame Shell
umgestellt. Ein älterer `TC-F38`-Test erwartet sechs nummerierte Tabs statt
der aktuellen vier semantischen Workspace-Bereiche; auch diese Erwartung ist
veraltet.
Es gab keinen Live-Datenzugriff oder Deployment.

## 10. Tatsächliche Objektwerte und kompakte Feldraster (R26/R27)

| Vorher | Nachher und Erhalt | Speicherweg / Nachweis |
|---|---|---|
| Vorschauänderungen liegen in Inline- oder Modellanpassungen; die vorhandenen Grundfelder zeigen keine tatsächliche Objektgeometrie. | Gemeinsamer Objektwerte-Block aus `AngeboteVorschauEditor.propertyFields()` zeigt X/Y, Breite/Höhe, Drehung und vorhandene Skalierung der aktuellen Auswahl. Vorschauwerkzeuge und direkte Eingaben verwenden dieselben Adapter. | Bestehende `*_inline`-/Artikelüberschreibungen bzw. `layout.adjustments`; keine zweite Transformationsquelle. TC-F5-03. |
| Grundgestaltung für Bild, Schrift, Preis, Stattpreis und Marker. | Alle Originalfelder, IDs, Werte, Handler und Untergruppen bleiben erhalten. Im Objektrahmen stehen sie getrennt unter „Grundgestaltung · gesamtes Ausgabeziel“. Beim Schließen wandern dieselben DOM-Knoten zurück. | Unveränderte zielbezogene CMS-/Angebotsspeicherung; Feldinventur und unveränderte Grundwerte in TC-F5-02/03. |
| CMS-Renderer berechnen manche Maße proportional aus Text oder Skalierung; eine getrennte Breiten-/Höhenänderung existiert nicht für jedes Objekt. | Berechnete Maße bleiben sichtbar und schreibgeschützt mit Erklärung. Nur tatsächlich separat unterstützte Maße sind editierbar; die vorhandene Skalierung bleibt nutzbar. | Keine zusätzlichen Modellfelder und keine neue Resize-Semantik; TC-F5-03 prüft unterstützte Eingaben und berechnete Maße. |
| Geklemmte Modellpositionen können vom gespeicherten Anpassungsoffset abweichen. | Absolute Eingaben berücksichtigen die ungeklemmte Referenzgeometrie. Sie liegt ausschließlich in einer `WeakMap`, nicht in serialisierten Elementen oder Entwürfen. | Unveränderte `layout.adjustments`; TC-F5-03 prüft absolute Eingaben innerhalb der zulässigen Motivgrenzen. |
| Artikelbezogene Wochenaktionsfelder aktualisieren sich nur beim Auswahlwechsel. | Dieselben `[data-cms-override]`-Felder werden auch nach Vorschauänderungen synchronisiert; Vorzeichen der Bilddrehung bleibt erhalten. | Bestehende CMS-Artikelüberschreibungen; Wochenaktionsfall TC-F5-03 einschließlich Undo/Redo und ohne zusätzliche PUTs. |
| Geerbte Einspalten-/Flexregeln dehnen kurze Objektfelder, Zahlenfelder und Vorlagennamen. | Eigenes internes Geometrieraster mit mindestens 130 px je Spalte, bündigen Labels, höchstens 8 px Labelabstand und höchstens 140 px breiten Zahlenfeldern. Lange Grundfelder behalten mindestens 220 px Spaltenbreite. Vorhandene 32-/44-px-Bedienmaße bleiben erhalten. | Reine gemeinsame Darstellung; TC-F4-07 prüft Maße und Splitterwechsel. |
| Eigenschaftenrahmen begrenzen ihre eigene Höhe innerhalb des bereits scrollenden Feldbereichs. | Der Objektrahmen wächst mit seinem Inhalt; nur der bestehende übergeordnete Feldbereich scrollt. Kein Feld wird dafür entfernt. | TC-F4-07 und bestehende Preis-/Feldinventurprüfungen. |
| Auf dem Handy scrollt in vier Wochenplanbereichen zusätzlich die äußere Einstellungskarte. Ein geerbter 8-px-Footerabstand verdrängt „Als Standard speichern“ in eine weitere Zeile. | Die reguläre Einstellungskarte überlässt das Scrollen ihrem flexiblen Feldbereich. Der gemeinsame 4-px-Aktionsabstand verhindert den unnötigen Umbruch; die vorhandene Sonderbehandlung für sehr flache Ansichten bleibt erhalten. | TC-F4-07 prüft alle sechs ergänzenden Designer, mindestens eine vollständig nutzbare Feldzeile und sichtbare Speicheraktionen. |
| Freie Aktionselemente haben dieselben tatsächlichen Werte, aber keinen gemeinsamen sichtbaren Property-Block. | Der gemeinsame Block wird im sichtbaren Elementbereich eingehängt; Fokusänderungen ohne Werteingabe erzeugen keinen Historyschritt. Undo/Redo öffnet die zuvor gewählte Eigenschaftsgruppe nach abgeschlossenem Rendern wieder. | Bestehende Elementfelder und Aktionshistorie; freier TC-F5-03-Fall. |
| In normalen Wochenaktionen bleibt das mobile Eigenschaftenblatt beim Öffnen einer Objektgruppe eingeklappt. | Der vorhandene Öffnungsadapter klappt das Blatt auch außerhalb des CMS-Vorschaumodus auf. | Mobiler Wochenaktionsfall TC-F5-03: tatsächliche sichtbare Eingabe, Sync, Undo/Redo und keine zusätzlichen PUTs. |
| Das Werkzeugmenü der Wochenaktion findet zunächst eine versteckte freie Ersatzbühne statt der sichtbaren CMS-Wochenvorschau. | Derselbe Menübutton verwendet die sichtbare Bühne mit vorhandenem Menüadapter. Es wird kein zweites Menü ergänzt. | Wochenaktionsfall TC-F5-03 über den nativen Menübutton auf den Tablet-/Desktopansichten. |

Die isolierte Platzprüfung erfasst je 81 Gruppen-/Objektkontexte in zwölf
Designerbereichen auf vier Zielansichten, insgesamt 324 Kontexte. Auf Desktop
benötigt der Block mit sechs Objektwerten bei 526 px Inhaltsbreite 118 statt
zuvor 585 px Höhe (drei Spalten). Auf dem Handy sind bei 274 px Inhaltsbreite
zwei Spalten und 225 px Inhaltshöhe nutzbar, auf iPad mini bei 308 px zwei
Spalten und 181 px. Im schmalsten geprüften Tablet-Feldbereich (239 px)
bleibt bewusst eine lesbare Spalte erhalten; der Splitter passt das Raster
bei mehr Breite an.

Der Audit findet keine übergroßen Labelabstände, unnötig breiten Zahlenfelder
oder zusätzlichen verschachtelten Scrollflächen; keine Schreibanfrage oder
Browserfehler. Das ist kein Abschluss der übergeordneten Designer-Angleichung
oder eine Behauptung vollständiger Standardkonformität aller Bestandsseiten.
