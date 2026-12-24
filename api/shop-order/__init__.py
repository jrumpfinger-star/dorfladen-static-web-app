from shared.zeit import jetzt_lokal  # noqa: E402
"""
Shop Order API
POST: Place a new order (requires JWT)
POST ?action=reorder-preview: Read-only catalog/pickup-day check (no stock data)
GET: Fetch orders (customer: own orders; CMS: all orders)
PATCH: Update order status (CMS only)

Abholtermin und Mindestbestellwert werden anhand der aktuellen Öffnungszeiten
und CMS-Konfiguration geprüft. Fehlende Konfigurationswerte verwenden die
vorhandenen Standardwerte; ein fehlgeschlagener Abruf blockiert die Bestellung.
Ältere Clients ohne Slot verwenden weiterhin _calc_abholdatum().
"""
import azure.functions as func
import json
from email import policy
from email.parser import BytesParser
import os
import sys
import uuid
import logging
import msal
import requests
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from datetime import datetime, timedelta

from shared.shop_konto import account_can_shop, decode_customer_token, get_customer_records
from shared.shop_pricing import calc_menge_vk, normalize_warengruppe
from shared.shop_order_workflow import (
    STATUS_ABGEHOLT,
    STATUS_ABHOLBEREIT,
    STATUS_FAKTURIERT,
    STATUS_IN_BEARBEITUNG,
    STATUS_NEU,
    STATUS_STORNIERT,
    STATUS_LABELS,
    prepare_admin_order_patch,
)


DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"
ENTITY_SET = "dl_shopbestellungs"

BESTELLSCHLUSS_HOUR = 16  # Fallback, nur verwendet wenn Frontend keinen Slot sendet
MINDESTBESTELLWERT_DEFAULT = 10.0  # Fallback – wird aus CMS-Config überschrieben


