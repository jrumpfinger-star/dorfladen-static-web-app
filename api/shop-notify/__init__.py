"""Persist and send staff-triggered notifications from saved order snapshots.

GET ?bestellnummer=... (or POST action=status) retrieves durable status.
POST action=retry requires id, current version, and explicit confirmation for
unknown provider outcomes. "accepted" means provider acceptance, not delivery.
"""
import azure.functions as func
import json
import os
import re
import time
import msal
import requests
from html import escape
from datetime import datetime


DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"

# Fallback contact info (overridden by Dataverse config key "shop_kontakt")
CONTACT_DEFAULTS = {
    "name": "Dorfladen Oberornau",
    "adresse": "Dorfplatz 1 · 84419 Obertaufkirchen",
    "telefon": "08082 / 622 99 91",
    "telefon_link": "+4980826229991",
    "email": "info@dorfladen-oberornau.de",
    "website": "www.dorfladen-oberornau.de",
    "website_url": "https://www.dorfladen-oberornau.de",
    "shop_url": "https://www.dorfladen-oberornau.de/shop.html",
    "logo_url": "https://www.dorfladen-oberornau.de/images/dorfladen-logo.png",
    # Absenderpostfach: Aus DIESEM Postfach wird gesendet, und nur hier
    # landet die Kopie in "Gesendet". `reply_to` ist lediglich die
    # Antwortadresse und hat darauf keinen Einfluss.
    #
    # ACHTUNG: Hier darf nur eine Adresse stehen, die Microsoft Graph im
    # Tenant als Benutzer aufloesen kann. "info@dorfladen-oberornau.de"
    # ist nachweislich KEINE solche Adresse — Graph antwortet darauf mit
    # 404 ErrorInvalidUser ("The requested user ... is invalid"), und es
    # geht dann gar keine Mail mehr raus. Als Absender taugt nur ein
    # Postfach, das Graph im Tenant aufloesen kann - deshalb steht hier
    # die onmicrosoft-Adresse. Fuer EMPFAENGER gilt das nicht: dorthin
    # darf jede beliebige Adresse gehen. Warum die .de-Adresse als
    # Empfaenger trotzdem abprallt, ist in der Spec bestellkopie-laden
    # ("Nachtrag") mit allen Messwerten aufgearbeitet. Vor einer
    # Umstellung erst die Domain im Tenant verifizieren und ein echtes
    # Postfach anlegen.
    "mailbox": "info@dorfladenoberornau.onmicrosoft.com",
    "reply_to": "info@dorfladen-oberornau.de",
    "slogan": "Ihr Nahversorger"
}

# Zwischenspeicher fuer die Kontaktdaten aus Dataverse.
#
# Frueher galt er unbegrenzt ("loaded once per function cold start"). Das
# war gefaehrlich: Eine fehlerhafte Kontaktangabe blieb in der Instanz
# haengen, auch nachdem sie in Dataverse laengst zurueckgestellt war —
# der Mailversand blieb dann bis zum naechsten Neustart tot. Genau das
# ist eingetreten, als testweise ein nicht aufloesbares Absenderpostfach
# hinterlegt wurde: Graph antwortete mit 404, und die Instanzen sendeten
# auch nach der Ruecknahme weiter ins Leere.
#
# Mit einer kurzen Haltezeit heilt sich das von selbst.
_CONTACT_TTL = 300  # Sekunden
_contact_cache = None
_contact_cache_zeit = 0.0


def get_contact_info():
    """Load shop contact info from Dataverse (key: shop_kontakt), fallback to defaults."""
    global _contact_cache, _contact_cache_zeit
    if _contact_cache is not None and (time.time() - _contact_cache_zeit) < _CONTACT_TTL:
        return _contact_cache

    import logging
    try:
        token = get_token()
        if not token:
            raise Exception("No Dataverse token")

        base_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
        headers = {
            "Authorization": f"Bearer {token}",
            "OData-MaxVersion": "4.0",
            "OData-Version": "4.0",
            "Accept": "application/json",
        }

        url = f"{base_url}/api/data/v9.2/dl_seiteninhalts?$filter=dl_schluessel eq 'shop_kontakt'&$select=dl_wert"
        r = requests.get(url, headers=headers, timeout=15)
        if r.status_code == 200:
            items = (r.json() or {}).get("value", [])
            if items and items[0].get("dl_wert"):
                dv_config = json.loads(items[0]["dl_wert"])
                merged = {**CONTACT_DEFAULTS, **dv_config}
                _contact_cache = merged
                _contact_cache_zeit = time.time()
                logging.info("[shop-notify] Contact info loaded from Dataverse")
                return merged
    except Exception as e:
        logging.warning(f"[shop-notify] Could not load contact from Dataverse: {e}")

    _contact_cache = CONTACT_DEFAULTS.copy()
    _contact_cache_zeit = time.time()
    return _contact_cache


def _kopie_adresse(ci):
    """Adresse fuer die CC-Kopie an den Laden.

    Bevorzugt `kopie_an` aus der Kontaktkonfiguration, sonst die
    allgemeine Ladenadresse `email`.

    Ein LEERER Eintrag bedeutet bewusst "Ladenadresse verwenden" und
    nicht "abschalten": Die CMS-Maske schreibt beim Speichern alle Felder
    zurueck, ein noch nie gefuelltes Feld waere also leer — einmal
    Speichern haette die Kopie sonst stillschweigend abgeschaltet.
    Abschalten geht nur ausdruecklich mit dem Wert "aus".
    """
    wert = str(ci.get("kopie_an") or "").strip()
    if wert.lower() == "aus":
        return ""
    return wert or str(ci.get("email") or "").strip()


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


def get_graph_token():
    """Get Microsoft Graph token for sending emails."""
    from shared.dataverse import get_tenant_id, get_client_id
    tenant_id = get_tenant_id()
    client_id = get_client_id()
    client_secret = os.environ.get("DV_CLIENT_SECRET", "")
    if not client_secret:
        return None
    try:
        a = msal.ConfidentialClientApplication(
            client_id,
            authority=f"https://login.microsoftonline.com/{tenant_id}",
            client_credential=client_secret,
        )
        r = a.acquire_token_for_client(scopes=["https://graph.microsoft.com/.default"])
        return r.get("access_token")
    except:
        return None


