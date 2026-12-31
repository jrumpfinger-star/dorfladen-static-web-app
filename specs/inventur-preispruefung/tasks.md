# Tasks: Inventur · Preisprüfung (EK/VK-Liste)

| # | Aufgabe | Testfälle | Nachweis |
| --- | --- | --- | --- |
| T1 | Repository-Zugriff: `preispruefung_artikel()` in `inventur_dv.py` (+ `PP_ART_SELECT`), Mock im Test erweitern | TC-P1-01 | `test_inventur.py` |
| T2 | Fachlogik: `preispruefung()` inkl. Klassifikation A/B, Abweichung, Verlust, VK=0, Sortierung, Kappung, Zähler | TC-P1-01, TC-P1-02 | `test_inventur.py` |
| T3 | Route: `action=preispruefung` im GET-Dispatch mit Tokenpflicht, nur lesen | TC-P1-04 | `test_inventur.py` |
| T4 | UI: Ansicht „Preisprüfung" (Kacheln, Badges, Zeilen, „—", leer, Fehler), Menü- und Kopfzeilen-Knopf, Zurück | TC-P1-03 | `inventur.html`, `inventur.css`, `inventur.js` |
| T5 | Playwright-Tests: Ansicht in allen vier Zielansichten inkl. Mock-Antwort und Fehlerpfad | TC-P1-03, TC-P1-04 | `inventur.spec.js` |
| T6 | Regressionslauf: gesamte Inventur-Fachlogik und Inventur-UI unverändert grün | — | `python tests\test_inventur.py`, `npx playwright test inventur.spec.js` |

Reihenfolge: T1 → T2 → T3 → T4 → T5 → T6. Eine Aufgabe ist erst erledigt,
wenn ihre Testfälle grün sind.

## Ergänzung: mobile Liste

| # | Aufgabe | Testfälle |
| --- | --- | --- |
| T7 | Vollbreite mobile Beschreibung und einzelner Scrollbereich | TC-P1-05 |
| T8 | Suche/Problemfilter, Trefferhinweis und Kappungshinweis | TC-P1-06 |
| T9 | Layout/Filter in vier Zielansichten und Fachlogik prüfen | TC-P1-05, TC-P1-06 |

T9 folgt T7 und T8; Artikelnummer und Halbjahresfilter bleiben Bestandteil
der Regression.