def _load_checkout_settings(base_url, headers):
    settings = {
        "shop_mindestbestellwert": Decimal(str(MINDESTBESTELLWERT_DEFAULT)),
        "shop_vorlauf_h": Decimal("2"),
        "shop_abhol_offset_h": Decimal("1"),
    }
    query = " or ".join(f"dl_schluessel eq '{key}'" for key in settings)
    response = requests.get(
        f"{base_url}/api/data/v9.2/dl_seiteninhalts",
        params={"$filter": query, "$select": "dl_schluessel,dl_wert"},
        headers=headers, timeout=15,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Checkout settings returned {response.status_code}")
    try:
        data = response.json()
    except ValueError as exc:
        raise RuntimeError("Invalid checkout settings response") from exc
    if not isinstance(data, dict) or not isinstance(data.get("value"), list) or data.get("@odata.nextLink"):
        raise RuntimeError("Incomplete checkout settings")
    seen = set()
    for item in data["value"]:
        if not isinstance(item, dict):
            raise RuntimeError("Invalid checkout setting")
        key = item.get("dl_schluessel")
        if key not in settings or key in seen:
            raise RuntimeError("Invalid checkout setting key")
        seen.add(key)
        try:
            value = Decimal(str(item.get("dl_wert")))
        except InvalidOperation as exc:
            raise RuntimeError("Invalid checkout setting value") from exc
        if not value.is_finite() or value < 0:
            raise RuntimeError("Invalid checkout setting range")
        settings[key] = value
    return settings


def _resolve_pickup_slot(slot, settings, base_url, headers):
    from shared.feiertage import ist_feiertag

    if slot is None:
        slot = {"datum": _calc_abholdatum(), "period": "vm"}
    if not isinstance(slot, dict):
        raise ValueError("Bitte wählen Sie ein gültiges Abholzeitfenster.")
    raw_date = slot.get("datum")
    period = slot.get("period", "vm")
    if not isinstance(raw_date, str) or period not in ("vm", "nm"):
        raise ValueError("Bitte wählen Sie ein gültiges Abholzeitfenster.")
    try:
        pickup_date = datetime.strptime(raw_date, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError("Der gewählte Abholtag ist ungültig.") from exc
    if pickup_date.strftime("%Y-%m-%d") != raw_date:
        raise ValueError("Der gewählte Abholtag ist ungültig.")
    now = jetzt_lokal()
    days_ahead = (pickup_date.date() - now.date()).days
    if days_ahead < 0 or days_ahead >= 8 or ist_feiertag(pickup_date):
        raise ValueError("Der gewählte Abholtag ist nicht mehr verfügbar. Bitte wählen Sie neu.")
    response = requests.get(
        f"{base_url}/api/data/v9.2/dl_oeffnungszeits",
        params={"$filter": f"dl_wochentag eq {101000 + pickup_date.weekday()} and dl_name eq 'Dorfladen'"},
        headers=headers, timeout=15,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Checkout opening hours returned {response.status_code}")
    try:
        data = response.json()
    except ValueError as exc:
        raise RuntimeError("Invalid checkout opening hours response") from exc
    if not isinstance(data, dict):
        raise RuntimeError("Invalid checkout opening hours")
    hours = data.get("value")
    if not isinstance(hours, list) or data.get("@odata.nextLink") or len(hours) > 1:
        raise RuntimeError("Incomplete or ambiguous checkout opening hours")
    if hours and not isinstance(hours[0], dict):
        raise RuntimeError("Invalid checkout opening hours")
    if not hours or hours[0].get("dl_geschlossen"):
        raise ValueError("Das Geschäft ist am gewählten Abholtag geschlossen.")
    prefix = "dl_vormittag" if period == "vm" else "dl_nachmittag"
    record = hours[0]
    if not record.get(prefix + "_von") or not record.get(prefix + "_bis"):
        raise ValueError("Das gewählte Abholzeitfenster ist nicht verfügbar.")
    try:
        opening = datetime.strptime(str(record[prefix + "_von"])[:5], "%H:%M").time()
        closing = datetime.strptime(str(record[prefix + "_bis"])[:5], "%H:%M").time()
    except ValueError as exc:
        raise RuntimeError("Invalid checkout opening time") from exc
    start = datetime.combine(pickup_date.date(), opening, tzinfo=now.tzinfo)
    end = datetime.combine(pickup_date.date(), closing, tzinfo=now.tzinfo)
    pickup_start = start + timedelta(hours=float(settings["shop_abhol_offset_h"]))
    if end <= pickup_start:
        raise ValueError("Für dieses Zeitfenster ist keine Abholung mehr möglich.")
    if now >= start - timedelta(hours=float(settings["shop_vorlauf_h"])):
        raise ValueError("Der Bestellschluss für dieses Zeitfenster ist erreicht. Bitte wählen Sie neu.")
    return pickup_date, {
        "datum": raw_date, "period": period,
        "label": "Vormittag" if period == "vm" else "Nachmittag",
        "abhol_von": pickup_start.strftime("%H:%M"), "abhol_bis": end.strftime("%H:%M"),
    }


def get_token():
    from shared.dataverse import get_tenant_id, get_client_id
    tenant_id = get_tenant_id()
    client_id = get_client_id()
    client_secret = os.environ.get("DV_CLIENT_SECRET", "")
    target_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
    if not client_secret:
        return None
    try:
        a = msal.ConfidentialClientApplication(
            client_id,
            authority=f"https://login.microsoftonline.com/{tenant_id}",
            client_credential=client_secret,
        )
        r = a.acquire_token_for_client(scopes=[f"{target_url}/.default"])
        return r.get("access_token")
    except:
        return None


def get_cors_headers():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "*",
        "Content-Type": "application/json; charset=utf-8"
    }


def _base_url():
    return os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)


def _headers(token):
    return {
        "Authorization": f"Bearer {token}",
        "OData-MaxVersion": "4.0",
        "OData-Version": "4.0",
        "Accept": "application/json",
        "Content-Type": "application/json; charset=utf-8"
    }


def _verify_jwt(req):
    """Extract and verify JWT from X-Shop-Token header.
    Note: Azure SWA replaces the Authorization header with its own internal token,
    so we use a custom header instead.
    """
    token_str = req.headers.get("X-Shop-Token", "")
    if not token_str:
        # Fallback: try Authorization header (for local dev)
        auth = req.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token_str = auth[7:]
    if not token_str:
        return None
    return decode_customer_token(token_str)


def _json_error(message, status_code):
    return func.HttpResponse(
        json.dumps({"success": False, "error": message}, ensure_ascii=False),
        status_code=status_code, headers=get_cors_headers()
    )


def _load_checkout_customer(user, base_url, headers):
    try:
        customer_id = str(uuid.UUID(user.get("sub", "")))
    except (ValueError, TypeError, AttributeError):
        return None, _json_error("Bitte melden Sie sich erneut an.", 401)

    fields = (
        "dl_shopkundeid,dl_email,dl_aktiv,dl_konto_status,dl_email_verifiziert,"
        "dl_shopkonto_status,dl_mandatsstatus,dl_schapfl_kundennummer"
    )
    url = f"{base_url}/api/data/v9.2/dl_shopkundes({customer_id})"
    try:
        response = get_customer_records(requests, url, headers, params={"$select": fields}, timeout=15)
    except requests.RequestException:
        logging.exception("[shop-order] Customer status lookup failed")
        return None, _json_error("Der Kontostatus kann gerade nicht geprüft werden. Bitte versuchen Sie es erneut.", 503)

    if response.status_code == 404:
        return None, _json_error("Das Kundenkonto wurde nicht gefunden.", 401)
    if response.status_code != 200:
        logging.error("[shop-order] Customer status lookup returned %s: %s", response.status_code, response.text[:500])
        return None, _json_error("Der Kontostatus kann gerade nicht geprüft werden. Bitte versuchen Sie es erneut.", 503)

    try:
        customer = response.json()
    except ValueError:
        logging.exception("[shop-order] Invalid customer status response")
        return None, _json_error("Der Kontostatus kann gerade nicht geprüft werden. Bitte versuchen Sie es erneut.", 503)
    if not isinstance(customer, dict):
        return None, _json_error("Der Kontostatus kann gerade nicht geprüft werden. Bitte versuchen Sie es erneut.", 503)
    if (customer.get("dl_email") or "").strip().lower() != (user.get("email") or "").strip().lower():
        return None, _json_error("Bitte melden Sie sich erneut an.", 401)
    if not account_can_shop(customer):
        return None, _json_error("Ihr Kundenkonto ist für Shopbestellungen noch nicht freigegeben.", 403)
    return customer, None


def _load_current_customer(user, base_url, headers):
    try:
        customer_id = str(uuid.UUID(user.get("sub", "")))
    except (ValueError, TypeError, AttributeError):
        return None, _json_error("Bitte melden Sie sich erneut an.", 401)
    url = f"{base_url}/api/data/v9.2/dl_shopkundes({customer_id})"
    try:
        response = get_customer_records(requests, 
            url, headers,
            params={"$select": "dl_shopkundeid,dl_email,dl_aktiv,dl_konto_status"},
            timeout=15,
        )
    except requests.RequestException:
        logging.exception("[shop-order] Customer access lookup failed")
        return None, _json_error("Der Kontostatus kann gerade nicht geprüft werden.", 503)
    if response.status_code != 200:
        logging.error("[shop-order] Customer access lookup returned %s", response.status_code)
        return None, _json_error("Der Kontostatus kann gerade nicht geprüft werden.", 503)
    customer = response.json()
    if (customer.get("dl_email") or "").strip().lower() != (user.get("email") or "").strip().lower():
        return None, _json_error("Bitte melden Sie sich erneut an.", 401)
    if not account_can_login(customer):
        return None, _json_error("Dieses Kundenkonto ist gesperrt.", 403)
    return customer, None


def _fetch_all_dataverse(url, headers, params=None):
    items = []
    current_url = url
    current_params = params
    for _ in range(20):
        response = requests.get(current_url, params=current_params, headers=headers, timeout=30)
        if response.status_code != 200:
            raise RuntimeError(f"Dataverse returned {response.status_code}: {response.text[:500]}")
        try:
            data = response.json()
        except ValueError as exc:
            raise RuntimeError("Invalid Dataverse catalog response") from exc
        if (
            not isinstance(data, dict)
            or not isinstance(data.get("value"), list)
            or any(not isinstance(item, dict) for item in data["value"])
        ):
            raise RuntimeError("Invalid Dataverse catalog response")
        items.extend(data["value"])
        current_url = data.get("@odata.nextLink")
        if not current_url:
            return items
        current_params = None
    raise RuntimeError("Dataverse pagination exceeded the supported limit")


def _load_checkout_catalog(positionen, base_url, headers, pickup_date=None, unavailable=None):
    barcodes = []
    for pos in positionen:
        barcode = (pos.get("strichcode") or "").strip() if isinstance(pos, dict) else ""
        if not barcode or len(barcode) > 100:
            raise ValueError("Für einen Warenkorb-Artikel fehlt ein gültiger Strichcode.")
        if barcode not in barcodes:
            barcodes.append(barcode)

    freigaben = _fetch_all_dataverse(
        f"{base_url}/api/data/v9.2/dl_shopfreigabes",
        headers,
        {
            "$select": "dl_strichcode,dl_aktiv,dl_gueltig_bis,dl_verfuegbare_tage",
            "$filter": "dl_aktiv eq true",
        },
    )
    valid_on = pickup_date.date().isoformat() if pickup_date else jetzt_lokal().date().isoformat()
    freigaben_map = {}
    for freigabe in freigaben:
        barcode = (freigabe.get("dl_strichcode") or "").strip()
        if not barcode:
            continue
        gueltig_bis = (freigabe.get("dl_gueltig_bis") or "")[:10]
        if gueltig_bis and gueltig_bis < valid_on:
            continue
        if barcode in freigaben_map:
            raise RuntimeError(f"Mehrere aktive Shop-Freigaben für Strichcode {barcode}")
        freigaben_map[barcode] = freigabe

    missing = [barcode for barcode in barcodes if barcode not in freigaben_map]
    if missing:
        if unavailable is None:
            raise ValueError("Mindestens ein Artikel ist nicht mehr für den Shop freigegeben.")
        for barcode in missing:
            unavailable[barcode] = "Der Artikel ist für diesen Abholtag nicht für den Shop freigegeben."
        barcodes = [barcode for barcode in barcodes if barcode not in unavailable]
    if not barcodes:
        return {}

    escaped = [f"cr5d4_strichcode eq '{barcode.replace(chr(39), chr(39) * 2)}'" for barcode in barcodes]
    article_select = (
        "cr5d4_tableid,cr5d4_artikelnummeredeka,cr5d4_artikelbezeichnung,"
        "cr5d4_strichcode,cr5d4_vk_dorf,cr5d4_warengruppebez,cr5d4_mengentyp,"
        "cr5d4_mengeneinheit,cr5d4_gpfaktor,cr5d4_mengenerfassung,cr5d4_bestelleinheit"
    )
    articles = _fetch_all_dataverse(
        f"{base_url}/api/data/v9.2/cr5d4_tables",
        headers,
        {"$select": article_select, "$filter": " or ".join(escaped)},
    )
    article_map = {}
    for article in articles:
        barcode = (article.get("cr5d4_strichcode") or "").strip()
        if barcode in barcodes:
            if barcode in article_map:
                raise RuntimeError(f"Mehrere Artikelstammsätze für Strichcode {barcode}")
            article_map[barcode] = article
    missing = [barcode for barcode in barcodes if barcode not in article_map]
    if missing:
        if unavailable is None:
            raise ValueError("Mindestens ein Artikel ist im aktuellen Artikelstamm nicht verfügbar.")
        for barcode in missing:
            unavailable[barcode] = "Der Artikel ist im aktuellen Artikelstamm nicht verfügbar."
    if not article_map:
        return {}

    offers = _fetch_all_dataverse(
        f"{base_url}/api/data/v9.2/dl_angebotes",
        headers,
        {
            "$select": "dl_artikelnummer,dl_angebotspreis",
            "$filter": "dl_aktiv eq true",
        },
    )
    offer_map = {
        str(offer.get("dl_artikelnummer") or "").strip(): offer.get("dl_angebotspreis")
        for offer in offers
        if str(offer.get("dl_artikelnummer") or "").strip()
    }

    result = {}
    for barcode, article in article_map.items():
        name = (article.get("cr5d4_artikelbezeichnung") or "").strip()
        base_price = Decimal(str(article.get("cr5d4_vk_dorf") or "0"))
        if not name or not base_price.is_finite() or base_price <= 0:
            raise ValueError("Mindestens ein Artikel hat keinen gültigen Namen oder Preis.")

        warengruppe = normalize_warengruppe(article.get("cr5d4_warengruppebez") or "")
        displayed_price, displayed_unit = calc_menge_vk(
            base_price,
            article.get("cr5d4_mengentyp"),
            article.get("cr5d4_mengeneinheit"),
            article.get("cr5d4_gpfaktor"),
            article.get("cr5d4_mengenerfassung"),
            warengruppe,
        )
        order_unit = (article.get("cr5d4_bestelleinheit") or "").strip()
        if not order_unit:
            is_kg_metered = (
                (article.get("cr5d4_mengentyp") or "").strip().lower() == "kg"
                and str(article.get("cr5d4_mengenerfassung") or "").strip() == "3"
            )
            order_unit = "kg" if is_kg_metered else "Stück"
        is_weight = order_unit == "kg"

        article_number = (
            (article.get("cr5d4_artikelnummeredeka") or "").strip()
            or barcode
            or article.get("cr5d4_tableid", "")
        )
        offer_raw = offer_map.get(article_number)
        unit_price = base_price if is_weight else Decimal(str(displayed_price))
        if offer_raw not in (None, ""):
            offer_price = Decimal(str(offer_raw))
            if not offer_price.is_finite() or offer_price <= 0:
                raise ValueError("Ein aktiver Angebotspreis ist ungültig.")
            if is_weight and displayed_unit.strip().lower() == "100 g":
                offer_price *= 10
            unit_price = offer_price

        if pickup_date:
            js_weekday = str((pickup_date.weekday() + 1) % 7)
            available_days = (freigaben_map[barcode].get("dl_verfuegbare_tage") or "").strip()
            if available_days and js_weekday not in [day.strip() for day in available_days.split(",")]:
                message = f"{name} ist am gewählten Abholtag nicht verfügbar."
                if unavailable is None:
                    raise ValueError(message)
                unavailable[barcode] = message
                continue

        result[barcode] = {
            "artikelnummer": article_number,
            "bezeichnung": name,
            "einheit": order_unit,
            "gewichtsware": is_weight,
            "einzelpreis": unit_price,
        }
    return result


def _clean_order_positions(positionen, catalog):
    if not isinstance(positionen, list) or not positionen or len(positionen) > 100:
        raise ValueError("Der Warenkorb enthält keine gültigen Artikel.")

    clean = []
    total = Decimal("0.00")
    seen_barcodes = set()
    for pos in positionen:
        if not isinstance(pos, dict):
            raise ValueError("Ein Warenkorb-Artikel ist ungültig.")
        barcode = (pos.get("strichcode") or "").strip()
        if barcode in seen_barcodes:
            raise ValueError("Ein Artikel darf im Warenkorb nur einmal vorkommen.")
        seen_barcodes.add(barcode)
        article = catalog.get(barcode)
        if not article:
            raise ValueError("Mindestens ein Artikel ist nicht mehr verfügbar.")
        try:
            quantity = Decimal(str(pos.get("menge", "")))
        except (InvalidOperation, TypeError, ValueError):
            raise ValueError("Eine Warenkorb-Menge ist ungültig.")
        if not quantity.is_finite():
            raise ValueError("Eine Warenkorb-Menge ist ungültig.")

        if article["gewichtsware"]:
            if quantity < Decimal("0.05") or quantity > Decimal("9.999"):
                raise ValueError("Gewichtsartikel müssen zwischen 50 g und 9999 g liegen.")
        elif quantity < 1 or quantity > 99 or quantity != quantity.to_integral_value():
            raise ValueError("Stückzahlen müssen ganze Werte zwischen 1 und 99 sein.")

        unit_price = Decimal(str(article["einzelpreis"]))
        line_total = (unit_price * quantity).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        total += line_total
        clean.append({
            "artikelnummer": article["artikelnummer"],
            "bezeichnung": article["bezeichnung"],
            "menge": float(quantity),
            "einheit": article["einheit"],
            "einzelpreis": float(unit_price),
            "positionspreis": float(line_total),
            "strichcode": barcode,
            "gepackt": False,
            "gepackt_menge": 0,
        })
    return clean, total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _handle_reorder_preview(req, base_url, headers):
    """Check orderability only; the catalog does not contain stock quantities."""
    user = _verify_jwt(req)
    if not user:
        return _json_error("Bitte melden Sie sich an.", 401)
    _, customer_error = _load_checkout_customer(user, base_url, headers)
    if customer_error:
        return customer_error
    try:
        body = req.get_json()
    except ValueError:
        return _json_error("Die Anfrage konnte nicht gelesen werden. Bitte versuchen Sie es erneut.", 400)
    if not isinstance(body, dict):
        return _json_error("Bitte wählen Sie Artikel und einen Abholtermin.", 400)
    positionen = body.get("positionen")
    if not isinstance(positionen, list) or not positionen or len(positionen) > 100:
        return _json_error("Bitte wählen Sie zwischen einem und 100 Artikeln.", 400)
    if not isinstance(body.get("abholslot"), dict) or not body["abholslot"].get("datum"):
        return _json_error("Bitte wählen Sie einen gültigen Abholtermin.", 400)

    requested = []
    seen = set()
    try:
        for pos in positionen:
            if not isinstance(pos, dict):
                raise ValueError("Ein Warenkorb-Artikel ist ungültig.")
            barcode = pos.get("strichcode")
            if not isinstance(barcode, str) or not barcode.strip() or len(barcode.strip()) > 100:
                raise ValueError("Für einen Warenkorb-Artikel fehlt ein gültiger Strichcode.")
            barcode = barcode.strip()
            if barcode in seen:
                raise ValueError("Ein Artikel darf im Warenkorb nur einmal vorkommen.")
            seen.add(barcode)
            try:
                quantity = Decimal(str(pos.get("menge", "")))
            except InvalidOperation:
                raise ValueError("Eine Warenkorb-Menge ist ungültig.")
            if not quantity.is_finite() or quantity <= 0 or quantity > 99:
                raise ValueError("Eine Warenkorb-Menge ist ungültig.")
            requested.append({"strichcode": barcode, "menge": float(quantity)})

        settings = _load_checkout_settings(base_url, headers)
        pickup_date, slot = _resolve_pickup_slot(body["abholslot"], settings, base_url, headers)
        unavailable = {}
        catalog = _load_checkout_catalog(requested, base_url, headers, pickup_date, unavailable)
        positions = []
        total = Decimal("0.00")
        for pos in requested:
            barcode = pos["strichcode"]
            result = {
                "strichcode": barcode,
                "angeforderte_menge": pos["menge"],
                "katalog_bestellbar": barcode in catalog,
                "verfuegbare_menge": None if barcode in catalog else 0,
                "grund": unavailable.get(barcode),
            }
            if barcode in catalog:
                clean, line_total = _clean_order_positions([pos], catalog)
                result.update({
                    key: clean[0][key]
                    for key in ("artikelnummer", "bezeichnung", "einheit", "einzelpreis")
                })
                result["angefragter_positionspreis"] = float(line_total)
                total += line_total
            positions.append(result)
    except ValueError as exc:
        return _json_error(str(exc), 400)
    except Exception:
        logging.exception("[shop-order] Reorder catalog preview failed")
        return _json_error("Artikel und Abholzeiten können gerade nicht geprüft werden. Ihr Warenkorb bleibt unverändert. Bitte versuchen Sie es erneut.", 503)

    return func.HttpResponse(
        json.dumps({
            "success": True,
            "pruefumfang": "katalog_und_abholtag",
            "mengenverfuegbarkeit_geprueft": False,
            "hinweis": "Geprüft sind Katalog und Abholtag. Verfügbare Mengen können noch nicht geprüft werden; es wurden keine Artikel übernommen.",
            "abholslot": slot,
            "positionen": positions,
            "angefragter_katalogwert": float(total),
            "mindestbestellwert": float(settings["shop_mindestbestellwert"]),
        }, ensure_ascii=False),
        status_code=200, headers=get_cors_headers(),
    )



def _ostern(year):
    """Gauss-Osterformel: Ostersonntag berechnen."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return datetime(year, month, day)


def _bayern_feiertage(year):
    """Alle gesetzlichen Feiertage in Bayern für ein Jahr."""
    o = _ostern(year)
    feiertage = [
        datetime(year, 1, 1),    # Neujahr
        datetime(year, 1, 6),    # Hl. Drei Könige
        o + timedelta(days=-2),  # Karfreitag
        o + timedelta(days=1),   # Ostermontag
        datetime(year, 5, 1),    # Tag der Arbeit
        o + timedelta(days=39),  # Christi Himmelfahrt
        o + timedelta(days=50),  # Pfingstmontag
        o + timedelta(days=60),  # Fronleichnam
        datetime(year, 8, 15),   # Mariä Himmelfahrt
        datetime(year, 10, 3),   # Tag der dt. Einheit
        datetime(year, 11, 1),   # Allerheiligen
        datetime(year, 12, 25),  # 1. Weihnachtstag
        datetime(year, 12, 26),  # 2. Weihnachtstag
    ]
    return {d.strftime("%Y-%m-%d") for d in feiertage}


_feiertag_cache = {}

def _is_feiertag(d):
    """Prüft ob ein Datum ein bayerischer Feiertag ist."""
    y = d.year
    if y not in _feiertag_cache:
        _feiertag_cache[y] = _bayern_feiertage(y)
    return d.strftime("%Y-%m-%d") in _feiertag_cache[y]


def _is_closed(d):
    """Prüft ob der Laden an diesem Tag geschlossen ist (Sonntag oder Feiertag)."""
    return d.weekday() == 6 or _is_feiertag(d)


def _calc_abholdatum():
    """Calculate pickup date based on order time.
    Before 16:00 → next business day morning
    After 16:00 → day after next business day morning
    Skip Sundays and Bavarian public holidays
    """
    now = jetzt_lokal()
    hour = now.hour

    if hour < BESTELLSCHLUSS_HOUR:
        abhol = now + timedelta(days=1)
    else:
        abhol = now + timedelta(days=2)

    # Skip Sundays and Feiertage
    while _is_closed(abhol):
        abhol += timedelta(days=1)

    return abhol.strftime("%Y-%m-%d")


def _parse_zeitslot(raw):
    """Parse dl_abhol_zeitslot JSON string into dict, with fallback."""
    if not raw:
        return {"period": "vm", "label": "Vormittag", "von": "", "bis": ""}
    try:
        return json.loads(raw)
    except Exception:
        return {"period": "vm", "label": "Vormittag", "von": "", "bis": ""}


def _generate_bestellnummer():
    """Generate unique order number: DL-YYYYMMDD-XXXX"""
    now = jetzt_lokal()
    return f"DL-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"


def _store_checkout_transaction(customer, payload, base_url, headers):
    etag = customer.get("@odata.etag")
    if not etag:
        return None, _json_error("Der Kontostand hat keine Versionskennung. Bitte erneut versuchen.", 503)
    batch = "batch_" + uuid.uuid4().hex
    change = "changeset_" + uuid.uuid4().hex
    customer_id = customer["dl_shopkundeid"]
    lines = [
        f"--{batch}", f"Content-Type: multipart/mixed; boundary={change}", "",
        f"--{change}", "Content-Type: application/http", "Content-Transfer-Encoding: binary", "Content-ID: 1", "",
        f"PATCH {base_url}/api/data/v9.2/dl_shopkundes({customer_id}) HTTP/1.1",
        "Content-Type: application/json", f"If-Match: {etag}", "",
        json.dumps({"dl_shopkonto_status": "freigegeben"}), "",
        f"--{change}", "Content-Type: application/http", "Content-Transfer-Encoding: binary", "Content-ID: 2", "",
        f"POST {base_url}/api/data/v9.2/{ENTITY_SET} HTTP/1.1",
        "Content-Type: application/json", "", json.dumps(payload, ensure_ascii=False), "",
        f"--{change}--", f"--{batch}--", "",
    ]
    try:
        response = requests.post(
            f"{base_url}/api/data/v9.2/$batch",
            headers={**headers, "Content-Type": f"multipart/mixed; boundary={batch}"},
            data="\r\n".join(lines).encode("utf-8"), timeout=60,
        )
    except requests.RequestException:
        logging.exception("[shop-order] Atomic checkout outcome unclear")
        return None, _json_error("Das Bestellergebnis ist unklar. Bitte prüfen Sie Ihre Bestellungen, bevor Sie erneut bestellen.", 503)
    if response.status_code not in (200, 202):
        logging.error("[shop-order] Atomic checkout transport returned %s", response.status_code)
        return None, _json_error("Die Bestellung konnte nicht sicher gespeichert werden.", 503)
    content_type = response.headers.get("Content-Type", "")
    try:
        message = BytesParser(policy=policy.default).parsebytes(
            f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("ascii")
            + response.content
        )
        statuses = [
            int(part.get_payload(decode=True).splitlines()[0].split()[1])
            for part in message.walk() if part.get_content_type() == "application/http"
        ]
    except (ValueError, IndexError, TypeError, UnicodeError):
        logging.exception("[shop-order] Invalid atomic checkout response")
        return None, _json_error("Die Speicherbestätigung ist unklar. Bitte prüfen Sie Ihre Bestellungen vor einem erneuten Versuch.", 503)
    if 412 in statuses:
        return None, _json_error("Ihr Kontostatus wurde während des Bestellens geändert. Bitte prüfen Sie Ihr Konto.", 409)
    if len(statuses) != 2 or any(status not in (200, 201, 204) for status in statuses):
        logging.error("[shop-order] Atomic checkout returned operation statuses %s", statuses)
        return None, _json_error("Die Bestellung wurde nicht vollständig bestätigt. Bitte prüfen Sie Ihre Bestellungen.", 503)
    return response, None


def _handle_post(req, dv_token, base_url, headers):
    """Place a new order."""
    user = _verify_jwt(req)
    if not user:
        return _json_error("Bitte melden Sie sich an.", 401)

    customer, customer_error = _load_checkout_customer(user, base_url, headers)
    if customer_error:
        return customer_error

    try:
        body = req.get_json()
    except:
        return _json_error("Ungültiger JSON-Body", 400)
    if not isinstance(body, dict):
        return _json_error("Ungültiger JSON-Body", 400)

    positionen = body.get("positionen", [])
    anmerkungen = str(body.get("anmerkungen") or "").strip()
    abholslot = body.get("abholslot")  # {datum, period, label, abhol_von, abhol_bis}
    if not isinstance(positionen, list) or not positionen:
        return _json_error("Warenkorb ist leer.", 400)

    try:
        settings = _load_checkout_settings(base_url, headers)
        pickup_date, abholslot = _resolve_pickup_slot(abholslot, settings, base_url, headers)
    except ValueError as exc:
        return _json_error(str(exc), 400)
    except (requests.RequestException, RuntimeError, OverflowError):
        logging.exception("[shop-order] Checkout schedule validation failed")
        return _json_error("Abholzeiten und Bestellregeln können gerade nicht geprüft werden. Bitte versuchen Sie es erneut.", 503)

    try:
        catalog = _load_checkout_catalog(positionen, base_url, headers, pickup_date)
        clean_positionen, gesamtsumme = _clean_order_positions(positionen, catalog)
    except ValueError as exc:
        return _json_error(str(exc), 400)
    except Exception:
        logging.exception("[shop-order] Checkout catalog validation failed")
        return _json_error("Artikel, Preise und Freigaben können gerade nicht geprüft werden. Bitte versuchen Sie es erneut.", 503)

    mindestbestellwert = float(settings["shop_mindestbestellwert"])
    if gesamtsumme < settings["shop_mindestbestellwert"]:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Der Mindestbestellwert beträgt {mindestbestellwert:.2f} €. Aktueller Warenkorbwert: {gesamtsumme:.2f} €.", "mindestbestellwert": mindestbestellwert, "aktuell": float(gesamtsumme)}, ensure_ascii=False),
            status_code=400, headers=get_cors_headers()
        )

    bestellnummer = _generate_bestellnummer()
    now_str = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")

    abholdatum = abholslot["datum"]
    abhol_period = abholslot["period"]
    abhol_label = abholslot["label"]
    abhol_von = abholslot["abhol_von"]
    abhol_bis = abholslot["abhol_bis"]
    abhol_display = f"Abholung: {abholdatum} {abhol_label} ({abhol_von}–{abhol_bis} Uhr)"

    payload = {
        "dl_bestellnummer": bestellnummer,
        "dl_kunde_email": user["email"],
        "dl_kunde_name": user.get("name", ""),
        "dl_kunde_id": user["sub"],
        "dl_bestelldatum": now_str,
        "dl_abholdatum": abholdatum,
        "dl_abhol_zeitslot": json.dumps({"period": abhol_period, "label": abhol_label, "von": abhol_von, "bis": abhol_bis}, ensure_ascii=False),
        "dl_status": STATUS_NEU,
        "dl_gesamtsumme": float(gesamtsumme),
        "dl_anmerkungen": anmerkungen,
        "dl_positionen_json": json.dumps(clean_positionen, ensure_ascii=False),
    }
    # IBAN/Kontoinhaber: nur setzen wenn Felder in Dataverse existieren
    # Werden vorerst im Kundenstamm (dl_shopkundes) abgerufen statt in der Bestellung gespeichert

    try:
        r, transaction_error = _store_checkout_transaction(customer, payload, base_url, headers)
        if transaction_error:
            return transaction_error
        if r.status_code in (200, 202):
            # Send confirmation email (best-effort, direct import)
            try:
                api_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                if api_dir not in sys.path:
                    sys.path.insert(0, api_dir)
                from importlib import import_module
                notify_mod = import_module("shop-notify")
                ci = notify_mod.get_contact_info()
                laden_name = ci["name"]
                kunde_name = user.get("name", "")
                anrede = f"Liebe/r {kunde_name}" if kunde_name else "Liebe Kundin, lieber Kunde"
                slot_display = f"{abhol_label} ({abhol_von}–{abhol_bis} Uhr)" if abhol_von else abhol_label
                # Format date to German dd.mm.yyyy
                abholdatum_de = abholdatum
                try:
                    dp = abholdatum[:10].split("-")
                    if len(dp) == 3:
                        abholdatum_de = f"{dp[2]}.{dp[1]}.{dp[0]}"
                except Exception:
                    pass
                zahlungsart = "Lastschrift"
                email_subject = f"{laden_name} – Bestellbestätigung {bestellnummer}"
                zahlung_text = zahlungsart
                email_body = (
                    f"{anrede},\n\n"
                    f"vielen Dank für Ihre Bestellung! Wir haben folgende Bestellung erhalten "
                    f"und beginnen in Kürze mit der Zusammenstellung.\n\n"
                    f"[info:clipboard-list] Bestellnummer: {bestellnummer}\n"
                    f"[info:calendar] Abholung: {abholdatum_de}, {slot_display}\n"
                    f"[info:map-pin] Ort: {laden_name}, {ci['adresse']}\n"
                    f"[info:credit-card] Zahlung: {zahlung_text}\n"
                )
                if anmerkungen:
                    email_body += f"\n[info:message-square] Ihre Anmerkung: {anmerkungen}\n"
                email_body += (
                    f"\nSie erhalten eine weitere E-Mail, sobald Ihre Bestellung zur "
                    f"Abholung bereitsteht.\n\n"
                    f"[warn] Bitte holen Sie Ihre Bestellung zum gewählten Abholtermin ab. "
                    f"Verderbliche Ware, die nicht abgeholt wird und nicht mehr verkaufbar ist, "
                    f"wird in Rechnung gestellt.\n\n"
                    f"Bei Fragen erreichen Sie uns unter {ci['telefon']} oder "
                    f"per E-Mail an {ci['email']}.\n\n"
                    f"Herzliche Grüße\n"
                    f"Ihr {laden_name}-Team"
                )
                # Build positions table
                def _fmt_price(v):
                    try:
                        return f"{float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") + " €"
                    except (ValueError, TypeError):
                        return ""
                rows = ""
                for p in clean_positionen:
                    rows += (
                        f'<tr>'
                        f'<td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#1f2937">{p.get("bezeichnung","")}</td>'
                        f'<td style="padding:8px 6px;border-bottom:1px solid #f3f4f6;text-align:center;color:#6b7280">{p.get("menge","")} {p.get("einheit","")}</td>'
                        f'<td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;text-align:right;color:#1f2937;white-space:nowrap">{_fmt_price(p.get("positionspreis",0))}</td>'
                        f'</tr>'
                    )
                positions_html = (
                    f'<div style="margin-top:16px;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">'
                    f'<div style="background:#f0fdf4;padding:10px 14px;font-size:12px;font-weight:700;color:#166534;border-bottom:1px solid #e5e7eb">'
                    f'{notify_mod._icon("clipboard-list", "#166534", 14)} Ihre Bestellung im Überblick</div>'
                    f'<table style="width:100%;border-collapse:collapse;font-size:13px">'
                    f'<thead><tr style="background:#f9fafb">'
                    f'<th style="padding:8px 10px;text-align:left;font-size:11px;font-weight:600;color:#6b7280">Artikel</th>'
                    f'<th style="padding:8px 6px;text-align:center;font-size:11px;font-weight:600;color:#6b7280">Menge</th>'
                    f'<th style="padding:8px 10px;text-align:right;font-size:11px;font-weight:600;color:#6b7280">Preis</th>'
                    f'</tr></thead>'
                    f'<tbody>{rows}</tbody>'
                    f'<tfoot><tr style="background:#f0fdf4">'
                    f'<td colspan="2" style="padding:10px;font-weight:700;color:#166534;font-size:14px">Gesamt (ca.)</td>'
                    f'<td style="padding:10px;text-align:right;font-weight:700;color:#166534;font-size:14px">{_fmt_price(gesamtsumme)}</td>'
                    f'</tr></tfoot>'
                    f'</table></div>'
                )
                notify_mod.send_email(user["email"], kunde_name, email_subject, email_body, positions_html)
                logging.info("[shop-order] Confirmation email requested")
            except Exception as ne:
                logging.warning(f"[shop-order] Confirmation email failed (non-blocking): {ne}")

            # Send push notification to customer (best-effort)
            try:
                from shared.urls import get_public_origin
                _origin = get_public_origin(req)
                push_payload = {
                    "title": "✅ Bestellung bestätigt",
                    "message": f"Ihre Bestellung {bestellnummer} wurde aufgenommen. Abholung: {abhol_display}.",
                    "url": "/shop.html",
                    "origin": _origin,
                    "target_email": user["email"],
                    "tag": f"order-{bestellnummer}",
                }
                internal_url = f"{_origin}/api/push-send"
                requests.post(internal_url, json=push_payload, timeout=10)
            except Exception:
                pass

            return func.HttpResponse(
                json.dumps({
                    "success": True,
                    "bestellnummer": bestellnummer,
                    "abholdatum": abholdatum,
                    "gesamtsumme": float(gesamtsumme),
                    "positionen": len(clean_positionen),
                    "abhol_display": abhol_display,
                    "message": f"Bestellung {bestellnummer} aufgegeben! {abhol_display}"
                }, ensure_ascii=False),
                status_code=201, headers=get_cors_headers()
            )
        else:
            detail = r.text[:1000]
            logging.error(f"[shop-order] Dataverse POST {r.status_code}: {detail}")
            return func.HttpResponse(
                json.dumps({"success": False, "error": f"Dataverse {r.status_code}", "detail": detail}),
                status_code=500, headers=get_cors_headers()
            )
    except Exception as e:
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(e)}),
            status_code=500, headers=get_cors_headers()
        )


def _handle_get(req, dv_token, base_url, headers):
    """Fetch orders. ?mode=cms → all orders. Otherwise: customer's own orders."""
    mode = req.params.get("mode", "")

    user = _verify_jwt(req)

    if mode == "pack":
        # Pack mode: single order for packing
        order_id = req.params.get("id", "")
        if not order_id:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bestell-ID erforderlich"}),
                status_code=400, headers=get_cors_headers()
            )
        url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})?$select=dl_shopbestellungid,dl_bestellnummer,dl_kunde_email,dl_kunde_name,dl_bestelldatum,dl_abholdatum,dl_abhol_zeitslot,dl_status,dl_gesamtsumme,dl_anmerkungen,dl_positionen_json,dl_pack_json"
        try:
            r = requests.get(url, headers=headers, timeout=30)
            if r.status_code == 200:
                item = r.json()
                positionen = json.loads(item.get("dl_positionen_json", "[]"))
                pack_data = json.loads(item.get("dl_pack_json") or "{}")
                return func.HttpResponse(
                    json.dumps({"success": True, "order": {
                        "id": item.get("dl_shopbestellungid", ""),
                        "bestellnummer": item.get("dl_bestellnummer", ""),
                        "kunde_name": item.get("dl_kunde_name", ""),
                        "kunde_email": item.get("dl_kunde_email", ""),
                        "abholdatum": item.get("dl_abholdatum", ""),
                        "abhol_zeitslot": _parse_zeitslot(item.get("dl_abhol_zeitslot", "")),
                        "status": item.get("dl_status", 0),
                        "gesamtsumme": item.get("dl_gesamtsumme", 0),
                        "anmerkungen": item.get("dl_anmerkungen", ""),
                        "positionen": positionen,
                        "pack_data": pack_data
                    }}, ensure_ascii=False),
                    status_code=200, headers=get_cors_headers()
                )
            return func.HttpResponse(
                json.dumps({"success": False, "error": f"Dataverse {r.status_code}"}),
                status_code=r.status_code, headers=get_cors_headers()
            )
        except Exception as e:
            return func.HttpResponse(
                json.dumps({"success": False, "error": str(e)}),
                status_code=500, headers=get_cors_headers()
            )

    if mode == "cms":
        # CMS mode: return all orders (no JWT required for now, add admin check later)
        url = f"{base_url}/api/data/v9.2/{ENTITY_SET}?$select=dl_shopbestellungid,dl_bestellnummer,dl_kunde_email,dl_kunde_name,dl_bestelldatum,dl_abholdatum,dl_abhol_zeitslot,dl_status,dl_gesamtsumme,dl_anmerkungen,dl_positionen_json,dl_pack_json,dl_kunde_kommentar,dl_personal_antwort,dl_kommentar_gelesen&$orderby=createdon desc&$top=200"
    elif user:
        # Customer mode: own orders
        _, customer_error = _load_current_customer(user, base_url, headers)
        if customer_error:
            return customer_error
        email = user["email"]
        url = f"{base_url}/api/data/v9.2/{ENTITY_SET}?$filter=dl_kunde_email eq '{email}'&$select=dl_shopbestellungid,dl_bestellnummer,dl_bestelldatum,dl_abholdatum,dl_abhol_zeitslot,dl_status,dl_gesamtsumme,dl_anmerkungen,dl_positionen_json,dl_kunde_kommentar,dl_personal_antwort,dl_kommentar_gelesen&$orderby=createdon desc&$top=50"
    else:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Bitte melden Sie sich an."}),
            status_code=401, headers=get_cors_headers()
        )

    try:
        r = requests.get(url, headers=headers, timeout=30)
        if r.status_code == 200:
            items = r.json().get("value", [])
            orders = []
            for item in items:
                positionen = []
                try:
                    positionen = json.loads(item.get("dl_positionen_json", "[]"))
                except:
                    pass
                pack_data = None
                try:
                    raw = item.get("dl_pack_json")
                    if raw:
                        pack_data = json.loads(raw)
                except:
                    pass
                orders.append({
                    "id": item.get("dl_shopbestellungid", ""),
                    "bestellnummer": item.get("dl_bestellnummer", ""),
                    "kunde_email": item.get("dl_kunde_email", ""),
                    "kunde_name": item.get("dl_kunde_name", ""),
                    "bestelldatum": item.get("dl_bestelldatum", ""),
                    "abholdatum": item.get("dl_abholdatum", ""),
                    "abhol_zeitslot": _parse_zeitslot(item.get("dl_abhol_zeitslot", "")),
                    "status": item.get("dl_status", 0),
                    "status_text": STATUS_LABELS.get(item.get("dl_status", 0), "Unbekannt"),
                    "gesamtsumme": item.get("dl_gesamtsumme", 0),
                    "anmerkungen": item.get("dl_anmerkungen", ""),
                    "positionen": positionen,
                    "pack_data": pack_data,
                    "gepackt": bool(pack_data),
                    "kunde_kommentar": item.get("dl_kunde_kommentar", ""),
                    "personal_antwort": item.get("dl_personal_antwort", ""),
                    "kommentar_gelesen": item.get("dl_kommentar_gelesen", False)
                })
            return func.HttpResponse(
                json.dumps({"success": True, "orders": orders}, ensure_ascii=False),
                status_code=200, headers=get_cors_headers()
            )
        dv_detail = ""
        try:
            dv_detail = r.text[:500]
        except:
            pass
        logging.error("shop-order GET cms Dataverse %s: %s", r.status_code, dv_detail)
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}", "detail": dv_detail}),
            status_code=r.status_code, headers=get_cors_headers()
        )
    except Exception as e:
        logging.exception("shop-order GET cms exception")
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(e)}),
            status_code=500, headers=get_cors_headers()
        )


