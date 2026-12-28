# Kunden: Passwort anzeigen und prominenter Abholtermin — Aufgaben

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md)

| ID | Aufgabe | Abhängigkeit | Abnahme |
|---|---|---|---|
| P01 | Gemeinsamen Baustein `password-toggle.js` mit Wrapper, Lucide-Symbolen, Zustand, Typ-Beobachtung und Verbergen implementieren | — | TC-PW-01..04 |
| P02 | Baustein in Shop, Konto und Mittagstisch einbinden; Emoji-Schalter im Shop entfernen | P01 | TC-PW-01..03 |
| P03 | Abholtermin-Chip im freigegebenen Stil, Marke und lange/kurze Wochentage umsetzen; Dark-Mode | — | TC-AT-01..04 |
| P04 | Playwright-Fälle für alle Seiten auf vier Ansichten, Hell/Dunkel, Tastatur und Geometrie schreiben und ausführen; vorhandene Shop-/Konto-Tests gezielt wiederholen | P02,P03 | TC-PW-01..04, TC-AT-01..05 |
| P05 | Diff, Whitespace und Nachweise prüfen | P04 | keine Fremdänderungen, kein Echtkonto, keine Passwörter in Logs |
