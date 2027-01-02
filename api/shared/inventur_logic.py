"""Fachlogik der Inventur-Web-App (/inventur).

Alle Regeln aus specs/inventur/spec.md, ohne Dataverse-Details: Der Zugriff
läuft über ein Repository (``inventur_dv.DataverseRepo``), das in den Tests
durch eine Attrappe ersetzt wird.

Leitlinie: **fail-closed**. Ist ein Schreibvorgang nicht eindeutig sicher
(doppelter Schlüssel, veralteter Stand, unklare Referenz), wird NICHT
geschrieben, sondern ein typischer Fehler mit verständlicher Meldung
geliefert.
"""

import logging
from calendar import monthrange
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

_log = logging.getLogger("inventur")

INT_MIN = -2147483648
INT_MAX = 2147483647
KEY_MAX = 850
NAME_MAX = 850
YEAR_MAX = 4000
PAGE_SIZE = 50
PP_LIMIT = 500

STATUS_BY_VALUE = {769580000: "geplant", 769580001: "aktiv", 769580002: "abgeschlossen"}
VALUE_BY_STATUS = {v: k for k, v in STATUS_BY_VALUE.items()}
UNITS = {"0": "Stück", "3": "Gramm"}


class ApiError(Exception):
    """Fachlicher Fehler mit HTTP-Status, Code und deutscher Meldung."""

    def __init__(self, status, code, message, **extra):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra


class VersionConflict(Exception):
    """Dataverse hat die bedingte Änderung abgelehnt (Stand veraltet)."""


def _round2(value):
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _position_value(article, ek, quantity):
    """Warenwert einer Position. EK bei Gewichtseinheit 3 (Gramm) gilt je kg."""
    value = float(ek) * float(quantity)
    return value / 1000.0 if (article or {}).get("unit") == "3" else value


def _comparison_ek(article, ek):
    """Power-BI-Vergleichs-EK: bei EK über VK einen VK-basierten EK ansetzen."""
    if ek is None or not article or article.get("vk") is None:
        return ek
    vk = float(article["vk"])
    if vk >= float(ek):
        return ek
    divisor = 1.19 if str(article.get("tax")) == "4" else 1.07
    return vk / divisor * 0.67


def _preispruefung_eintrag(article):
    """Auffälliger Artikel oder None. _problem: "ekUeberVk" | "ekFehlt"."""
    ek, vk = article.get("ek"), article.get("vk")
    verkauf = article.get("verkaufJahr")
    name = article.get("name") or ""
    nummer = str(article.get("nummer") or "").strip()
    warengruppe = (article.get("warengruppe") or "").strip()
    verkauf_jahr = None if verkauf is None else float(verkauf)
    if ek is None or float(ek) == 0:
        return {"id": article["id"], "nummer": nummer, "name": name, "warengruppe": warengruppe,
                "ek": None, "vk": None if vk is None else float(vk),
                "verkaufJahr": verkauf_jahr, "abweichung": None, "verlust": None,
                "_problem": "ekFehlt"}
    if vk is None or float(ek) <= float(vk):
        return None
    ek, vk = float(ek), float(vk)
    abweichung = None if vk == 0 else int(round((ek - vk) / vk * 100))
    return {"id": article["id"], "nummer": nummer, "name": name, "warengruppe": warengruppe,
            "ek": _round2(ek), "vk": _round2(vk), "verkaufJahr": verkauf_jahr,
            "abweichung": abweichung, "verlust": _round2(ek - vk),
            "_problem": "ekUeberVk"}


def _half_year_cutoff(today):
    year, month = today.year, today.month - 6
    if month < 1:
        year -= 1
        month += 12
    return today.replace(year=year, month=month, day=min(today.day, monthrange(year, month)[1]))


def _sold_in_period(article, start, end):
    last_sale = article.get("lastSale")
    if not last_sale:
        return False
    try:
        sold_at = datetime.fromisoformat(last_sale.replace("Z", "+00:00"))
    except (AttributeError, TypeError, ValueError):
        _log.warning("Ungültiges letztes Verkaufsdatum für Inventurartikel %s", article["id"])
        return False
    if sold_at.tzinfo is not None:
        sold_at = sold_at.astimezone(timezone.utc)
    return start <= sold_at.date() <= end


