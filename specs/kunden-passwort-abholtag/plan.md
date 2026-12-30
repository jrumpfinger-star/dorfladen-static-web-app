# Kunden: Passwort anzeigen und prominenter Abholtermin — Plan

**Spec:** [spec.md](./spec.md)

## Architektur

1. **Gemeinsamer Baustein** `static-site/js/password-toggle.js` (neu):
   - injiziert einmalig ein Stylesheet und wickelt jedes
     `input[type=password]` in `span.dl-pw` (relativ positioniert) mit einem
     Schalterbutton (`button.dl-pw-toggle`, 44×44, rechts im Feld,
     `aria-label`, `aria-pressed`, inline Lucide `eye`/`eye-off`);
   - verarbeitet bereits vorhandene und später eingefügte Felder
     (`MutationObserver`); bestehende `id`, `autocomplete`, Listener und Werte
     bleiben unberührt, das Feld wird nicht neu erzeugt;
   - beobachtet das `type`-Attribut, damit Zurücksetzen durch bestehenden
     Code (`mein-konto.html`) den Zustand synchron hält;
   - verbirgt bei `pagehide` und beim Verbergen der Seite;
   - Farben aus `--karte`, `--ink`, `--mut`, `--gr`, mit Rückfallwerten.
2. **Einbindung** per `<script src="/js/password-toggle.js" defer>` in
   `shop.html`, `mein-konto.html`, `mittagstisch-bestellen.html`. Personal-,
   Kiosk-, CMS-, Inventur- und Admin-Seiten laden ihn nicht.
3. **Shop:** statische Emoji-Buttons und `.shop-pw-wrap`/`.shop-pw-toggle`
   samt Listener werden entfernt; der Baustein übernimmt.
4. **Abholtermin:** `shop.html`-CSS für `.shop-slot-dd-btn`, `.shop-slot-badge`,
   `.shop-slot-top/-main/-sub` im freigegebenen Stil, Dark-Mode über
   `--shop-green*`. Neues Element `#shop-slot-dd-tag` nach `#shop-slot-dd-label`;
   `updateBanner()` setzt Wochentag lang/kurz (per `matchMedia(max-width:520px)`
   mit Änderungs-Listener) und die Marke. Kein neuer Datenfluss.

## Änderungsübersicht

| Datei | Änderung |
|---|---|
| `static-site/js/password-toggle.js` | neu |
| `static-site/shop.html` | Skript, Emoji-Schalter entfernen, Slot-Chip, Marke |
| `static-site/mein-konto.html` | Skript |
| `static-site/mittagstisch-bestellen.html` | Skript |
| `tests/kunden-passwort-abholtag.spec.js` | neu, vier Ansichten |
| `specs/kunden-passwort-abholtag/*` | Spec, Plan, Aufgaben |

## Funktionserhalt (Vorher → Nachher)

| Vorher | Nachher |
|---|---|
| Shop: Emoji-Auge nur bei Login, Registrierung, Zurücksetzen | Lucide-Schalter bei denselben Feldern, gleiche Wirkung, mit Name und Zustand |
| Konto/Mittagstisch: kein Schalter | Schalter an jedem Kundenpasswortfeld |
| Slot-Chip: 9 px Beschriftung, 13 px Text | freigegebener hervorgehobener Chip, gleiche Auswahl und Untertitel |
| Label `Di., 29.12. · 07:30` | `Dienstag, 29.12. · 07:30` (Desktop); kurz bis 520 px |

Keine Funktion wird entfernt, zusammengelegt oder vereinfacht.

## Risiken

- Fremdes CSS auf Passwortfeldern: Wrapper nur `display:block;position:relative`;
  Eingabe erhält `padding-right` über spezifischen Selektor.
- Passwortmanager: Feld wird nicht ersetzt, nur Typ gewechselt.
- Existierende Tests: Label-Regex und Kopfhöhe bleiben erfüllt.