# ── Lucide-style inline SVG icons for email (16x16, stroke-based) ──
_LUCIDE_ICONS = {
    "clipboard-list": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg>',
    "calendar": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>',
    "map-pin": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>',
    "credit-card": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>',
    "message-square": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    "alert-triangle": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    "shopping-bag": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    "circle-check": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
    "circle-x": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
    "store": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>',
    "phone": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
    "mail": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    "globe": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>',
    "package-check": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 16 2 2 4-4"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/></svg>',
    "utensils": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
    "key": '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L21 5"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg>',
}


def _icon(name, color="#2e7d4f", size=16):
    """Return an inline SVG icon for use in HTML emails.
    Falls back to empty string if icon name is unknown."""
    svg = _LUCIDE_ICONS.get(name, "")
    if not svg:
        return ""
    svg = svg.replace('width="16"', f'width="{size}"').replace('height="16"', f'height="{size}"')
    svg = svg.replace('stroke="currentColor"', f'stroke="{color}"')
    return f'<span style="display:inline-block;vertical-align:middle;line-height:0;margin-right:6px">{svg}</span>'


def _info_row(icon_name, text, color="#2e7d4f"):
    """Build a styled info row with icon chip for email body."""
    return (
        f'<div style="display:flex;align-items:center;padding:11px 14px;margin:7px 0;'
        f'background:#f6fbf8;border:1px solid #e3f0e9;border-radius:12px;font-size:14px;color:#1f2937">'
        f'<span style="display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;'
        f'background:#fff;border-radius:9px;box-shadow:0 1px 3px rgba(0,0,0,.06);margin-right:12px;flex-shrink:0">'
        f'{_icon(icon_name, color, 18)}</span>'
        f'<span style="line-height:1.4">{text}</span></div>'
    )


def build_email_html(body_text, subject="", extra_html="", mit_shop_link=True):
    """Build a branded HTML email with logo, header, styled body, and footer.
    All contact details are loaded from Dataverse (key: shop_kontakt).
    extra_html is inserted after the body text (for tables etc.).

    ``mit_shop_link=False`` laesst den Shop-Knopf weg – bei Mails an Lieferanten
    (z. B. der Baeckerei-Bestellung) waere er fehl am Platz."""
    ci = get_contact_info()

    # Convert plain text lines to HTML paragraphs
    lines = body_text.split("\n")
    body_parts = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            body_parts.append('<div style="height:12px"></div>')
        elif stripped.startswith("•") or stripped.startswith("  •"):
            item_text = stripped.lstrip("• ").strip()
            body_parts.append(
                f'<div style="padding:6px 0 6px 16px;border-left:3px solid #2e7d4f">'
                f'{_icon("package-check", "#2e7d4f", 14)} {item_text}</div>'
            )
        elif stripped.startswith("Grund:"):
            body_parts.append(
                f'<div style="background:#fef3c7;border:1px solid #fbbf24;border-radius:8px;'
                f'padding:10px 14px;margin:8px 0;font-weight:600;color:#92400e">'
                f'{_icon("clipboard-list", "#92400e", 16)} {stripped}</div>'
            )
        elif stripped.startswith("[info:"):
            # Parse structured info lines: [info:icon_name] text
            m = re.match(r'\[info:(\w[\w-]*)\]\s*(.*)', stripped)
            if m:
                body_parts.append(_info_row(m.group(1), m.group(2)))
            else:
                body_parts.append(f'<div style="margin:4px 0;color:#1f2937">{stripped}</div>')
        elif stripped.startswith("[warn]"):
            warn_text = stripped.replace("[warn]", "").strip()
            body_parts.append(
                f'<div style="display:flex;align-items:flex-start;gap:8px;background:#fef3c7;'
                f'border:1px solid #fbbf24;border-radius:8px;padding:10px 14px;margin:12px 0;'
                f'font-size:13px;color:#92400e">'
                f'{_icon("alert-triangle", "#d97706", 18)}'
                f'<span>{warn_text}</span></div>'
            )
        elif stripped.startswith("Herzliche"):
            body_parts.append(
                f'<div style="margin-top:20px;color:#374151">{stripped}</div>'
            )
        elif stripped.startswith("Ihr Dorfladen") or stripped.startswith("Ihr " + ci["name"]):
            body_parts.append(
                f'<div style="font-weight:700;color:#2e7d4f;font-size:15px">{stripped}</div>'
            )
        else:
            body_parts.append(f'<div style="margin:4px 0;color:#1f2937">{stripped}</div>')

    body_html = "\n".join(body_parts)

    # Determine theme (accent gradient + header icon) based on subject
    theme = {"accent": "#2e7d4f", "dark": "#1b5e20", "icon": "package-check"}
    sl = subject.lower()
    if "storniert" in sl or "storno" in sl:
        theme = {"accent": "#dc2626", "dark": "#991b1b", "icon": "circle-x"}
    elif "abholbereit" in sl or "bereit" in sl:
        theme = {"accent": "#059669", "dark": "#047857", "icon": "circle-check"}
    elif "bestellbest" in sl:
        theme = {"accent": "#2e7d4f", "dark": "#1b5e20", "icon": "shopping-bag"}
    elif "nicht verf" in sl or "fehlende" in sl or "hinweis" in sl:
        theme = {"accent": "#d97706", "dark": "#b45309", "icon": "alert-triangle"}
    elif "mittagstisch" in sl:
        theme = {"accent": "#2e7d4f", "dark": "#1b5e20", "icon": "utensils"}
    elif "passwort" in sl:
        theme = {"accent": "#2563eb", "dark": "#1d4ed8", "icon": "key"}
    elif "bestätig" in sl or "willkommen" in sl:
        theme = {"accent": "#2e7d4f", "dark": "#1b5e20", "icon": "circle-check"}

    accent_color = theme["accent"]
    accent_dark = theme["dark"]
    header_icon = _icon(theme["icon"], "#fff", 26)

    # Short title for hero (strip "Dorfladen … – " prefix)
    short_subject = subject
    if "–" in subject:
        short_subject = subject.split("–", 1)[1].strip()

    cta_html = f'''
  <!-- CTA Button -->
  <div class="email-cta" style="background:#fff;padding:0 26px 28px;text-align:center">
    <a href="{ci['shop_url']}" style="display:inline-block;padding:14px 34px;background:{accent_color};background:linear-gradient(135deg,{accent_color},{accent_dark});color:#fff;
       text-decoration:none;border-radius:12px;font-weight:700;font-size:15px;box-shadow:0 6px 16px {accent_color}55">
      {_icon('shopping-bag', '#fff', 16)} Zum Dorfladen-Shop
    </a>
  </div>
''' if mit_shop_link else ''

    return f'''<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<style>
  @media only screen and (max-width:620px) {{
    .email-wrap {{ padding:8px 0 !important; }}
    .email-hero {{ padding:28px 18px 24px !important; border-radius:0 !important; }}
    .email-body {{ padding:22px 16px !important; }}
    .email-cta {{ padding:0 16px 22px !important; }}
    .email-footer {{ padding:20px 18px !important; border-radius:0 !important; }}
    .email-hero-title {{ font-size:19px !important; }}
  }}
</style>
</head>
<body style="margin:0;padding:0;background:#eef1f4;font-family:'Segoe UI',system-ui,-apple-system,sans-serif">
<div class="email-wrap" style="max-width:600px;margin:0 auto;padding:24px 12px">

  <!-- Hero header with gradient -->
  <div class="email-hero" style="background:{accent_color};background:linear-gradient(135deg,{accent_color},{accent_dark});border-radius:20px 20px 0 0;padding:34px 30px 28px;text-align:center">
    <a href="{ci['website_url']}" style="text-decoration:none;display:inline-block">
      <span style="display:inline-block;background:#fff;padding:10px 20px;border-radius:14px;box-shadow:0 6px 18px rgba(0,0,0,.18)">
        <img src="{ci['logo_url']}" alt="{ci['name']}" style="height:46px;max-width:180px;vertical-align:middle" />
      </span>
    </a>
    <div style="margin-top:18px;font-size:11px;color:rgba(255,255,255,.85);letter-spacing:2px;text-transform:uppercase;font-weight:600">
      {ci['name']} &middot; {ci['slogan']}
    </div>
    <div class="email-hero-title" style="margin-top:14px;font-size:22px;font-weight:800;color:#fff;line-height:1.35">
      {header_icon}<br>{short_subject}
    </div>
  </div>

  <!-- Body content -->
  <div class="email-body" style="background:#fff;padding:28px 26px;font-size:14px;line-height:1.7;color:#1f2937">
    {body_html}
    {extra_html}
  </div>

{cta_html}
  <!-- Footer -->
  <div class="email-footer" style="background:#111827;border-radius:0 0 20px 20px;padding:24px 26px;color:#d1d5db;font-size:12px;line-height:1.7">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
      {_icon('store', '#6ee7b7', 20)}
      <span style="font-weight:700;color:#fff;font-size:14px">{ci['name']}</span>
    </div>
    <div style="margin-left:2px">
      <div style="margin:3px 0">{_icon('map-pin', '#6ee7b7', 13)}{ci['adresse']}</div>
      <div style="margin:3px 0">{_icon('phone', '#6ee7b7', 13)}<a href="tel:{ci['telefon_link']}" style="color:#6ee7b7;text-decoration:none">{ci['telefon']}</a></div>
      <div style="margin:3px 0">{_icon('mail', '#6ee7b7', 13)}<a href="mailto:{ci['email']}" style="color:#6ee7b7;text-decoration:none">{ci['email']}</a></div>
      <div style="margin:3px 0">{_icon('globe', '#6ee7b7', 13)}<a href="{ci['website_url']}" style="color:#6ee7b7;text-decoration:none">{ci['website']}</a></div>
    </div>
    <div style="margin-top:14px;padding-top:12px;border-top:1px solid #374151;font-size:11px;color:#9ca3af">
      Diese E-Mail wurde automatisch erstellt. Bei Fragen antworten Sie einfach auf diese Mail.
    </div>
  </div>

</div>
</body></html>'''


