# Mein Konto als modales Fenster — Specification

**Status:** umgesetzt
**Gemeldet:** „Warum muss ein eigenes Fenster aufgehen anstatt eines
modalen Dialoges mit einem Schließen-X-Button?"
Dazu, kurz danach: „Wenn man sich bei Mittagessen anmeldet, muss auch auf
der Homepage dies aktualisiert werden."

## Overview

„Mein Konto" navigierte bisher die **ganze Seite** weg
(`<a href="/mein-konto">`). Die berechtigte Rückfrage: Ein modales
Fenster mit Schließen-Kreuz gab es doch längst — Bestellstatus,
Mittagstisch und CMS öffnen alle im selben `mt-popup-overlay`
(Schließen-Kreuz, Klick daneben, Android-Zurück-Taste). Nur „Mein Konto"
tat das nicht.

## Requirements

### F1: „Mein Konto" nutzt das vorhandene modale Fenster

#### F1 Behaviour / Acceptance

- Die drei Einstiege auf der Startseite (Kopfleiste `#tb-konto`,
  Handy-Menü `#mob-konto`, Fußzeile) öffnen `/mein-konto` im
  bestehenden `mt-popup-overlay` statt die Seite zu verlassen.
- **Strg/Cmd/Umschalt-Klick oder Mittelklick** öffnen weiterhin einen
  echten neuen Tab — das `href`-Ziel bleibt deshalb erhalten, nur der
  normale Linksklick wird abgefangen (`event.preventDefault()`).
- Innerhalb des Fensters führt „Zur Startseite" **nicht** dazu, dass die
  komplette Homepage winzig im Bestell-Rahmen lädt — es schließt
  stattdessen das Fenster (`postMessage('closeMittagPopup')`), genau wie
  der bestehende „Zurück zum Dorfladen"-Link in
  `mittagstisch-bestellen.html`.
- Nach erfolgreichem Anmelden/Abmelden **innerhalb** des Fensters schließt
  sich das Fenster ebenso, statt die Startseite im Rahmen zu laden.

#### F1 Test Cases

Siehe `tests/konto-modal.spec.js`, TC-KM-01 bis TC-KM-04.

### F2: Das Konto-Symbol der Startseite bleibt aktuell

#### F2 Description

Zwei unabhängige Stellen können den Anmeldezustand ändern, ohne dass die
Startseite selbst neu lädt: das jetzt modale „Mein Konto" **und** das
Anmeldefenster im Mittagessen-Bestellformular (Spec
konto-waehrend-bestellung). Beide müssen dem Konto-Symbol Bescheid
geben.

#### F2 Behaviour / Acceptance

- `closeMittagPopup()` ruft nach dem Schließen `dlKontoStand()` auf —
  billig und schadlos, auch wenn der Dialog etwas anderes war als „Mein
  Konto".
- Das Anmeldefenster in `mittagstisch-bestellen.html` schickt nach
  erfolgreichem Anmelden `postMessage('dlKontoGeaendert')` an das
  übergeordnete Fenster, **falls eingebettet**. Die Startseite hört
  darauf und ruft ebenfalls `dlKontoStand()` auf.

#### F2 Test Cases

**TC-KM-05:** Anmelden im modalen „Mein Konto" — das Fenster schließt
sich, das Konto-Symbol zeigt sofort den Namen.

**TC-KM-06:** Anmelden im **Mittagessen-Bestellformular** (ein anderes
eingebettetes Fenster) — das Konto-Symbol der Startseite aktualisiert
sich ebenfalls, ohne dass dieses Fenster selbst schließt.

### F3: Keine Überlappung, kein versehentliches Verwerfen

#### F3 Description

Nachgemeldet, nach dem ersten Ausprobieren: „Dialog ist nicht modal.
Klick außerhalb schließt ihn. Außerdem Überlappung schließen."

#### F3 Behaviour / Acceptance

- Der eigene „Zur Startseite"-Knopf von `mein-konto.html` bleibt
  **eingebettet verborgen**. Stattdessen sitzt genau ein Textbutton
  „Schließen“ in der Konto-Kopfzeile. Direkt aufgerufen (eigene Adresse)
  bleibt „Zur Startseite“ sichtbar; „Schließen“ bleibt dort verborgen.
- Ein Klick **außerhalb** von „Mein Konto" schließt es **nicht** — das
  Fenster trägt Formulare (Anmeldung, Profil, Passwort), ein
  versehentlicher Klick daneben darf die Eingaben nicht wortlos
  verwerfen.
- Die einfacheren Lese-Dialoge (Bestellstatus, CMS) behalten ihren
  gewohnten Schnellschluss bei Klick daneben — der Schalter gilt gezielt
  nur für „Mein Konto".

#### F3 Test Cases

**TC-KM-03:** Der eigene „Zur Startseite"-Knopf bleibt eingebettet
verborgen (**TC-KM-03b:** direkt aufgerufen bleibt er sichtbar).

**TC-KM-03c:** Ein Klick daneben schließt „Mein Konto" nicht.

**TC-KM-03d:** Bei anderen Dialogen (Bestellstatus) schließt ein Klick
daneben weiterhin — unter 600px übersprungen, da das Fenster dort per
CSS randlos ist und es kein „daneben" gibt.

## Umsetzung

### Nachtrag: Textbutton statt schwebendem Kreuz

Ausdrücklich gewählt: „Schließen“ ohne X und ohne Zurück-Pfeil. Der
eingebettete Kopf verwendet den gemeinsamen Buttonstil, natürliche Breite,
Systemschrift und mindestens 44 px Bedienhöhe. Kein zusätzliches Overlay,
keine neue Leiste und keine zusätzliche Kopfzeilenhöhe.
Nur bei gleichursprünglichen Konto-URLs blendet der äußere Rahmen das
alte Kreuz aus; andere Popup-Ziele bleiben unverändert.