def _handle_patch(req, dv_token, base_url, headers):
    """Update order status (CMS) or customer cancellation."""
    try:
        body = req.get_json()
    except:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Ung?ltiger JSON-Body"}),
            status_code=400, headers=get_cors_headers()
        )

    order_id = (body.get("id") or "").strip()
    new_status = body.get("status")
    customer_action = (body.get("customer_action") or "").strip().lower()
    pack_json = body.get("pack_json")
    kunde_kommentar = body.get("kunde_kommentar")
    personal_antwort = body.get("personal_antwort")
    kommentar_gelesen = body.get("kommentar_gelesen")
    storno_grund = body.get("storno_grund")
    schapfl_storno_bestaetigt = body.get("schapfl_storno_bestaetigt") is True

    has_update = (new_status is not None or pack_json is not None or customer_action
                  or kunde_kommentar is not None or personal_antwort is not None
                  or kommentar_gelesen is not None or storno_grund is not None)
    if not order_id or not has_update:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "id und Änderung erforderlich"}),
            status_code=400, headers=get_cors_headers()
        )

    # Customer comment requires JWT + ownership check
    if kunde_kommentar is not None and not personal_antwort and not kommentar_gelesen and new_status is None and not pack_json:
        user = _verify_jwt(req)
        if not user:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bitte melden Sie sich an."}, ensure_ascii=False),
                status_code=401, headers=get_cors_headers()
            )
        _, customer_error = _load_current_customer(user, base_url, headers)
        if customer_error:
            return customer_error
        check_url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})?$select=dl_kunde_email"
        cr = requests.get(check_url, headers=headers, timeout=15)
        if cr.status_code != 200:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bestellung nicht gefunden"}, ensure_ascii=False),
                status_code=404, headers=get_cors_headers()
            )
        if (cr.json().get("dl_kunde_email") or "").lower() != (user.get("email") or "").lower():
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Diese Bestellung gehört nicht zu Ihrem Konto."}, ensure_ascii=False),
                status_code=403, headers=get_cors_headers()
            )

    if customer_action == "cancel":
        user = _verify_jwt(req)
        if not user:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bitte melden Sie sich an."}, ensure_ascii=False),
                status_code=401, headers=get_cors_headers()
            )
        _, customer_error = _load_current_customer(user, base_url, headers)
        if customer_error:
            return customer_error
        check_url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})?$select=dl_kunde_email,dl_status,dl_abholdatum,dl_abhol_zeitslot"
        cr = requests.get(check_url, headers=headers, timeout=30)
        if cr.status_code != 200:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bestellung nicht gefunden"}, ensure_ascii=False),
                status_code=404, headers=get_cors_headers()
            )
        order = cr.json()
        if (order.get("dl_kunde_email") or "").lower() != (user.get("email") or "").lower():
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Diese Bestellung gehört nicht zu Ihrem Konto."}, ensure_ascii=False),
                status_code=403, headers=get_cors_headers()
            )
        status = order.get("dl_status", 0)
        abholdatum = order.get("dl_abholdatum", "")
        now_local = jetzt_lokal()
        today = now_local.strftime("%Y-%m-%d")

        # Storno-Frist: 1h vor Öffnungszeit des gewählten Zeitslots am Abholtag
        # Shop hours: Mo-Fr VM 06:30, Sa 07:00; NM 16:30
        STORNO_VOR_H = 1
        cancel_allowed = True
        cancel_reason = ""
        if status >= STATUS_ABHOLBEREIT:
            cancel_allowed = False
            cancel_reason = "Die Bestellung ist bereits in der Pack-/Abholphase."
        elif abholdatum and today > abholdatum:
            cancel_allowed = False
            cancel_reason = "Der Abholtag ist bereits vorbei."
        elif abholdatum and today == abholdatum:
            # Check time-based deadline: 1h before opening time of the slot's period
            zeitslot = _parse_zeitslot(order.get("dl_abhol_zeitslot", ""))
            open_time_str = zeitslot.get("von", "")
            if open_time_str:
                # open_time_str is like "07:30" (Abholzeit start), but we need opening time
                # Opening time = Abholzeit - ABHOL_OFFSET_H (1h), stored as openFrom in frontend
                # Actually, slot.von = abholVon, opening = von - 1h offset
                # Better: use openFrom if available, otherwise derive from period defaults
                pass
            # Derive opening time from period and weekday
            period = zeitslot.get("period", "vm")
            try:
                abhol_date = datetime.strptime(abholdatum, "%Y-%m-%d")
                dow = abhol_date.weekday()  # 0=Mo ... 6=So
                # Shop hours indexed by ISO weekday
                SHOP_HRS = {0: (6.5, 16.5), 1: (6.5, None), 2: (6.5, 16.5), 3: (6.5, 16.5), 4: (6.5, 16.5), 5: (7, None)}
                hrs = SHOP_HRS.get(dow, (6.5, 16.5))
                if period == "nm" and hrs[1]:
                    open_h = hrs[1]
                else:
                    open_h = hrs[0]
                storno_deadline_h = open_h - STORNO_VOR_H
                now_h = now_local.hour + now_local.minute / 60.0
                if now_h >= storno_deadline_h:
                    storno_uhr = f"{int(storno_deadline_h)}:{int((storno_deadline_h % 1) * 60):02d}"
                    cancel_allowed = False
                    cancel_reason = f"Die Stornierungsfrist ({storno_uhr} Uhr) ist abgelaufen."
            except Exception as e:
                logging.warning(f"[shop-order] Error parsing cancel deadline: {e}")

        if not cancel_allowed:
            return func.HttpResponse(
                json.dumps({"success": False, "error": cancel_reason or "Diese Bestellung kann nicht mehr storniert werden."}, ensure_ascii=False),
                status_code=400, headers=get_cors_headers()
            )
        new_status = STATUS_STORNIERT

    patch_payload = {}
    workflow_order = None
    workflow_result = {}
    if pack_json is not None:
        if not isinstance(pack_json, dict):
            return _json_error("Packdaten müssen als Objekt übergeben werden.", 400)
    if new_status is not None or pack_json is not None:
        detail_url = (
            f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})"
            "?$select=dl_shopbestellungid,dl_status,dl_positionen_json,"
            "dl_gesamtsumme,dl_pack_json,dl_storno_grund"
        )
        try:
            detail_response = requests.get(detail_url, headers=headers, timeout=30)
        except requests.RequestException:
            logging.exception("[shop-order] Order workflow lookup failed")
            return _json_error("Bestellung kann gerade nicht geprüft werden. Bitte erneut versuchen.", 503)
        if detail_response.status_code != 200:
            return _json_error("Bestellung nicht gefunden oder nicht lesbar.", 404)
        try:
            workflow_order = detail_response.json()
        except ValueError:
            logging.error("[shop-order] Invalid order workflow lookup response")
            return _json_error("Bestelldaten sind ungültig.", 502)
        try:
            patch_payload, workflow_result = prepare_admin_order_patch(
                workflow_order,
                new_status=new_status,
                pack_data=pack_json,
                storno_grund=storno_grund,
                schapfl_storno_bestaetigt=schapfl_storno_bestaetigt,
            )
        except ValueError as exc:
            return _json_error(str(exc), 400)
    if kunde_kommentar is not None:
        patch_payload["dl_kunde_kommentar"] = kunde_kommentar.strip()
        patch_payload["dl_kommentar_gelesen"] = False  # new comment → unread
    if personal_antwort is not None:
        patch_payload["dl_personal_antwort"] = personal_antwort.strip()
    if kommentar_gelesen is not None:
        patch_payload["dl_kommentar_gelesen"] = bool(kommentar_gelesen)
    if storno_grund is not None:
        patch_payload["dl_storno_grund"] = storno_grund.strip()
    if workflow_result.get("automatic_empty_storno"):
        patch_payload["dl_storno_grund"] = "Keine Positionen nach der Packprüfung verfügbar"
    if not patch_payload:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Nichts zu aktualisieren"}),
            status_code=400, headers=get_cors_headers()
        )
    etag = workflow_order.get("@odata.etag") if workflow_order else None
    if workflow_order and not etag:
        return _json_error("Bestellversion fehlt; Änderung wurde nicht gespeichert.", 503)
    patch_headers = {**headers, "If-Match": etag or "*"}
    patch_url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})"

    try:
        r = requests.patch(patch_url, headers=patch_headers, json=patch_payload, timeout=30)
        if r.status_code in (200, 204):
            # Send push to customer when staff replies
            if personal_antwort:
                try:
                    fetch_url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})?$select=dl_kunde_email,dl_bestellnummer"
                    fr = requests.get(fetch_url, headers=headers, timeout=15)
                    if fr.status_code == 200:
                        odata = fr.json()
                        cust_email = odata.get("dl_kunde_email", "")
                        bestellnr = odata.get("dl_bestellnummer", "")
                        if cust_email:
                            from shared.urls import get_public_origin
                            _origin = get_public_origin(req)
                            internal_url = f"{_origin}/api/push-send"
                            requests.post(internal_url, json={
                                "title": "💬 Nachricht zu Ihrer Bestellung",
                                "message": personal_antwort.strip(),
                                "url": "/shop.html",
                                "origin": _origin,
                                "target_email": cust_email,
                                "tag": f"shop-reply-{bestellnr}",
                            }, timeout=10)
                except Exception as pe:
                    logging.warning(f"[shop-order] Push for reply failed: {pe}")
            response_body = {
                "success": True,
                "status": patch_payload.get("dl_status"),
                "status_text": STATUS_LABELS.get(patch_payload.get("dl_status"), ""),
                "automatic_empty_storno": workflow_result.get("automatic_empty_storno", False),
            }
            if "dl_positionen_json" in patch_payload:
                response_body["positionen"] = json.loads(patch_payload["dl_positionen_json"])
            if "dl_gesamtsumme" in patch_payload:
                response_body["gesamtsumme"] = patch_payload["dl_gesamtsumme"]
            return func.HttpResponse(
                json.dumps(response_body, ensure_ascii=False),
                status_code=200, headers=get_cors_headers()
            )
        if r.status_code == 412:
            return _json_error("Die Bestellung wurde parallel geändert. Bitte neu laden.", 409)
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}"}),
            status_code=r.status_code, headers=get_cors_headers()
        )
    except Exception as e:
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(e)}),
            status_code=500, headers=get_cors_headers()
        )