def send_email(to_email, to_name, subject, body_text, extra_html="", reply_to=None,
               attachments=None, html_override=None, mit_shop_link=True,
               kopie_an_laden=False, sensitive=False):
    """Send email via Microsoft Graph API. Contact info from Dataverse.
    reply_to: optionale Reply-To-Adresse (z.B. no-reply); Standard = Kontakt-Reply-To.
    attachments: optionale Liste von Dateianhaengen, je
        {"name": "datei.docx", "content": <bytes>, "type": "<MIME-Typ>"}.
    sensitive: keine Empfaenger-/Betreff-/Providerinhalte protokollieren;
        nur fuer separat freigegebene vertrauliche Zustellablaeufe.
    html_override: fertiges HTML statt des Standard-Layouts (z.B. schlichte
        Geschaeftsmail an einen Lieferanten).
    mit_shop_link: Shop-Knopf im Layout. Bei Mails an Lieferanten abschalten.
    kopie_an_laden: Kopie (CC) an die Ladenadresse. Gedacht fuer Bestellungen
        an Lieferanten, damit im Laden nachvollziehbar bleibt, was bestellt
        wurde. Hintergrund: Gesendet wird aus dem technischen
        onmicrosoft.com-Postfach, die Kopie in "Gesendet" liegt also dort
        und nicht im Postfach des Ladens. Die CC-Kopie soll diese Luecke
        schliessen. ACHTUNG: Sie kommt nur an, wenn die Zieladresse
        tatsaechlich zustellbar ist. Fuer die Ladenadresse war das
        zeitweise NICHT der Fall - jede Lieferantenmail erzeugte dann
        zusaetzlich einen Unzustellbarkeitsbericht (Spec
        bestellkopie-laden, Abschnitt "Nachtrag"). Adresse aus der
        Kontaktkonfiguration (`kopie_an`, sonst `email`)."""
    import base64
    import logging
    if sensitive and kopie_an_laden:
        raise ValueError("Sensitive messages cannot be copied to another mailbox")
    token = get_graph_token()
    if not token:
        logging.warning("[shop-notify] No Graph token – cannot send email")
        return False, "No Graph token available"

    ci = get_contact_info()
    sender_mailbox = ci["mailbox"]
    sender_name = ci["name"]
    reply_to_addr = reply_to or ci["reply_to"]

    # Branded HTML email – oder vorgegebenes HTML unveraendert uebernehmen
    email_html = html_override if html_override else build_email_html(
        body_text, subject, extra_html, mit_shop_link=mit_shop_link)

    mail_payload = {
        "message": {
            "subject": subject,
            "body": {
                "contentType": "HTML",
                "content": email_html
            },
            "from": {
                "emailAddress": {
                    "address": sender_mailbox,
                    "name": sender_name
                }
            },
            "toRecipients": [{
                "emailAddress": {"address": to_email, "name": to_name or to_email}
            }],
            "replyTo": [{
                "emailAddress": {
                    "address": reply_to_addr,
                    "name": sender_name
                }
            }]
        },
        "saveToSentItems": "true"
    }

    kopie = _kopie_adresse(ci) if kopie_an_laden else ""
    # Nicht an sich selbst in Kopie: Geht die Mail ohnehin schon an die
    # Ladenadresse, waere die Kopie nur ein Doppel im Posteingang.
    if kopie and kopie.lower() != (to_email or "").strip().lower():
        mail_payload["message"]["ccRecipients"] = [{
            "emailAddress": {"address": kopie, "name": sender_name}
        }]

    if attachments:
        mail_payload["message"]["attachments"] = [
            {
                "@odata.type": "#microsoft.graph.fileAttachment",
                "name": a["name"],
                "contentType": a.get("type", "application/octet-stream"),
                "contentBytes": base64.b64encode(a["content"]).decode("ascii"),
            }
            for a in attachments
        ]

    url = f"https://graph.microsoft.com/v1.0/users/{sender_mailbox}/sendMail"
    r = requests.post(
        url,
        json=mail_payload,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json"
        },
        timeout=30
    )

    if r.status_code in (200, 202):
        if sensitive:
            logging.info("[shop-notify] Sensitive email accepted by provider")
            return True, "accepted"
        logging.info(f"[shop-notify] Email sent to {to_email}: {subject}")
        return True, "sent"
    else:
        if sensitive:
            logging.error("[shop-notify] Sensitive email provider returned %s", r.status_code)
            return False, f"Graph API error {r.status_code}"
        err = r.text[:200] if r.text else str(r.status_code)
        logging.error(f"[shop-notify] Email failed ({r.status_code}): {err}")
        return False, f"Graph API error {r.status_code}: {err}"


