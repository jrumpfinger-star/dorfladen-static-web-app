# Kunden: Passwort anzeigen und prominenter Abholtermin — Spezifikation

**Status:** Freigegeben (Umfang und Entwurf vom Nutzer bestätigt)

**Bezug:** [UI-Designstandard](../../docs/ui-designstandard.md),
[shop-mobil-ux](../shop-mobil-ux.md) (F1), [shop-bestellabwicklung](../shop-bestellabwicklung/spec.md)

## Überblick

Kundinnen sollen ein eingegebenes Passwort bei Anmeldung und Registrierung
prüfen können. Zusätzlich ist der gewählte Abholtag im Shop-Kopf noch zu
unauffällig (kleine Chip-Darstellung) und wird übersehen.

## Freigabe

- Entwurf „Abholtermin im Shop-Kopf“ ist freigegeben (grüner Rahmen, getönte
  Fläche, großer fetter Tag, voller Wochentag, Heute/Morgen-Marke,
  Beschriftung „Abholung am“).
- Umfang Passwort: ausschließlich Kundenseiten. Personal-/Kiosk-/Inventur-/
  Posten-/Admin-Anmeldungen bleiben unverändert.

## Nicht-Ziele

- Keine Änderung an Passwortregeln, Anmelde-/Registrierungs-APIs,
  Autovervollständigung oder Speicherung.
- Kein Umbau der Slot-Auswahlliste, der Verfügbarkeitslogik oder der übrigen
  Kopf-Buttons.
- Keine Änderung an CMS-, Kiosk- oder Personal-Passwortfeldern.

## Anforderungen

### F1: Passwort anzeigen/verbergen

- Jedes Passwortfeld auf `shop.html` (Anmelden, Registrierung inkl.
  Bestätigung, Passwort zurücksetzen inkl. Bestätigung),
  `mein-konto.html` (Anmelden, Konto anlegen inkl. Wiederholung, Passwort
  ändern inkl. aktuellem/neuem/Wiederholung und Passwortbestätigung bei
  E-Mail-Änderung) und `mittagstisch-bestellen.html` (Anmelde-Dialog) erhält
  einen Schalter im Feld.
- Ein einziger gemeinsamer Baustein erzeugt den Schalter; Lucide-Symbole
  `eye` / `eye-off` (inline, unabhängig vom CDN). Kein Emoji.
- Standard ist verborgen. Der Schalter wechselt nur den Feldtyp, ändert den
  Wert nicht und löst weder Absenden noch Validierung aus.
- Zugängliche Namen „Passwort anzeigen“ / „Passwort verbergen“, Zustand per
  `aria-pressed`, Trefferfläche mindestens 44×44 px, per Tastatur bedienbar.
  Der Schalter beeinflusst Fokus und Cursorposition des Feldes nicht.
- Sichtbare Felder deaktivieren Auto-Großschreibung, Autokorrektur und
  Rechtschreibprüfung.
- Wird der Feldtyp von bestehendem Code zurückgesetzt (z. B. Formular nach
  dem Speichern leeren), folgt der Schalter dem tatsächlichen Zustand.
- Beim Verlassen/Verbergen der Seite wird das Feld wieder verborgen.
- Passwörter werden nicht protokolliert, gespeichert oder übertragen.
- Der bisherige Emoji-Schalter im Shop entfällt zugunsten dieses Bausteins;
  seine Funktion bleibt erhalten.

**Testfälle**

- **TC-PW-01:** Shop-Anmeldung, Registrierung und Zurücksetzen: Schalter
  sichtbar, Feld startet verborgen, Klick macht lesbar, zweiter Klick
  verbirgt, Wert bleibt identisch.
- **TC-PW-02:** Konto-Anmeldung, Konto anlegen und Passwort ändern: gleiche
  Prüfung für jedes Feld; Zustand folgt Zurücksetzen des Formulars.
- **TC-PW-03:** Mittagstisch-Anmeldung: Schalter bedienbar, Anmeldung
  funktioniert unverändert.
- **TC-PW-04:** Auf vier Ansichten ist jeder Schalter vollständig sichtbar,
  mindestens 44×44 px, ohne Überlappung des Textes und ohne horizontalen
  Überlauf; Tastatur Enter/Leertaste, `aria-pressed`, Namen korrekt;
  Hell/Dunkel lesbar.

### F2: Prominenter Abholtermin im Shop-Kopf

- Der Auswähler `#shop-slot-dd-btn` erhält die freigegebene Darstellung:
  Rahmen und getönte Fläche in Hausgrün, gefülltes Symbolfeld, Beschriftung
  „Abholung am“ (mindestens 11 px), Hauptzeile mindestens 17 px / fett.
- Desktop: voller Wochentag, z. B. „Dienstag, 29.12. · 07:30“, zusätzlich
  Marke „Heute“ / „Morgen“ nur für diese beiden Tage. Die Marke steht
  außerhalb von `#shop-slot-dd-label`.
- Kleine Ansichten (bis 520 px): kurzer Wochentag („Di., 29.12. · 07:30“),
  Hauptzeile mindestens 15 px / fett, keine Marke; die Kopfhöhe bleibt
  unverändert (keine zusätzliche Zeile). Damit die Zeit vollständig lesbar
  bleibt, zeigt der Kopf dort nur das Dorfladen-Symbol; der Link behält den
  zugänglichen Namen „Dorfladen – Startseite“.
- Der Text von `#shop-slot-dd-label` endet weiterhin mit `TT.MM. · HH:MM`.
  Auswahl, Dropdown, Zeitfenster-Untertitel, Warenkorbprüfung und alle
  übrigen Kopf-Buttons bleiben funktionsgleich.
- Zustand „Keine Abholzeit“ bleibt klar erkennbar und ohne Marke.
- Die Kopfhöhe wächst auf Desktop höchstens um 12 px; Kopf und Kontrast
  bestehen in Hell und Dunkel (mindestens 4,5:1 für Text).

**Testfälle**

- **TC-AT-01:** Desktop: Label zeigt vollen Wochentag und Zeit, Marke nur bei
  Heute/Morgen, Schrift mindestens 17 px; Dropdown öffnet und Auswahl
  aktualisiert Label und Marke.
- **TC-AT-02:** Mobil/Tablet bis 520 px: kurzer Wochentag, mindestens 15 px,
  keine Marke, keine zusätzliche Kopfzeile, vollständig sichtbar.
- **TC-AT-03:** Keine Abholzeit: Hinweis sichtbar, keine Marke, kein Fehler.
- **TC-AT-04:** Hell/Dunkel: Kontrast des Chips mindestens 4,5:1; auf vier
  Ansichten kein horizontaler Überlauf und keine verdeckten Kopf-Buttons.
- **TC-AT-05:** Bestehende Shop-Tests (Label-Format, Kopfhöhe, Auswahl)
  bleiben grün.
