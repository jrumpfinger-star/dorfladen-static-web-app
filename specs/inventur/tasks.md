# Inventur-Web-App — Aufgaben

Fertig = die zugeordneten Testfälle laufen grün.

| Nr. | Aufgabe | Testfälle | Stand |
| --- | --- | --- | --- |
| T1 | Zugangsschutz aller Lese-/Schreibwege, Anmeldung, 401-Verhalten | TC-F1-01…03 | `test_inventur.py` (Token), `inventur.spec.js` (Anmeldung, Sitzungsende) |
| T2 | Inventurauswahl, Wechsel lädt Zielmenge | TC-F2-01…03 | `inventur.spec.js` (Inventurwechsel) |
| T3 | Artikelsuche mit internem Scrollen und Nachladen | TC-F3, TC-F10-01 | `inventur.spec.js` (Trefferliste) |
| T4 | Kamera: automatisch, manuell, verweigert, nicht unterstützt | TC-F4-01…02 | `inventur.spec.js` (4 Kamerafälle, simulierte Kamera) |
| T5 | Menge/Plus, EK-Regel, Zahlenprüfung | TC-F5/F6 | `test_inventur.py`, `inventur.spec.js` |
| T6 | Konflikt, unklarer Ausgang, genau eine Plus-Buchung | TC-F6-03, TC-F7 | `test_inventur.py`, `inventur.spec.js` |
| T7 | Inventurverwaltung, Namenssperre, Namenseindeutigkeit | TC-F8 | `test_inventur.py`, `inventur.spec.js` (Settings) |
| T8 | Doppelte/mehrdeutige Positionen blockieren | TC-F8-04 | `test_inventur.py`, `inventur.spec.js` |
| T9 | Route, Service Worker, vier Ansichten | TC-F10-01 | `inventur.spec.js` auf mobile, ipad-mini, desktop, tablet-hoch |
| T10 | Echtes Mobilgerät, isoliertes Schreibziel, `If-Match`-Nachweis | TC-F10-03, TC-F9-01 | **offen** (Abnahme) |
| T11 | Letztes Verkaufsdatum im bestehenden Fortschrittsabruf lesen | TC-F11-06 | fertig, Dataverse-Vertragstest bestanden |
| T12 | Rollierende inklusive Sechsmonatsgrenze und aktive Artikel-/Gruppenzähler; alle Bestandswerte erhalten | TC-F11-04/05 | fertig, 34 Backendtests bestanden |
| T13 | Statistikbasis in der UI erklären; gemischte und leere Aktivsortimente auf vier Ansichten prüfen | TC-F11-05/06 | fertig, 36 Menü-/Fortschrittstests auf vier Ansichten bestanden |
| T14 | Menü-Schließen ohne Textüberlauf rechts ausrichten; Fokus und Navigation erhalten | TC-F10-04 | 20 gezielte Playwright-Tests bestanden |
| T15 | Gespeicherten EK und Power-BI-Vergleichswert je Position und Gruppe aggregieren | TC-F12-01/02 | 41 Backendtests bestanden |
| T16 | Beide Bewertungsvarianten klar und ohne Überlauf in der Fortschrittsansicht zeigen | TC-F12-03 | 8 UI-Tests auf vier Ansichten bestanden |