def get_cors_headers():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "*",
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
    }


def build_shop_email_html(message):
    """Render only shop order messages without email-client-dependent SVG."""
    ci = {**CONTACT_DEFAULTS, **get_contact_info()}
    parts = []
    for line in message["body"].splitlines():
        text = line.strip()
        if not text:
            continue
        info = re.match(r"\[info:[\w-]+\]\s*(.*)", text)
        if info:
            label, _, value = info.group(1).partition(":")
            if label == "Bestellnummer":
                continue
            parts.append(
                '<table role="presentation" width="100%" style="border-collapse:collapse">'
                '<tr><td style="padding:5px 8px 5px 0;width:100px;vertical-align:top;color:#526b5c">'
                + escape(label) + '</td><td style="padding:5px 0;font-weight:600">'
                + escape(value.strip()) + "</td></tr></table>"
            )
        elif text.startswith("[warn]") or text.startswith("Grund:") or text.startswith("•"):
            parts.append('<p style="margin:10px 0;padding:8px 12px;border-left:3px solid #b45309;background:#fff8eb">'
                         + escape(text.replace("[warn]", "").lstrip("• ").strip()) + "</p>")
        else:
            parts.append('<p style="margin:8px 0">' + escape(text) + "</p>")
    title = message["heading"]
    content = "".join(parts) + message["positions_html"]
    return f'''<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
</head><body style="margin:0;background:#eef1f4;color:#1f2937;font:16px/1.5 'Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" style="border-collapse:collapse"><tr><td align="center" style="padding:12px 8px">
<table role="presentation" width="100%" style="max-width:600px;border-collapse:collapse;background:#fff">
<tr><td style="padding:14px 20px;border-top:5px solid #2e7d4f;border-bottom:1px solid #dfe7e2">
<a href="{escape(ci['website_url'], quote=True)}" style="color:#245d3d;text-decoration:none"><img src="{escape(ci['logo_url'], quote=True)}" alt="{escape(ci['name'], quote=True)}" height="36" style="max-width:140px;height:36px;width:auto;border:0"></a>
<div style="font-size:12px;color:#526b5c">{escape(ci['name'])} · {escape(ci['slogan'])}</div></td></tr>
<tr><td style="padding:18px 20px;overflow-wrap:anywhere"><h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:600">{escape(title)}</h1>
<p style="margin:4px 0 14px;color:#526b5c;font-size:14px">Bestellung {escape(message['bestellnummer'])}</p>
{content}
<a href="{escape(ci['shop_url'], quote=True)}" style="display:inline-block;margin-top:14px;padding:12px 18px;background:#2e7d4f;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">Zum Dorfladen-Shop</a>
</td></tr><tr><td style="padding:12px 20px;border-top:1px solid #dfe7e2;color:#526b5c;font-size:12px">
<strong>{escape(ci['name'])}</strong><br>{escape(ci['adresse'])}<br>
<a href="tel:{escape(ci['telefon_link'], quote=True)}" style="color:#245d3d">{escape(ci['telefon'])}</a> ·
<a href="mailto:{escape(ci['email'], quote=True)}" style="color:#245d3d">{escape(ci['email'])}</a><br>
<a href="{escape(ci['website_url'], quote=True)}" style="color:#245d3d">{escape(ci['website'])}</a>
<p style="margin:8px 0 0">Diese Nachricht wurde automatisch erstellt. Bei Fragen können Sie direkt antworten.</p>
</td></tr></table></td></tr></table></body></html>'''