def ek_suggestion(article):
    """EK für NEUE Positionen: letzter EK, sonst VK / MwSt * 0,67 (wie PowerApps)."""
    last = article.get("lastEk") or 0
    if last:
        return _round2(last)
    vk = article.get("vk") or 0
    factor = Decimal("1.07") if article.get("tax") == 9 else Decimal("1.19")
    return _round2(Decimal(str(vk)) / factor * Decimal("0.67"))


def position_key(inventory, article):
    """Originalschlüssel: Inventurname + "-" + Artikel[Strichcode]."""
    code = (article.get("articleCode") or "").strip()
    if not code:
        raise ApiError(422, "article_key_missing",
                       "Für diesen Artikel fehlt der Artikel-Strichcode. Er kann nicht erfasst werden.")
    key = inventory["name"] + "-" + code
    if len(key) > KEY_MAX:
        raise ApiError(422, "key_too_long",
                       "Inventurname und Barcode ergeben zusammen mehr als 850 Zeichen. "
                       "Diese Position kann nicht gespeichert werden.")
    return key


def _integer(value, label):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int):
        raise ApiError(400, "invalid_number", f"{label}: Bitte eine ganze Zahl eingeben.")
    if value < INT_MIN or value > INT_MAX:
        raise ApiError(400, "out_of_range", f"{label}: Die Zahl liegt außerhalb des erlaubten Bereichs.")
    return value


def compute_total(quantity, plus):
    """Menge ist die Basis, Plus die Differenz. Leere Basis zählt bei Plus als 0."""
    base = _integer(quantity, "Menge")
    extra = _integer(plus, "Plus")
    total = base if extra is None else (base or 0) + extra
    if total is not None and (total < INT_MIN or total > INT_MAX):
        raise ApiError(400, "out_of_range",
                       "Die Gesamtmenge liegt außerhalb des erlaubten Bereichs. Bitte Menge oder Plus korrigieren.")
    return total


def _public_inventory(inv, name_locked=None):
    data = {
        "id": inv["id"], "name": inv["name"], "year": inv.get("year") or "",
        "date": inv.get("date") or "", "status": STATUS_BY_VALUE.get(inv.get("status")),
        "version": inv["version"],
    }
    if name_locked is not None:
        data["nameLocked"] = name_locked
    return data


def _public_article(article):
    unit = (article.get("unit") or "").strip()
    supported = unit in UNITS and bool((article.get("articleCode") or "").strip())
    return {
        "id": article["id"], "name": article["name"], "code": article.get("code") or "",
        "articleCode": article.get("articleCode") or "", "vk": article.get("vk"),
        "lastEk": article.get("lastEk"), "tax": article.get("tax"), "unit": unit,
        "unitLabel": UNITS.get(unit), "supported": supported,
        "ekSuggestion": ek_suggestion(article),
    }


def _public_position(pos):
    return {"id": pos["id"], "quantity": pos.get("quantity"), "ek": pos.get("ek"), "version": pos["version"]}


