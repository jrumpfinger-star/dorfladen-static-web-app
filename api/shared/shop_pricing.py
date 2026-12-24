"""Shared price and unit normalization for catalog display and order validation."""

import re
from decimal import Decimal, InvalidOperation

from shared.dataverse import fetch_all_records


_KG_PREIS_WARENGRUPPEN = {"obst und gemüse", "obst", "gemüse"}


def _number(value, default=0):
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def normalize_warengruppe(name):
    name = str(name or "")
    name = re.sub(r"\s*\(?\d+%\)?", "", name)
    name = re.sub(r"\s+Bis\s+\d{4}.*$", "", name, flags=re.IGNORECASE)
    name = name.strip()
    if name == "Mopro":
        return "Molkereiprodukte"
    if name in ("Obst und Gemüse Stück", "Waage Gemüse Obst"):
        return "Obst und Gemüse"
    return name


def calc_menge_vk(preis, mengentyp, mengeneinheit, gpfaktor, mengenerfassung, warengruppe=""):
    mt = (mengentyp or "").strip().lower()
    me_val = str(mengenerfassung or "").strip()
    preis = _number(preis)
    gpfaktor = _number(gpfaktor, 1)
    vk_korr = preis
    menge_str = ""
    if mt == "kg" and me_val == "3":
        wg = (warengruppe or "").strip().lower()
        if wg in _KG_PREIS_WARENGRUPPEN:
            menge_str = "1 kg"
        else:
            vk_korr = round(preis / 10, 2)
            menge_str = "100 g"
    elif mt == "kg" and gpfaktor and gpfaktor != 1:
        vk_korr = round(preis * gpfaktor, 2)
        if mengeneinheit:
            menge_str = f"{mengeneinheit:g} kg"
    elif mt == "g" and mengeneinheit:
        menge_str = f"{int(mengeneinheit)} g"
    return vk_korr, menge_str


def load_shop_offers(base_url, headers, day):
    rows = fetch_all_records(
        f"{base_url}/api/data/v9.2/dl_angebotes", headers,
        {
            "$select": "dl_artikelnummer,dl_preis,dl_statt_preis,dl_gueltig_von,dl_gueltig_bis",
            "$filter": "dl_status eq 101001",
        },
    )
    offers = {}
    for row in rows:
        barcode = (row.get("dl_artikelnummer") or "").strip()
        valid_from = (row.get("dl_gueltig_von") or "")[:10]
        valid_to = (row.get("dl_gueltig_bis") or "")[:10]
        if not barcode or (valid_from and valid_from > day) or (valid_to and valid_to < day):
            continue
        try:
            price = Decimal(str(row.get("dl_preis")))
        except InvalidOperation as exc:
            raise RuntimeError("Ein aktiver Angebotspreis ist ungültig.") from exc
        if not price.is_finite() or price <= 0:
            raise RuntimeError("Ein aktiver Angebotspreis ist ungültig.")
        if barcode in offers:
            raise RuntimeError(f"Mehrere gültige Angebote für Strichcode {barcode}")
        offers[barcode] = {"preis": float(price), "statt": row.get("dl_statt_preis")}
    return offers