def _render_notification(body):
    bestellnummer = body.get("bestellnummer", "")
    kunde_email = body.get("kunde_email", "")
    kunde_name = body.get("kunde_name", "")
    abholdatum_raw = body.get("abholdatum", "")
    abholdatum = abholdatum_raw
    if abholdatum_raw:
        try:
            day = datetime.strptime(abholdatum_raw[:10], "%Y-%m-%d")
        except ValueError as exc:
            raise ValueError("Gespeichertes Abholdatum ist ungültig.") from exc
        weekday = ("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag")[day.weekday()]
        abholdatum = weekday + ", " + day.strftime("%d.%m.%Y")
    notify_type = body.get("type", "ready")
    missing_items = body.get("missing_items", [])

    storno_grund = body.get("storno_grund", "")
    anrede = f"Guten Tag {kunde_name}" if kunde_name else "Guten Tag"

    # Load contact info from Dataverse for dynamic email content
    ci = get_contact_info()
    laden_name = ci["name"]

    positionen = body.get("positionen", [])
    gesamtsumme = body.get("gesamtsumme", "")

    # ── Build email subject + body based on notification type ──
    email_subject = ""
    email_body = ""

    abhol_zeitslot = body.get("abhol_zeitslot", {})
    zahlungsart = body.get("zahlungsart", "")
    iban_masked = body.get("iban_masked", "")
    slot_label = (abhol_zeitslot.get("label") or (
        "Nachmittag" if abhol_zeitslot.get("period") == "nm" else "Vormittag"
    )) if abhol_zeitslot else "Kein Abholzeitfenster hinterlegt"
    slot_von = abhol_zeitslot.get("von", "") if abhol_zeitslot else ""
    slot_bis = abhol_zeitslot.get("bis", "") if abhol_zeitslot else ""
    slot_display = f"{slot_label} ({slot_von}–{slot_bis} Uhr)" if slot_von and slot_bis else slot_label

    if notify_type == "confirmation":
        # ── Bestellbestätigung nach Aufgabe ──
        email_subject = f"{laden_name} – Eingangsbestätigung {bestellnummer}"
        email_body = (
            f"{anrede},\n\n"
            f"vielen Dank für Ihre Bestellung! Wir haben folgende Bestellung erhalten. "
            f"Die Annahme durch unser Team bestätigen wir Ihnen separat.\n\n"
            f"[info:clipboard-list] Bestellnummer: {bestellnummer}\n"
            f"[info:calendar] Abholung: {abholdatum}, {slot_display}\n"
            f"[info:map-pin] Ort: {laden_name}, {ci['adresse']}\n"
        )
        if zahlungsart:
            zahlung_text = zahlungsart
            if iban_masked:
                zahlung_text += f" ({iban_masked})"
            email_body += f"[info:credit-card] Zahlung: {zahlung_text}\n"
        if body.get("anmerkungen"):
            email_body += f"\n[info:message-square] Ihre Anmerkung: {body['anmerkungen']}\n"
        email_body += (
            f"\nSie erhalten eine weitere Nachricht, sobald Ihre Bestellung zur "
            f"Abholung bereitsteht.\n\n"
            f"[warn] Bitte holen Sie Ihre Bestellung zum gewählten Abholtermin ab. "
            f"Verderbliche Ware, die nicht abgeholt wird und nicht mehr verkaufbar ist, "
            f"wird in Rechnung gestellt.\n\n"
            f"Bei Fragen erreichen Sie uns unter {ci['telefon']} oder "
            f"per E-Mail an {ci['email']}.\n\n"
            f"Herzliche Grüße\n"
            f"Ihr {laden_name}-Team"
        )

    elif notify_type == "accepted":
        email_subject = f"{laden_name} – Bestellung {bestellnummer} angenommen"
        email_body = (
            f"{anrede},\n\n"
            f"unser Team hat Ihre Bestellung {bestellnummer} angenommen "
            f"und beginnt mit der Zusammenstellung.\n\n"
            f"[info:calendar] Abholung: {abholdatum}, {slot_display}\n\n"
            f"Sie erhalten eine weitere Nachricht, sobald Ihre Bestellung abholbereit ist.\n\n"
            f"Herzliche Grüße\nIhr {laden_name}-Team"
        )

    elif notify_type == "cancelled":
        email_subject = f"{laden_name} – Ihre Bestellung {bestellnummer} wurde storniert"
        email_body = (
            f"{anrede},\n\n"
            f"Ihre Bestellung {bestellnummer} wurde storniert. "
            f"Eine Abholung ist nicht mehr erforderlich.\n\n"
            f"Grund: {storno_grund}\n\n"
            f"Bei Fragen zur Stornierung oder Abrechnung wenden Sie sich bitte an unser Team.\n\n"
            f"Herzliche Grüße\n"
            f"Ihr {laden_name}-Team"
        )

    elif notify_type == "missing_items" and (missing_items or body.get("delivery_changes")):
        items_list = "\n".join(f"  • {item}" for item in (body.get("delivery_changes") or missing_items))
        email_subject = f"{laden_name} – Ihre Bestellung {bestellnummer} wurde angepasst"
        email_body = (
            f"{anrede},\n\n"
            f"Beim Zusammenstellen Ihrer Bestellung {bestellnummer} "
            f"haben sich folgende Mengenänderungen ergeben:\n\n"
            f"[info:calendar] Abholung: {abholdatum}, {slot_display}\n\n"
            f"{items_list}\n\n"
            f"Berechnet werden nur die tatsächlich gepackten Mengen. "
            f"Unten finden Sie Ihre aktualisierte Bestellung. Wir informieren Sie, "
            f"sobald Ihre Bestellung abholbereit ist.\n\n"
            f"Herzliche Grüße\n"
            f"Ihr {laden_name}-Team"
        )

    elif notify_type == "ready":
        email_subject = f"{laden_name} – Ihre Bestellung {bestellnummer} ist abholbereit!"
        anmerkungen = body.get("anmerkungen", "")
        email_body = (
            f"{anrede},\n\n"
            f"gute Nachrichten! Ihre Bestellung {bestellnummer} wurde sorgfältig "
            f"zusammengestellt und liegt für Sie zur Abholung bereit.\n\n"
            f"[info:calendar] Abholung: {abholdatum}, {slot_display}\n"
            f"[info:map-pin] Ort: {laden_name}, {ci['adresse']}\n\n"
            f"Bitte holen Sie Ihre Bestellung im gewählten Abholzeitraum ab."
        )
        if anmerkungen:
            email_body += f"\n\n[info:message-square] Ihre Anmerkung: {anmerkungen}"
        email_body += (
            f"\n\nWir freuen uns auf Ihren Besuch!\n\n"
            f"Herzliche Grüße\n"
            f"Ihr {laden_name}-Team"
        )

    else:
        email_subject = f"{laden_name} – Bestellung {bestellnummer}"
        email_body = (
            f"{anrede},\n\n"
            f"es gibt Neuigkeiten zu Ihrer Bestellung {bestellnummer}.\n"
            f"Bitte schauen Sie in Ihrem Kundenkonto nach oder kontaktieren "
            f"Sie uns bei Fragen.\n\n"
            f"Herzliche Grüße\n"
            f"Ihr {laden_name}-Team"
        )

    # ── Compose push; dispatch happens only after the durable claim ──
    push_messages = {
        "confirmation": {
            "title": "Bestellung eingegangen",
            "body": f"Ihre Bestellung {bestellnummer} ist eingegangen. Die Annahme durch unser Team folgt separat.",
        },
        "accepted": {
            "title": "Bestellung angenommen",
            "body": f"Unser Team hat Ihre Bestellung {bestellnummer} angenommen und beginnt mit der Zusammenstellung.",
        },
        "ready": {
            "title": "Bestellung abholbereit",
            "body": f"Ihre Bestellung {bestellnummer} liegt für Sie bereit. Abholung: {abholdatum}, {slot_display}.",
        },
        "cancelled": {
            "title": "Bestellung storniert",
            "body": f"Ihre Bestellung {bestellnummer} wurde storniert. Grund: {storno_grund}",
        },
        "missing_items": {
            "title": "Bestellung angepasst",
            "body": f"Ihre Bestellung {bestellnummer} wurde angepasst. " + "; ".join(body.get("delivery_changes") or missing_items),
        },
    }
    push_msg = push_messages.get(notify_type)
    if push_msg and len(push_msg["body"]) > 420:
        push_msg["body"] = push_msg["body"][:380].rsplit(" ", 1)[0] + " … Details im Kundenkonto."

    # ── Build positions table HTML for confirmation and ready emails ──
    positions_html = ""
    if notify_type in ("confirmation", "ready", "missing_items") and positionen:
        def _fmt_price(v):
            try:
                return f"{float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") + " €"
            except (ValueError, TypeError):
                return ""
        rows = ""
        for p in positionen:
            bez = p.get("bezeichnung", "")
            menge = p.get("menge", "")
            einheit = p.get("einheit", "")
            ep = p.get("einzelpreis", "")
            pp = p.get("positionspreis", "")
            rows += (
                f'<tr>'
                f'<td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#1f2937;overflow-wrap:anywhere">{escape(str(bez))}</td>'
                f'<td style="padding:8px 6px;border-bottom:1px solid #f3f4f6;text-align:center;color:#6b7280">{escape(str(menge))} {escape(str(einheit))}</td>'
                f'<td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;text-align:right;color:#1f2937;white-space:nowrap">{_fmt_price(pp)}</td>'
                f'</tr>'
            )
        total_str = _fmt_price(gesamtsumme) if gesamtsumme not in ("", None) else ""
        positions_html = (
            f'<div style="margin-top:16px;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">'
            f'<div style="background:#f0fdf4;padding:10px 14px;font-size:12px;font-weight:700;color:#166534;border-bottom:1px solid #e5e7eb">'
            f'{"Aktualisierte Bestellung" if notify_type == "missing_items" else "Ihre Bestellung im Überblick"}</div>'
            f'<table style="width:100%;border-collapse:collapse;font-size:13px">'
            f'<thead><tr style="background:#f9fafb">'
            f'<th style="padding:8px 10px;text-align:left;font-size:11px;font-weight:600;color:#6b7280">Artikel</th>'
            f'<th style="padding:8px 6px;text-align:center;font-size:11px;font-weight:600;color:#6b7280">Menge</th>'
            f'<th style="padding:8px 10px;text-align:right;font-size:11px;font-weight:600;color:#6b7280">Preis</th>'
            f'</tr></thead>'
            f'<tbody>{rows}</tbody>'
            f'<tfoot><tr style="background:#f0fdf4">'
            f'<td colspan="2" style="padding:10px;font-weight:700;color:#166534;font-size:14px">{"Aktualisierte Summe" if notify_type == "missing_items" else "Gesamt (ca.)"}</td>'
            f'<td style="padding:10px;text-align:right;font-weight:700;color:#166534;font-size:14px">{total_str}</td>'
            f'</tr></tfoot>'
            f'</table></div>'
        )

    return {
        "subject": email_subject, "body": email_body,
        "positions_html": positions_html, "push": push_msg,
        "bestellnummer": bestellnummer,
        "heading": {
            "confirmation": "Ihre Bestellung ist eingegangen",
            "accepted": "Ihre Bestellung wurde angenommen",
            "missing_items": "Ihre Bestellung wurde angepasst",
            "ready": "Ihre Bestellung ist abholbereit",
            "cancelled": "Ihre Bestellung wurde storniert",
        }.get(notify_type, "Neuigkeiten zu Ihrer Bestellung"),
    }