class InventurService:
    def __init__(self, repo):
        self.repo = repo

    # ---------- Lesen ----------
    def inventories(self):
        return [_public_inventory(i) for i in self.repo.list_inventories()]

    def inventory(self, inventory_id):
        inv = self._inventory(inventory_id)
        return _public_inventory(inv, self.repo.inventory_has_positions(inv["id"], inv["name"]))

    def search_articles(self, term, after=None):
        term = (term or "").strip()[:100]
        rows = self.repo.search_articles(term, after, PAGE_SIZE + 1)
        more = len(rows) > PAGE_SIZE
        rows = rows[:PAGE_SIZE]
        return {
            "articles": [_public_article(a) for a in rows],
            "hasMore": more,
            "after": rows[-1].get("search") if more and rows else None,
        }

    def article_by_barcode(self, barcode):
        barcode = (barcode or "").strip()
        if not barcode or len(barcode) > 100:
            raise ApiError(400, "invalid_barcode", "Bitte einen gültigen Barcode angeben.")
        found = self.repo.find_articles_by_barcode(barcode)
        if not found:
            raise ApiError(404, "article_not_found",
                           "Artikel nicht gefunden – bitte erneut scannen oder Barcode prüfen.")
        if len(found) > 1:
            raise ApiError(409, "article_ambiguous",
                           "Dieser Barcode gehört zu mehreren Artikeln. Bitte den Artikel über die Suche wählen.")
        return _public_article(found[0])

    def position(self, inventory_id, article_id):
        inv = self._inventory(inventory_id)
        article = self._article(article_id)
        pos = self._find_position(inv, article)
        return {"position": _public_position(pos) if pos else None}

    def progress(self, inventory_id):
        """Zähler, Warenwert (EK) gesamt/je Warengruppe und letzte Erfassungen."""
        inv = self._inventory(inventory_id)
        positions = self.repo.progress_positions(inv["id"])
        articles = self.repo.progress_articles()
        today = datetime.now(timezone.utc).date()
        cutoff = _half_year_cutoff(today)

        groups = {}

        def group_data(name):
            return groups.setdefault(name, {"total": 0, "captured": 0,
                                            "value": 0.0, "comparison_value": 0.0})

        by_lower = {}
        active_articles = set()
        for article in articles:
            article_id = article["id"].lower()
            by_lower[article_id] = article
            if not _sold_in_period(article, cutoff, today):
                continue
            active_articles.add(article_id)
            group = group_data(article["warengruppe"] or "Ohne Warengruppe")
            group["total"] += 1

        value_total = 0.0
        comparison_value_total = 0.0
        recent = []
        seen_articles = set()
        for pos in positions:
            article_id = (pos.get("articleId") or "").lower()
            article = by_lower.get(article_id)
            if pos.get("quantity") is not None and article_id in active_articles:
                seen_articles.add(article_id)
            name = (article["warengruppe"] if article else "") or "Ohne Warengruppe"
            group = group_data(name)
            comparison_ek = _comparison_ek(article, pos.get("ek"))
            if pos.get("ek") is not None and pos.get("quantity") is not None:
                value = _position_value(article, pos["ek"], pos["quantity"])
                value_total += value
                group["value"] += value
            if comparison_ek is not None and pos.get("quantity") is not None:
                comparison_value = _position_value(article, comparison_ek, pos["quantity"])
                comparison_value_total += comparison_value
                group["comparison_value"] += comparison_value
            if len(recent) < 12:
                recent.append({
                    "article": article["name"] if article else (pos.get("articleNumber") or "Artikel"),
                    "quantity": pos.get("quantity"),
                    "unit": (article["unit"] if article else "") or "",
                    "value": (None if pos.get("ek") is None else
                              _round2(_position_value(article, pos["ek"], pos["quantity"])))
                             if pos.get("quantity") is not None else None,
                    "comparisonValue": (None if comparison_ek is None else
                                         _round2(_position_value(article, comparison_ek, pos["quantity"])))
                                        if pos.get("quantity") is not None else None,
                    "at": pos.get("at"),
                })

        for article_id in seen_articles:
            article = by_lower[article_id]
            groups[article["warengruppe"] or "Ohne Warengruppe"]["captured"] += 1

        group_list = sorted(
            ({"name": name, "articlesTotal": data["total"], "articlesCaptured": data["captured"],
              "valueEk": _round2(data["value"]),
              "valueEkComparison": _round2(data["comparison_value"])} for name, data in groups.items()),
            key=lambda g: (-g["valueEk"], g["name"]))
        return {
            "inventory": _public_inventory(inv),
            "articlesTotal": len(active_articles),
            "articlesCaptured": len(seen_articles),
            "positions": len(positions),
            "valueEk": _round2(value_total),
            "valueEkComparison": _round2(comparison_value_total),
            "groups": group_list,
            "recent": recent,
        }

    def preispruefung(self):
        """EK-Datenprüfung: Artikel mit EK = 0/fehlt und EK über VK, im letzten Halbjahr verkauft (nur lesen)."""
        today = datetime.now(timezone.utc).date()
        cutoff = _half_year_cutoff(today)
        artikel = [a for a in self.repo.preispruefung_artikel() if _sold_in_period(a, cutoff, today)]
        sortiment = len(artikel)
        gruppen = {"ekUeberVk": [], "ekFehlt": []}
        for article in artikel:
            eintrag = _preispruefung_eintrag(article)
            if eintrag:
                gruppen[eintrag.pop("_problem")].append(eintrag)
        result = {"sortiment": sortiment}
        for problem in ("ekUeberVk", "ekFehlt"):
            liste = gruppen[problem]
            liste.sort(key=lambda e: (e["warengruppe"].casefold(), e["name"].casefold()))
            result[problem] = {
                "count": len(liste),
                "hasMore": len(liste) > PP_LIMIT,
                "artikel": liste[:PP_LIMIT],
            }
        return result

    # ---------- Schreiben: Positionen ----------
    def save_position(self, data):
        inv = self._inventory(data.get("inventoryId"))
        if STATUS_BY_VALUE.get(inv.get("status")) != "aktiv":
            raise ApiError(409, "inventory_not_active",
                           "Diese Inventur ist nicht mehr aktiv. Es wurde nichts gespeichert.")
        article = self._article(data.get("articleId"))
        public_article = _public_article(article)
        if not public_article["supported"]:
            raise ApiError(422, "unit_unsupported",
                           "Für diesen Artikel ist die Mengenerfassung noch nicht unterstützt.")
        total = compute_total(data.get("quantity"), data.get("plus"))
        base_version = data.get("baseVersion")
        if base_version is not None and not isinstance(base_version, str):
            raise ApiError(400, "invalid_version", "Der Stand der Position fehlt oder ist ungültig.")
        key = position_key(inv, article)
        current = self._find_position(inv, article)

        if current is None:
            if base_version:
                raise ApiError(409, "conflict",
                               "Die Position hat sich seit dem Laden geändert. Es wurde nichts gespeichert.",
                               current=None)
            return {"position": self._create(inv, article, key, total)}

        if not base_version:
            raise ApiError(409, "conflict",
                           "Für diesen Artikel gibt es inzwischen eine Position. Es wurde nichts gespeichert.",
                           current=_public_position(current))
        if base_version != current["version"]:
            raise ApiError(409, "conflict",
                           "Die Position wurde inzwischen geändert. Es wurde nichts gespeichert.",
                           current=_public_position(current))
        try:
            updated = self.repo.update_position(current["id"], total, current["version"])
        except VersionConflict:
            fresh = self._find_position(inv, article)
            raise ApiError(409, "conflict",
                           "Die Position wurde inzwischen geändert. Es wurde nichts gespeichert.",
                           current=_public_position(fresh) if fresh else None)
        return {"position": _public_position(updated)}

    def _create(self, inv, article, key, total):
        created = self.repo.create_position(
            inv["id"], article["id"], key, article["articleCode"], article["unit"], total, ek_suggestion(article))
        # Nachprüfung: Parallele Erstanlage oder Umbenennung der Inventur dürfen keine
        # Doppelposition bzw. keinen verwaisten Schlüssel hinterlassen.
        same = self.repo.find_positions(key)
        fresh_inv = self.repo.get_inventory(inv["id"])
        if len(same) != 1 or same[0]["id"] != created["id"] or not fresh_inv or fresh_inv["name"] != inv["name"]:
            self.repo.delete_position(created["id"])
            raise ApiError(409, "conflict",
                           "Gleichzeitig wurde dieselbe Position oder Inventur geändert. "
                           "Es wurde nichts gespeichert; bitte Artikel neu laden.", current=None)
        return _public_position(created)

    # ---------- Schreiben: Inventuren ----------
    def save_inventory(self, data):
        name = data.get("name")
        year = data.get("year")
        date = data.get("date")
        status = data.get("status")
        if not isinstance(name, str) or not name.strip():
            raise ApiError(400, "name_required", "Bitte einen Inventurnamen eingeben.")
        if len(name) > NAME_MAX:
            raise ApiError(400, "name_too_long", "Der Inventurname darf höchstens 850 Zeichen enthalten.")
        if year is not None and (not isinstance(year, str) or len(year) > YEAR_MAX):
            raise ApiError(400, "year_too_long", "Das Feld Jahr darf höchstens 4000 Zeichen enthalten.")
        if status not in (None, "") and status not in VALUE_BY_STATUS:
            raise ApiError(400, "invalid_status", "Der Status ist ungültig.")
        if date not in (None, "") and not _valid_date(date):
            raise ApiError(400, "invalid_date", "Das Startdatum ist ungültig.")
        status_value = VALUE_BY_STATUS.get(status) if status else None
        inventory_id = data.get("id")

        if not inventory_id:
            if self.repo.inventory_name_exists(name, None):
                raise ApiError(409, "name_exists",
                               "Es gibt bereits eine Inventur mit diesem Namen. "
                               "Positionsschlüssel müssten sonst doppelt vergeben werden.")
            created = self.repo.create_inventory(
                {"name": name, "year": year or None, "date": date or None, "status": status_value})
            return {"inventory": _public_inventory(created, False)}

        inv = self._inventory(inventory_id)
        base_version = data.get("baseVersion")
        if not isinstance(base_version, str) or not base_version:
            raise ApiError(400, "invalid_version", "Der Stand der Inventur fehlt oder ist ungültig.")
        if base_version != inv["version"]:
            raise ApiError(409, "conflict",
                           "Die Inventur wurde inzwischen geändert. Es wurde nichts gespeichert.",
                           current=_public_inventory(inv))
        renamed = name != inv["name"]
        if renamed:
            if self.repo.inventory_has_positions(inv["id"], inv["name"]):
                raise ApiError(409, "name_locked",
                               "Der Name kann nicht mehr geändert werden, weil bereits Positionen erfasst sind.")
            if self.repo.inventory_name_exists(name, inv["id"]):
                raise ApiError(409, "name_exists", "Es gibt bereits eine Inventur mit diesem Namen.")
        changes = {"name": name, "year": year or None, "status": status_value}
        old_date = inv.get("date") or ""
        if (date or "") != old_date[:10]:
            # Uhrzeit des Bestandswerts beibehalten, damit Datum-/Zeitbedeutung nicht kippt.
            changes["date"] = ((date + old_date[10:]) if date and len(old_date) > 10 else (date or None))
        try:
            updated = self.repo.update_inventory(inv["id"], changes, inv["version"])
        except VersionConflict:
            fresh = self.repo.get_inventory(inv["id"])
            raise ApiError(409, "conflict",
                           "Die Inventur wurde inzwischen geändert. Es wurde nichts gespeichert.",
                           current=_public_inventory(fresh) if fresh else None)
        if renamed and self.repo.inventory_has_positions(inv["id"], inv["name"]):
            # Zwischenzeitlich wurde erfasst: Umbenennung zurücknehmen, Schlüssel bleiben stimmig.
            self.repo.update_inventory(inv["id"], {"name": inv["name"]}, None)
            raise ApiError(409, "name_locked",
                           "Während des Speicherns wurde eine Position erfasst. "
                           "Der Name wurde nicht geändert.")
        return {"inventory": _public_inventory(updated, False)}

    # ---------- Hilfen ----------
    def _inventory(self, inventory_id):
        if not isinstance(inventory_id, str) or not _valid_guid(inventory_id):
            raise ApiError(400, "invalid_inventory", "Die Inventur ist ungültig.")
        inv = self.repo.get_inventory(inventory_id)
        if not inv:
            raise ApiError(404, "inventory_not_found", "Die Inventur wurde nicht gefunden.")
        return inv

    def _article(self, article_id):
        if not isinstance(article_id, str) or not _valid_guid(article_id):
            raise ApiError(400, "invalid_article", "Der Artikel ist ungültig.")
        article = self.repo.get_article(article_id)
        if not article:
            raise ApiError(404, "article_not_found", "Der Artikel wurde nicht gefunden.")
        return article

    def _find_position(self, inv, article):
        key = position_key(inv, article)
        found = self.repo.find_positions(key)
        if len(found) > 1:
            raise ApiError(409, "duplicate_position",
                           "Für diesen Artikel gibt es in dieser Inventur mehrere Positionen. "
                           "Aus Sicherheitsgründen wird nichts geändert. Bitte die Daten bereinigen lassen.")
        if not found:
            return None
        pos = found[0]
        for have, want in ((pos.get("inventoryId"), inv["id"]), (pos.get("articleId"), article["id"])):
            if have and have.lower() != want.lower():
                raise ApiError(409, "reference_mismatch",
                               "Die vorhandene Position verweist auf eine andere Inventur oder einen anderen "
                               "Artikel. Aus Sicherheitsgründen wird nichts geändert.")
        return pos


def _valid_guid(value):
    import re
    return bool(re.fullmatch(r"[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}", value))


def _valid_date(value):
    import datetime
    if not isinstance(value, str) or len(value) != 10:
        return False
    try:
        datetime.date.fromisoformat(value)
        return True
    except ValueError:
        return False
