# Inventur · Preisprüfung (EK/VK-Liste)

**Owner:** Dorfladen — Inventurverantwortliche
**Status:** Entwurf (Mockup freigegeben: `mockup-preispruefung.html` im Session-Arbeitsbereich)
**Bezug:** [specs/inventur/spec.md](../inventur/spec.md) (F11 Fortschritt, gleiche App, gleiche Tokens)

## Zusammenfassung

Neue, nur lesende Ansicht **„Preisprüfung"** in der Inventur-Web-App. Sie listet
alle aktiven Artikel des Sortiments, deren EK-Daten auffällig sind:

- **Problem A „EK = 0 € / fehlt"** — `cr5d4_letzterek` fehlt oder ist 0.
- **Problem B „EK über VK"** — `cr5d4_letzterek` ist größer als `cr5d4_vk_dorf`
  (Verlust je Verkauf).

Beide Probleme werden getrennt gezählt und in einer Liste angezeigt, sortiert
nach Problem.

## Datenquelle (nur lesen)

Artikelstamm `cr5d4_tables`, Filter `statecode eq 0` (aktive Artikel). Je
Artikel gelesen:

| Fachwert | Logischer Name | Verwendung |
| --- | --- | --- |
| ID | cr5d4_tableid | Referenz |
| Bezeichnung | cr5d4_bezeichnungtotal (Fallback cr5d4_artikelbezeichnung) | Zeilentitel |
| Warengruppe | cr5d4_warengruppebez | Sortierung/Info |
| EK | cr5d4_letzterek | Prüfung, Spalte EK |
| VK | cr5d4_vk_dorf | Prüfung, Spalte VK |
| Verkäufe/Jahr | cr5d4_anzahlletztesjahr | Spalte Verk./Jahr |
| Mengenerfassung | cr5d4_mengenerfassung | Kontext (g vs. Stück) |

Keine Positionen, keine Inventurzuordnung, kein Schreibzugriff. Die Ansicht
arbeitet unabhängig von der gewählten Inventur; die Inventurauswahl bleibt
sichtbar, beeinflusst die Liste aber nicht.

## F1: Ansicht „Preisprüfung"

**Eingaben:** Menü-Eintrag „Preisprüfung" und Kopfzeilen-Knopf (wie
„Fortschritt"); Lesen `GET ?action=preispruefung`, Tokenpflicht wie jeder
andere Inventuraufruf. Nur Lesen.

**Berechnung (serverseitig):**

- Problem A: EK fehlt oder 0 → Eintrag mit `ek: null`, Abweichung `null`.
- Problem B: EK vorhanden, VK vorhanden und EK > VK → Abweichung
  `round((EK − VK) / VK × 100)` in Prozent (VK = 0 → Abweichung `null`,
  Verlust = EK). Verlust in Euro mit 2 Nachkommastellen. Fehlt VK, kann nicht
  geprüft werden → kein Eintrag.
- Nicht auffällige Artikel erscheinen nicht.
- Sortierung innerhalb jedes Problems: Warengruppe alphabetisch, dann
  Bezeichnung. Problem B steht vor Problem A.
- Kappung: je Problem maximal 500 Einträge, Rest als `hasMore` gekennzeichnet.
- Umfang: nur Artikel mit letztem Verkauf innerhalb der letzten 6 Monate (`cr5d4_artikelletzterverkauf`, wie Fortschritt); Zähler und Sortiment beziehen sich darauf.
- Jeder Eintrag enthält `nummer` (Artikelnummer, `cr5d4_artikelstrichcode`), in der Liste als „Art.-Nr. …“ vor der Warengruppe.

**Antwortvertrag:**

```json
{
  "sortiment": 2837,
  "ekUeberVk": {"count": 3, "hasMore": false,
    "artikel": [{"id": "…", "name": "…", "warengruppe": "Fleisch und Wurstwaren",
                 "ek": 8.90, "vk": 7.99, "verkaufJahr": 212, "abweichung": 11, "verlust": 0.91}]},
  "ekFehlt":   {"count": 14, "hasMore": false,
    "artikel": [{"id": "…", "name": "…", "warengruppe": "Backwaren",
                 "ek": null, "vk": 4.50, "verkaufJahr": 1204, "abweichung": null, "verlust": null}]}
}
```