def _response(data, status=200):
    return func.HttpResponse(
        json.dumps(data, ensure_ascii=False), status_code=status, headers=get_cors_headers()
    )


def _load_saved_order(bestellnummer, base_url, headers):
    from shared.shop_outbox import OutboxError
    if not isinstance(bestellnummer, str) or not bestellnummer.strip() or len(bestellnummer) > 200:
        raise OutboxError("Bestellnummer erforderlich.", 400, "invalid_order")
    response = requests.get(
        base_url.rstrip("/") + "/api/data/v9.2/dl_shopbestellungs",
        headers=headers, timeout=30,
        params={
            "$filter": "dl_bestellnummer eq '" + bestellnummer.replace("'", "''") + "'",
            "$select": "dl_shopbestellungid,dl_bestellnummer,dl_kunde_email,dl_kunde_name,"
                       "dl_abholdatum,dl_abhol_zeitslot,dl_status,dl_gesamtsumme,"
                       "dl_positionen_json,dl_pack_json,dl_storno_grund,dl_anmerkungen",
            "$top": 2,
        },
    )
    if response.status_code != 200:
        raise OutboxError("Gespeicherte Bestellung konnte nicht geprüft werden; kein Versand.")
    rows = response.json().get("value")
    if not isinstance(rows, list) or len(rows) != 1:
        raise OutboxError("Gespeicherte Bestellung fehlt oder ist nicht eindeutig.", 409, "order_not_saved")
    return rows[0]