def _handle_delete(req, dv_token, base_url, headers):
    """Permanently delete a shop order (CMS/admin action)."""
    try:
        body = req.get_json()
    except:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Ungültiger JSON-Body"}, ensure_ascii=False),
            status_code=400, headers=get_cors_headers()
        )
    order_id = (body.get("id") or "").strip()
    if not order_id:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "id erforderlich"}, ensure_ascii=False),
            status_code=400, headers=get_cors_headers()
        )
    delete_url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})"
    try:
        r = requests.delete(delete_url, headers=headers, timeout=30)
        if r.status_code in (200, 204):
            return func.HttpResponse(
                json.dumps({"success": True}, ensure_ascii=False),
                status_code=200, headers=get_cors_headers()
            )
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}"}, ensure_ascii=False),
            status_code=r.status_code, headers=get_cors_headers()
        )
    except Exception as e:
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(e)}, ensure_ascii=False),
            status_code=500, headers=get_cors_headers()
        )


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())

    from shared.auth import admin_auth_required

    admin_request = False
    if req.method == "GET":
        admin_request = req.params.get("mode", "") in ("cms", "pack")
    elif req.method == "DELETE":
        admin_request = True
    elif req.method == "PATCH":
        try:
            body = req.get_json()
        except Exception:
            body = {}
        admin_fields = ("status", "pack_json", "personal_antwort", "kommentar_gelesen")
        customer_only = (
            body.get("customer_action") == "cancel"
            and not any(body.get(key) is not None for key in admin_fields)
        ) or (
            body.get("kunde_kommentar") is not None
            and not any(body.get(key) is not None for key in admin_fields)
            and not body.get("customer_action")
        )
        admin_request = not customer_only
    if admin_request:
        auth_response = admin_auth_required(req)
        if auth_response is not None:
            return auth_response

    dv_token = get_token()
    if not dv_token:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Server-Auth-Fehler"}),
            status_code=500, headers=get_cors_headers()
        )

    base_url = _base_url()
    headers = _headers(dv_token)

    if req.method == "POST":
        action = req.params.get("action", "")
        if action == "reorder-preview":
            return _handle_reorder_preview(req, base_url, headers)
        if action:
            return _json_error("Diese Bestellaktion ist nicht verfügbar.", 400)
        return _handle_post(req, dv_token, base_url, headers)
    elif req.method == "GET":
        return _handle_get(req, dv_token, base_url, headers)
    elif req.method == "PATCH":
        return _handle_patch(req, dv_token, base_url, headers)
    elif req.method == "DELETE":
        return _handle_delete(req, dv_token, base_url, headers)

    return func.HttpResponse(
        json.dumps({"success": False, "error": "Methode nicht unterstützt"}),
        status_code=405, headers=get_cors_headers()
    )
