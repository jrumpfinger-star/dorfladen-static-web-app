"""Shared price and unit normalization for catalog display and order validation."""

import re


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