def _saved_snapshot(order, notify_type, previous_positions=None):
    from shared.shop_outbox import OutboxError
    if notify_type not in ("confirmation", "accepted", "ready", "cancelled", "missing_items"):
        raise OutboxError("Ungültiger Benachrichtigungstyp.", 400, "invalid_type")
    try:
        positions = json.loads(order["dl_positionen_json"])
        pack = json.loads(order.get("dl_pack_json") or "{}")
        slot = json.loads(order.get("dl_abhol_zeitslot") or "{}")
        total = order["dl_gesamtsumme"]
        if (
            not isinstance(positions, list)
            or any(not isinstance(position, dict) for position in positions)
            or not isinstance(pack, dict)
            or not isinstance(pack.get("items", []), list)
            or any(not isinstance(item, dict) for item in pack.get("items", []))
            or not isinstance(slot, dict)
        ):
            raise ValueError()
        from decimal import Decimal
        amount = Decimal(str(total))
        if not amount.is_finite() or amount < 0:
            raise ValueError()
    except (ValueError, KeyError, TypeError, ArithmeticError) as exc:
        raise OutboxError("Gespeicherte Bestelldaten sind ungültig; kein Versand.", 409, "invalid_snapshot") from exc
    status = order.get("dl_status")
    if notify_type == "accepted" and status != 1:
        raise OutboxError("Bestellung ist nicht gespeichert angenommen.", 409, "order_not_saved")
    if notify_type == "ready" and status != 2:
        raise OutboxError("Bestellung ist nicht gespeichert abholbereit.", 409, "order_not_saved")
    if notify_type == "cancelled" and status != 4:
        raise OutboxError("Stornierung ist nicht gespeichert.", 409, "order_not_saved")
    missing = []
    delivery_changes = []
    if notify_type == "missing_items":
        if not pack.get("finalisiert") or status not in (1, 2, 5, 6):
            raise OutboxError("Fehlmengenänderung ist nicht final gespeichert.", 409, "order_not_saved")
        for item in pack.get("items", []):
            partial = item.get("teilmenge") is True
            ordered_quantity = item.get("bestellt_menge", item.get("menge"))
            packed_quantity = item.get("gepackt_menge")
            if ordered_quantity is not None and packed_quantity is not None:
                try:
                    ordered = Decimal(str(ordered_quantity))
                    actual = Decimal(str(packed_quantity))
                    if not ordered.is_finite() or not actual.is_finite() or ordered <= 0 or actual < 0:
                        raise ValueError()
                    if str(item.get("gepackt_menge_einheit") or "").lower() == "g":
                        actual /= 1000
                    partial = actual < ordered
                    if actual > ordered:
                        missing.append(str(item.get("bezeichnung") or item.get("artikelnummer") or "Artikel") + " (Mehrgewicht)")
                except (ValueError, ArithmeticError) as exc:
                    raise OutboxError(
                        "Gespeicherte Packmengen sind ungültig.", 409, "invalid_snapshot"
                    ) from exc
            if item.get("nicht_lieferbar") or partial:
                name = str(item.get("bezeichnung") or item.get("artikelnummer") or "Artikel")
                missing.append(name + (" (Teilmenge)" if partial and not item.get("nicht_lieferbar") else ""))
        if previous_positions is not None:
            from shared.shop_outbox import reduced_position_names, changed_position_details
            missing = reduced_position_names(previous_positions, positions)
            delivery_changes = changed_position_details(previous_positions, positions, pack.get("items", []))
        else:
            from shared.shop_outbox import saved_delivery_changes
            delivery_changes = saved_delivery_changes(pack, positions)
        if not missing and not delivery_changes:
            raise OutboxError("Keine gespeicherten Fehlmengen.", 409, "order_not_saved")
    email = order.get("dl_kunde_email")
    if not email:
        raise OutboxError("Gespeicherte Kunden-E-Mail fehlt.", 409, "invalid_snapshot")
    snapshot = {
        "type": notify_type, "bestellnummer": order["dl_bestellnummer"],
        "kunde_email": email, "kunde_name": order.get("dl_kunde_name") or "",
        "abholdatum": order.get("dl_abholdatum") or "", "abhol_zeitslot": slot,
        "positionen": positions, "gesamtsumme": float(amount), "missing_items": missing,
        **({"delivery_changes": delivery_changes} if delivery_changes else {}),
        "storno_grund": order.get("dl_storno_grund") or "",
        "anmerkungen": order.get("dl_anmerkungen") or "",
    }
    if notify_type == "confirmation":
        snapshot["zahlungsart"] = "Lastschrift"
    return snapshot


def _email_provider(snapshot):
    message = _render_notification(snapshot)
    sent, error = send_email(
        snapshot["kunde_email"], snapshot["kunde_name"],
        message["subject"], message["body"], message["positions_html"],
        html_override=build_shop_email_html(message),
    )
    if sent:
        return {"status": "accepted", "error": ""}
    # Graph 4xx rejects the request. Server errors and transport exceptions may
    # occur after acceptance, so they must not be labelled safely retryable.
    rejected = str(error).startswith("No Graph token") or bool(re.search(r"Graph API error 4\d\d", str(error)))
    return {
        "status": "failed" if rejected else "unknown",
        "error": "E-Mail-Anfrage abgelehnt." if rejected else "E-Mail-Provider-Ausgang unbekannt.",
    }