**TC-KM-07:** Auf allen vier Zielansichten in Hell/Dunkel genau ein
sichtbarer Schließen-Button, ohne Überlappung mit Titel oder Navigation.
Klick und Tastatur schließen über den bestehenden Ablauf; Browser-Zurück,
Klick-außerhalb-Sperre, An-/Abmeldung und direkter Seitenaufruf bleiben
erhalten. Keine fachlichen Funktionen oder Daten werden entfernt.
Das TEST-Banner darf weder den Button noch den Rahmen verdecken:
Die verfügbare Popup-Höhe berücksichtigt dessen gemessene Unterkante
beim Öffnen und bei Größenänderungen. Die iframe-Unterkante bleibt im
sichtbaren Fenster; der Button muss tatsächlich mit dem Zeiger erreichbar
sein, nicht nur innerhalb seiner eigenen Kopfzeile liegen.

### Nachtrag: Kontolöschung ohne Browser-Standarddialog

Die bestehende Löschanfrage verwendet `dlConfirm` statt `window.confirm`
und `window.alert`. Bestätigung und Erfolgsmeldung stehen zentriert im
sichtbaren Kontofenster, folgen dessen gemeinsamen Farben, Systemschrift,
Bedienmaßen und Dunkelmodus. Die kompakten Aktionen heißen „Abbrechen“
und „Löschung beantragen“; anfänglich ist die ungefährliche Aktion fokussiert.
Der Text unterscheidet die sofortige Zugangssperre von der nachgelagerten
Prüfung offener Vorgänge und gesetzlicher Aufbewahrungspflichten.

**TC-KM-08:** Auf allen vier Zielansichten in Hell/Dunkel liegt die Rückfrage
tatsächlich horizontal und vertikal im sichtbaren iframe zentriert. Alle
Inhalte und natürlich breiten Aktionen bleiben erreichbar. Abbrechen und
Escape senden keine Anfrage und geben den Fokus zurück; Tab bleibt im
Dialog. Erst Bestätigen sendet unverändert `delete_request` mit `confirm:true`.
Bei Erfolg wird die lokale Sitzung entfernt. Eine ebenso zentrierte
Erfolgsmeldung mit nur „Schließen“ ersetzt den Browser-Hinweis. Ihr Schließen
per Taste oder Zeiger führt über den vorhandenen Rückweg aus dem Konto.
Die gemeinsame Dialoghilfe unterstützt hierfür optional `cancel:false`;
bestehende zweifache Bestätigungen behalten ihr Verhalten.

**TC-KM-09:** Auch beim direkten Kontoseitenaufruf bleibt ein fehlgeschlagener
Löschantrag als sichtbarer Fehler erhalten. Das Konto bleibt angemeldet und
ein weiterer Versuch ist möglich; weder Abbrechen noch Escape lösen die
Löschung aus. Keine echte Kundenänderung ist Teil der Tests.

### Nachtrag: Rückkehr zum Aufrufkontext

**TC-KM-10:** „Schließen“, Anmelden, Abmelden und abgeschlossene Löschanfrage
kehren eingebettet zur weiterhin geöffneten aufrufenden Seite zurück.
Beim direkten Seitenaufruf heißt der Link „Zurück“ und nutzt bei vorhandenem
internen Aufrufkontext den Browserverlauf statt einer Startseitenumleitung.
Auch nach einem Neuladen bleibt dieser Kontext erhalten. Nur ohne
aufrufende Seite bleibt der bisherige Startseiten-Fallback bestehen.

**TC-KM-11:** Android-/Browser-Zurück schließt zunächst eine offene
Kontolöschungs- oder Widerrufsrückfrage ohne Anfrage. Erst der nächste
Zurück-Schritt schließt das Konto. Per Button geschlossene Dialoge bauen
ihren eigenen Verlaufseintrag ab; es bleiben keine leeren Zwischenschritte.
Eine Erfolgsmeldung wird durch Zurück wie durch „Schließen“ quittiert.
Warenkorb, Notiz, Abholung und Seitenzustand des Aufrufers bleiben erhalten.

- `static-site/index.html`: `dlOeffneKontoModal(e, el)` fängt den Klick
  ab; `closeMittagPopup()` ruft `dlKontoStand()`; der `message`-Listener
  kennt jetzt `dlKontoGeaendert`; `openMittagPopup(url, keinAussenKlick)`
  trägt einen zweiten, optionalen Schalter, den nur „Mein Konto" setzt.
- `static-site/mein-konto.html`: `kontoSchliessen()` ersetzt drei
  Stellen, die zuvor `location.href='/'` setzten (Anmelden, Abmelden,
  „Zur Startseite"-Link im Kopf); dieser Link bleibt eingebettet
  verborgen.
- `static-site/mittagstisch-bestellen.html`: `loginAbsenden()` schickt
  bei Erfolg `dlKontoGeaendert`, falls eingebettet.

## Gegenprobe

Ohne die Änderungen an den betroffenen Dateien (`git stash`) fallen die
jeweils zugehörigen Wächter. **TC-KM-04 (Strg-Klick) bleibt absichtlich
grün** — dieser Test prüft natives Browser-Verhalten, das durch die
Änderung nicht zerstört werden darf, nicht etwas, das die Änderung neu
erzeugt.

## Siehe auch

`specs/konto-mobil-sichtbar/spec.md` — zwei weitere Funde beim ersten
Ausprobieren auf dem Handy (kein sichtbarer Einstieg, Anmeldung aus dem
Menü schloss sich sofort wieder).
