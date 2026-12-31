# Plan: Inventur · Preisprüfung (EK/VK-Liste)

Umsetzung folgt dem freigegebenen Mockup und
[spec.md](spec.md). Kein Umbau bestehender Ansichten; nur Ergänzungen.

## Architektur

- **API:** `api/shared/inventur_logic.py` erhält eine Methode
  `preispruefung()` (nur Lesen, fail-closed wie der Rest): Artikelstamm über
  `repo.preispruefung_artikel()` lesen, serverseitig klassifizieren, sortieren,
  kappen und als Antwortvertrag aus spec.md liefern. Fehler → bestehende
  `ApiError`-Mechanik (load_failed).
- **Repository:** `api/shared/inventur_dv.py` erhält
  `preispruefung_artikel()`: ein `_get_all` auf `cr5d4_tables`
  (`statecode eq 0`, limit 20000) mit neuem
  `PP_ART_SELECT` (tableid, Bezeichnungtotal, Artikelbezeichnung,
  WarengruppeBez, letzterek, vk_dorf, anzahlletztesjahr, mengenerfassung).
  Keine Schreibwege.
- **Fachlogik-Helfer** `_preispruefung_eintrag(article)` in
  `inventur_logic.py`: Klassifikation A/B, Abweichung (round, VK=0 → null),
  Verlust (2 Nachkommastellen), Verk./Jahr null-behalten.
- **Route:** der Inventur-HTTP-Einstieg (aktuelle `api/inventur/__init__.py`
  bzw. deren GET-Dispatch) erhält `action=preispruefung` neben
  `action=progress`; Tokenprüfung unverändert.

## Oberfläche

- `static-site/inventur.html`: neue `<main class="pp">`-Ansicht mit
  `progress-note`-artigem Hinweis, zwei `.tile`-Kacheln (rot) und einem
  `.panel`-Kasten mit Badges und Liste. Menü-Dialog erhält Knopf
  „Preisprüfung" (zwischen Fortschritt und Settings). Kopfzeilen-Knopf wie
  `#progress-open` (nur nach geladener Inventurwahl sichtbar).
- `static-site/css/inventur.css`: Wiederverwendung von `.tiles`, `.tile`,
  `.groups`, `.recent`-Muster; neu: `.pp-badge` (rot/gelb), `.pp-zeile`
  (Grid wie `.row`), `.pp-werte` (EK/VK/Verk./Jahr/Abw.), `.pp-marke`.
  Dunkelmodus und Forced-Colors über bestehende Tokens.
- `static-site/js/inventur.js`: State-Erweiterung (`section` „pp"),
  Laden über vorhandene API-Shell (nur GET), Rendern der Kacheln/Badges/Zeilen,
  „—" für null, Fehler-/Leerzustand, Zurück-Verhalten zur Herkunftsansicht
  (Erfassung/Fortschritt). Kein Schreibaufruf.

## Testabbildung

| Aufgabe | Testfälle | Datei |
| --- | --- | --- |
| Klassifikation, Abweichung, Verlust, VK=0, Zähler | TC-P1-01 | `tests/test_inventur.py` |
| Sortierung, Kappung 500/hasMore, Verk.-null | TC-P1-02 | `tests/test_inventur.py` |
| UI: Zähler, Badges, Zeilen, „—", leer, Fehler, Zurück | TC-P1-03 | `tests/inventur.spec.js` |
| Token, nur-lesen | TC-P1-04 | `tests/test_inventur.py`, `inventur.spec.js` |

## Vorher/Nachher

| Funktion | Vorher | Nachher |
| --- | --- | --- |
| Inventur-App-Bereiche | Erfassung, Fortschritt, Settings | + Preisprüfung (nur lesen) |
| Artikelstamm-Lesezugriffe | Suche/Fortschritt | + Preisprüfung (ein GET) |
| Bestehende Ansichten | — | unverändert |

## Restrisiken

## Ergänzung: mobile Liste

- HTML: beschriftetes Suchfeld und Problem-Auswahl innerhalb des Panels.
- JS: geladene Preisprüfung im State behalten; gemeinsame Filterung vor
  Zeilenrendering, ohne weitere API- oder Schreibaufrufe.
- CSS: Zähler oberhalb des vollbreiten Panels, ein vertikaler Scrollbereich;
  unter 600 px Beschreibung über Preiswerten statt neben ihnen.
- Vorher/Nachher: alle Werte, Zähler, Marken, Navigation und Ladefehler
  bleiben erhalten; Suche/Problemfilter kommen hinzu. Keine Entfernung.
- Validierung: TC-P1-05/06 in vier Playwright-Zielansichten, Fachlogik inklusive
  Artikelnummer und Halbjahresgrenze.

- Großes Sortiment (2837 aktiv): ein `_get_all` mit 20000-Limit und $select
  schmal halten; Kappung verhindert zu große Antworten.
- `cr5d4_anzahlletztesjahr` ist Decimal; fehlende Werte → `null` („—"),
  keine 0-Interpretation.
- Kein Umbau der Fortschritt-/Erfassungsansicht; nur additive Menü-/Kopfzeilen-
  Ergänzung mit Funktionserhalt.