def _push_provider(snapshot, origin):
    from shared.push import send_push_notification
    message = _render_notification(snapshot)["push"]
    result = send_push_notification(
        title=message["title"], message=message["body"], url="/mein-konto.html#bestellungen",
        origin=origin, target_email=snapshot["kunde_email"],
        tag="order-" + snapshot["bestellnummer"],
    )
    counts = {key: result.get(key, 0) for key in ("sent", "failed", "removed", "total")}
    if result.get("error") or counts["failed"]:
        # The existing push adapter aggregates recipients. Partial delivery or
        # opaque failures cannot safely be replayed as if nothing was accepted.
        return {"status": "unknown", "error": "Push-Ausgang ganz oder teilweise unbekannt.", "counts": counts}
    if result.get("success") is not True:
        return {"status": "unknown", "error": "Push-Ergebnis unvollständig.", "counts": counts}
    return {"status": "accepted" if counts["sent"] else "skipped", "error": "", "counts": counts}


def _delivery_result(outbox, record):
    public = outbox.public(record)
    channels = public["channels"]
    statuses = [channel["status"] for channel in channels.values()]
    if "unknown" in statuses:
        status = "unknown"
    elif "failed" in statuses:
        status = "partial_failure" if "accepted" in statuses else "failed"
    elif any(value in ("pending", "sending") for value in statuses):
        status = "pending"
    else:
        status = "accepted" if "accepted" in statuses else "skipped"
    email = channels["email"]
    return {
        "success": True, "outbox": public,
        "notification": {
            "status": status, "persisted": True, "outbox_id": public["id"],
            "error": " ".join(dict.fromkeys(channel["error"] for channel in channels.values() if channel["error"])),
            "channels": {name: channel["status"] for name, channel in channels.items()},
        },
        "email_sent": email["status"] == "accepted", "email_error": email["error"],
        "notifications": [f"{name}:{channel['status']}" for name, channel in channels.items()],
        "message": "Versandstatus gespeichert; Provider-Annahme ist kein Zustellnachweis.",
    }


def dispatch_saved_order(base_url, headers, bestellnummer, notify_type, origin="", previous_positions=None):
    """Trusted internal service; caller must have confirmed the order save.

    Reloads the saved order and uses the same durable, idempotent dispatch as
    the staff endpoint. Raises on unavailable/unconfirmed storage; never
    authenticates by constructing a staff request or by calling a public URL.
    previous_positions is trusted pre-commit server context for reductions;
    it is never accepted from the public notification request body.
    """
    from shared.shop_outbox import DataverseOutbox, load_notification_preferences
    order = _load_saved_order(bestellnummer, base_url, headers)
    outbox = DataverseOutbox(base_url, headers)
    existing = outbox.list_for_order(order["dl_shopbestellungid"])
    snapshot = None
    if notify_type in ("accepted", "confirmation"):
        record = next((item for item in existing if item["type"] == notify_type), None)
    else:
        snapshot = _saved_snapshot(order, notify_type, previous_positions=previous_positions)
        record_id, _ = outbox.prepare(order["dl_shopbestellungid"], notify_type, snapshot)
        record = next((item for item in existing if item["id"] == record_id), None)
    if record is None:
        if snapshot is None:
            snapshot = _saved_snapshot(order, notify_type, previous_positions=previous_positions)
        snapshot["notification_preferences"] = load_notification_preferences(
            base_url, headers, snapshot["kunde_email"],
        )
        record = outbox.ensure(order["dl_shopbestellungid"], notify_type, snapshot)
    record = outbox.dispatch(record, {
        "email": _email_provider, "push": lambda saved: _push_provider(saved, origin),
    })
    return _delivery_result(outbox, record)


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())
    from shared.auth import admin_auth_required
    from shared.shop_outbox import DataverseOutbox, OutboxError
    auth = admin_auth_required(req)
    if auth is not None:
        return auth
    if req.method not in ("GET", "POST"):
        return _response({"success": False, "error": "Method not allowed"}, 405)
    if req.method == "GET":
        body = {"action": "status", "bestellnummer": req.params.get("bestellnummer")}
    else:
        try:
            body = req.get_json()
            if not isinstance(body, dict):
                return _response({"success": False, "error": "Invalid JSON"}, 400)
        except ValueError:
            return _response({"success": False, "error": "Invalid JSON"}, 400)
    try:
        action = body.get("action", "send")
        if action not in ("send", "status", "retry"):
            raise OutboxError("Ungültige Outbox-Aktion.", 400, "invalid_action")
        token = get_token()
        if not token:
            raise OutboxError("Dataverse-Anmeldung nicht verfügbar.")
        base_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
        headers = {"Authorization": f"Bearer {token}", "Accept": "application/json",
                   "Content-Type": "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0"}
        from shared.urls import get_public_origin
        origin = get_public_origin(req)
        if action == "send":
            return _response(dispatch_saved_order(
                base_url, headers, body.get("bestellnummer"), body.get("type", "ready"), origin=origin,
            ))
        outbox = DataverseOutbox(base_url, headers)
        if action == "retry":
            record = outbox.get(body.get("outbox_id") or body.get("id"))
        else:
            order = _load_saved_order(body.get("bestellnummer"), base_url, headers)
            if action == "status":
                return _response({"success": True, "outbox": [
                    outbox.public(record) for record in outbox.list_for_order(order["dl_shopbestellungid"])
                ]})
        record = outbox.dispatch(
            record, {"email": _email_provider, "push": lambda snapshot: _push_provider(snapshot, origin)},
            retry=action == "retry", version=body.get("version"),
            confirm_unknown=body.get("confirm_unknown", False),
        )
        return _response(_delivery_result(outbox, record))
    except OutboxError as exc:
        return _response({"success": False, "error": str(exc), "code": exc.code}, exc.status)
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return _response({
            "success": False, "error": "Benachrichtigungsstatus nicht bestätigt. Bitte neu laden.",
            "code": "notification_unavailable",
        }, 503)