`verkaufJahr` ist `null`, wenn `cr5d4_anzahlletztesjahr` fehlt; die Spalte
zeigt dann „—". Gramm-Artikel erhalten keine Sonderrechnung; die Spalten zeigen
die Stammdaten unverändert.

**Verhalten (Mockup, freigegeben):**

- Kopf: Titel „Inventur", Untertitel „Preisprüfung"; Zurück-Knopf kehrt zur
  vorherigen Ansicht zurück (Erfassung oder Fortschritt), Menü bleibt erreichbar.
- Zwei Zähler-Kacheln: „EK = 0 € / fehlt" und „EK größer als VK" mit Anzahl
  und Kurz-Hinweis.
- Erklärungstext über der Liste erklärt beide Probleme und die Spalten
  (Verkäufe/Jahr = verkaufte Menge der letzten 12 Monate; Abweichung = EK
  gegenüber VK in Prozent).
- Liste „Sortiert nach Problem" mit zwei Badges (Anzahl je Problem). Je Zeile:
  Bezeichnung, rechts die kompakte Wertegruppe **EK · VK · Verk./Jahr · Abw.**
  (Abw. rot, wenn EK über VK), darunter die Marke „EK über VK · Verlust x €"
  (rot) bzw. „EK = 0 € / fehlt" (gelb). Warengruppe steht in der Zeile
  mitgeliefert, falls Bezeichnung allein nicht eindeutig ist (kleine
  Zusatzzeile wie im Fortschritt).
- Laden schlägt fehl → verständliche Meldung, keine halbe Liste; Zurück
  funktioniert.
- Leere Liste (keine Auffälligkeiten) → freundlicher Hinweis, keine leere Karte.
- Keine Aktion je Zeile (reine Prüfliste). Gestaltung folgt inventur.css und
  dl-design.css (Kompaktheit, 44-px-Trefferflächen, vier Zielansichten).

**Testfälle:**

### Ergänzung: mobile Liste und Filter

- Die Liste nutzt die volle verfügbare Breite. Auf dem Handy steht die
  vollständige Beschreibung über den vier Preiswerten, nicht in einer
  schmalen Restspalte. Artikelnummer, Warengruppe und Problemmarke bleiben.
- Nur der Bereich Preisprüfung scrollt vertikal; keine verschachtelte
  Scrollsperre verhindert das Erreichen der letzten Zeile.
- Suche nach Beschreibung oder Artikelnummer (ohne Beachtung der Großschreibung)
  und Problemfilter „Alle“, „EK fehlt“, „EK über VK“ wirken gemeinsam auf
  geladene Einträge. Kappung bleibt bestehen und wird ausdrücklich angezeigt.
  Gesamtzähler bleiben unverändert; keine Treffer erhalten einen eigenen Hinweis.
- **TC-P1-05:** Lange Beschreibung erhält mobil die volle Zeilenbreite;
  keine horizontale Seitenüberbreite, letzte von 40 Zeilen erreichbar,
  alle vier Preiswerte und Artikelnummer erhalten, in vier Zielansichten.
- **TC-P1-06:** Suche nach Name/Nummer, kombinierter Problemfilter,
  keine Treffer und Zurücksetzen funktionieren; Gesamtzähler bleiben erhalten.

- **TC-P1-01:** API klassifiziert korrekt: Artikel mit EK = 0/fehlt nur in
  Problem A; EK > VK nur in Problem B (auch VK = 0 → Abweichung null, Verlust
  = EK); unauffällige Artikel fehlen; Zähler stimmen mit Listengrößen überein.
- **TC-P1-02:** Sortierung und Kappung: Problem B vor A, je Problem
  Warengruppe dann Bezeichnung; mehr als 500 Treffer → 500 Einträge und
  `hasMore: true`, Zähler bleibt echt.
- **TC-P1-03:** UI zeigt Zähler, Badges, Zeilen mit EK/VK/Verk./Jahr/Abw. und
  Marken korrekt; fehlende Werte erscheinen als „—"; leere Liste zeigt
  Hinweis; Ladefehler zeigt Meldung; Zurück kehrt zur Herkunftsansicht zurück.
- **TC-P1-04:** Ohne Token kein Zugriff; Ansicht ist rein lesend (keine
  POST-/Schreibaufrufe im Ablauf).
