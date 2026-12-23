from shared.zeit import jetzt_lokal  # noqa: E402
"""
Auth Register API – Customer registration with SEPA mandate.
POST: {email, passwort, vorname, nachname, telefon, strasse, plz, ort, iban, kontoinhaber, sepa_zustimmung, dsgvo_zustimmung, agb_zustimmung}
"""
import azure.functions as func
import json
import logging
import os
import re
import uuid
import msal
import requests
import bcrypt
from datetime import datetime

from shared.shop_konto import (
    ConfigurationError,
    customer_token_secret_configured,
    encrypt_iban,
    validate_iban,
)

DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"
ENTITY_SET = "dl_shopkundes"


def get_token():
    from shared.dataverse import get_tenant_id, get_client_id
    client_secret = os.environ.get("DV_CLIENT_SECRET", "")
    target_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
    if not client_secret:
        return None
    try:
        tenant_id = get_tenant_id()
        client_id = get_client_id()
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
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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


def _validate_iban(iban):
    return validate_iban(iban)


def _validate_email(email):
    return bool(re.match(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$', email))


def _generate_mandatsreferenz():
    """Generate unique SEPA mandate reference: DL-YYYY-XXXXX"""
    now = jetzt_lokal()
    return f"DL-{now.year}-{uuid.uuid4().hex[:5].upper()}"


def _encrypt_iban(iban):
    """Encrypt an IBAN; missing encryption configuration is an error."""
    return encrypt_iban(iban)


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())

    try:
        body = req.get_json()
    except:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Ungültiger JSON-Body"}),
            status_code=400, headers=get_cors_headers()
        )

    # Extract and validate fields
    email = (body.get("email") or "").strip().lower()
    passwort = (body.get("passwort") or "").strip()
    vorname = (body.get("vorname") or "").strip()
    nachname = (body.get("nachname") or "").strip()
    telefon = (body.get("telefon") or "").strip()
    strasse = (body.get("strasse") or "").strip()
    plz = (body.get("plz") or "").strip()
    ort = (body.get("ort") or "").strip()
    iban = (body.get("iban") or "").strip()
    kontoinhaber = (body.get("kontoinhaber") or "").strip()
    sepa_text_version = (body.get("sepa_text_version") or "").strip()
    sepa_zustimmung = body.get("sepa_zustimmung", False)
    dsgvo_zustimmung = body.get("dsgvo_zustimmung", False)
    agb_zustimmung = body.get("agb_zustimmung", False)

    # Konto OHNE Bankverbindung: fuer alle, die nur ihre eigenen
    # Bestellungen sehen wollen - etwa den Mittagstisch auf einem zweiten
    # Geraet. Aus dem Laden: "Es sollte die Moeglichkeit geben, ohne den
    # Bestellshop das Konto anzulegen, aber IBAN ist dann kein
    # Pflichtfeld."
    #
    # Warum ein ausdruecklicher Schalter und nicht einfach "IBAN leer =
    # egal": So kann eine vergessene oder unterwegs verlorene IBAN im
    # Shop-Formular nicht stillschweigend zu einem Konto ohne
    # Lastschriftmandat werden. Die Absicht muss aus der Anfrage
    # hervorgehen.
    ohne_bank = bool(body.get("ohne_bankdaten", False))
    if ohne_bank:
        iban = ""
        kontoinhaber = ""
        sepa_zustimmung = False

    # Woher kam die Registrierung? Nur bekannte Schluessel; alles andere
    # faellt still weg (dann gilt auf der Bestaetigungsseite der alte
    # Standard "Shop"). (Spec registrierung-herkunft)
    herkunft = (body.get("herkunft") or "").strip().lower()
    if herkunft not in ("start", "shop", "mittag"):
        herkunft = ""

    errors = []
    if not _validate_email(email):
        errors.append("Bitte geben Sie eine gültige E-Mail-Adresse ein.")
    if len(passwort) < 8:
        errors.append("Das Passwort muss mindestens 8 Zeichen lang sein.")
    if not vorname:
        errors.append("Vorname ist erforderlich.")
    if not nachname:
        errors.append("Nachname ist erforderlich.")
    if not ohne_bank:
        # Der volle Satz - nur fuer das Konto MIT Lastschrift.
        if not telefon:
            errors.append("Telefonnummer ist erforderlich.")
        if not strasse or not plz or not ort:
            errors.append("Vollständige Adresse ist erforderlich.")
        if not _validate_iban(iban):
            errors.append("Bitte geben Sie eine gültige IBAN ein.")
        if not kontoinhaber:
            errors.append("Kontoinhaber ist erforderlich.")
        if not sepa_zustimmung:
            errors.append("Bitte stimmen Sie dem SEPA-Lastschriftmandat zu.")
    elif iban and not _validate_iban(iban):
        # Freiwillig angegeben, aber unbrauchbar: Das ist ein Tippfehler
        # und keine Entscheidung gegen die Lastschrift. Stillschweigend
        # verwerfen waere die schlechtere Antwort.
        errors.append("Bitte geben Sie eine gültige IBAN ein.")
    if not dsgvo_zustimmung:
        errors.append("Bitte stimmen Sie der Datenschutzerklärung zu.")
    if not agb_zustimmung:
        errors.append("Bitte akzeptieren Sie die AGB.")

    if errors:
        return func.HttpResponse(
            json.dumps({"success": False, "errors": errors}, ensure_ascii=False),
            status_code=400, headers=get_cors_headers()
        )

    if not customer_token_secret_configured():
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Kontodienst derzeit nicht verfügbar."}, ensure_ascii=False),
            status_code=503, headers=get_cors_headers()
        )

    mandate_config = {
        "version": os.environ.get("SHOP_SEPA_MANDATE_VERSION", "").strip(),
        "creditor_id": os.environ.get("SHOP_SEPA_CREDITOR_ID", "").strip(),
        "creditor_name": os.environ.get("SHOP_SEPA_CREDITOR_NAME", "").strip(),
        "creditor_address": os.environ.get("SHOP_SEPA_CREDITOR_ADDRESS", "").strip(),
        "text": os.environ.get("SHOP_SEPA_MANDATE_TEXT", "").strip(),
    }
    if not ohne_bank and (
        not all(mandate_config.values())
        or sepa_text_version != mandate_config["version"]
    ):
        return func.HttpResponse(
            json.dumps({
                "success": False,
                "error": "Lastschriftbeantragung ist derzeit nicht verfügbar. Bitte wählen Sie ein Basiskonto oder versuchen Sie es später erneut.",
            }, ensure_ascii=False),
            status_code=503, headers=get_cors_headers()
        )

    token = get_token()
    if not token:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Server-Authentifizierung fehlgeschlagen"}),
            status_code=500, headers=get_cors_headers()
        )

    base_url = _base_url()
    headers = _headers(token)

    # Check if email already registered
    check_url = f"{base_url}/api/data/v9.2/{ENTITY_SET}?$filter=dl_email eq '{email}'&$select=dl_shopkundeid,dl_email"
    try:
        check_r = requests.get(check_url, headers=headers, timeout=30)
        if check_r.status_code != 200:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Registrierung derzeit nicht verfügbar."}, ensure_ascii=False),
                status_code=503, headers=get_cors_headers()
            )
        existing = check_r.json().get("value", [])
        if existing:
            return func.HttpResponse(
                json.dumps({"success": False, "errors": ["Diese E-Mail-Adresse ist bereits registriert. Bitte melden Sie sich an."]}, ensure_ascii=False),
                status_code=409, headers=get_cors_headers()
            )
    except requests.RequestException:
        logging.exception("[auth-register] Customer duplicate check failed")
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Registrierung derzeit nicht verfügbar."}, ensure_ascii=False),
            status_code=503, headers=get_cors_headers()
        )

    # Hash password
    pw_hash = bcrypt.hashpw(passwort.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

    # Generate verification token
    verify_token = uuid.uuid4().hex

    # Generate SEPA mandate reference
    hat_bank = bool(iban)
    mandatsreferenz = _generate_mandatsreferenz() if hat_bank else ""

    # Encrypt IBAN
    try:
        iban_encrypted = _encrypt_iban(iban)
    except ConfigurationError:
        logging.exception("[auth-register] IBAN encryption is not configured")
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Lastschriftbeantragung ist derzeit nicht verfügbar."}, ensure_ascii=False),
            status_code=503, headers=get_cors_headers()
        )

    # Create customer record
    now = jetzt_lokal()
    mandatsdatum = now.strftime("%Y-%m-%d")
    sepa_mandat_json = ""
    if hat_bank:
        sepa_mandat_json = json.dumps({
            "glaeubiger_id": mandate_config["creditor_id"],
            "glaeubiger_name": mandate_config["creditor_name"],
            "glaeubiger_adresse": mandate_config["creditor_address"],
            "mandatsreferenz": mandatsreferenz,
            "mandatsdatum": mandatsdatum,
            "mandatstyp": "RCUR",  # Wiederkehrende Lastschrift
            "mandatsstatus": "beantragt",
            "text_version": mandate_config["version"],
            "mandatstext": mandate_config["text"],
            "kontoinhaber": kontoinhaber,
            "iban_masked": iban.replace(' ', '').upper()[:4] + '****' + iban.replace(' ', '').upper()[-4:],
            "zustimmung_erfasst": True,
        }, ensure_ascii=False)

    process_state = {
        "version": 1,
        "status": "beantragt" if hat_bank else "kein_mandat",
        "mail_status": "nicht_gesendet",
        "ereignisse": [{
            "typ": "registrierung_mit_lastschrift" if hat_bank else "basiskonto_angelegt",
            "zeitpunkt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }],
    }

    payload = {
        "dl_email": email,
        "dl_vorname": vorname,
        "dl_nachname": nachname,
        "dl_passwort_hash": pw_hash,
        "dl_telefon": telefon,
        "dl_strasse": strasse,
        "dl_plz": plz,
        "dl_ort": ort,
        "dl_iban_encrypted": iban_encrypted,
        "dl_kontoinhaber": kontoinhaber,
        "dl_mandatsreferenz": mandatsreferenz if hat_bank else "",
        "dl_mandatsdatum": mandatsdatum if hat_bank else None,
        "dl_mandatstyp": "RCUR" if hat_bank else "",
        "dl_mandatsstatus": "beantragt" if hat_bank else "kein_mandat",
        "dl_sepa_mandat_json": sepa_mandat_json,
        "dl_shopkonto_status": "beantragt" if hat_bank else "kein_mandat",
        "dl_konto_status": "aktiv",
        "dl_schapfl_kundennummer": "",
        "dl_shopkonto_prozess_json": json.dumps(process_state, ensure_ascii=False),
        "dl_sepa_textversion": mandate_config["version"] if hat_bank else "",
        "dl_email_verifiziert": False,
        "dl_aktiv": True,
        "dl_verify_token": verify_token,
    }

    try:
        post_headers = {**headers, "Prefer": "return=representation"}
        r = requests.post(f"{base_url}/api/data/v9.2/{ENTITY_SET}", headers=post_headers, json=payload, timeout=30)
        if r.status_code in (200, 201):
            record = r.json()
            record_id = record.get("dl_shopkundeid", "")

            # Send verification email
            try:
                import sys
                api_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
                if api_dir not in sys.path:
                    sys.path.insert(0, api_dir)
                from importlib import import_module
                notify_mod = import_module("shop-notify")

                # Use SWA_HOSTNAME (the public Static Web App URL), NOT WEBSITE_HOSTNAME
                # (which is the internal Functions host that doesn't support direct browser access)
                swa_host = os.environ.get("SWA_HOSTNAME", "")
                if not swa_host:
                    # Fallback: derive from WEBSITE_HOSTNAME or use known SWA URL
                    internal_host = os.environ.get("WEBSITE_HOSTNAME", "localhost:7071")
                    if "localhost" in internal_host:
                        swa_host = internal_host
                    else:
                        swa_host = os.environ.get("WEBSITE_HOSTNAME_STATIC", "witty-island-064f9d903.7.azurestaticapps.net")
                protocol = "https" if "azurestaticapps" in swa_host or "azure" in swa_host else "http"
                verify_url = f"{protocol}://{swa_host}/api/auth-verify?token={verify_token}"
                # Herkunft mitgeben, damit die Bestaetigungsseite dorthin
                # zurueckfuehrt, wo die Registrierung begann. Nur ein
                # Schluessel aus der festen Liste - nie eine Adresse, sonst
                # waere der Link eine offene Weiterleitung.
                # (Spec registrierung-herkunft)
                if herkunft:
                    verify_url += f"&ziel={herkunft}"

                email_body = (
                    f"Hallo {vorname},\n\n"
                    f"vielen Dank für Ihre Registrierung im Dorfladen-Bestellsystem!\n\n"
                    f"Bitte bestätigen Sie Ihre E-Mail-Adresse, indem Sie auf den folgenden Link klicken:\n\n"
                    f"{verify_url}\n\n"
                    f"Erst nach der Bestätigung können Sie Bestellungen aufgeben.\n\n"
                    f"Herzliche Grüße\n"
                    f"Ihr Dorfladen-Team"
                )
                verify_btn_html = (
                    f'<div style="text-align:center;margin:24px 0">'
                    f'<a href="{verify_url}" style="display:inline-block;padding:14px 36px;'
                    f'background:#2e7d4f;color:#fff;text-decoration:none;border-radius:10px;'
                    f'font-weight:700;font-size:15px">E-Mail bestätigen ✓</a></div>'
                    f'<p style="font-size:12px;color:#9ca3af;text-align:center;margin-top:8px">'
                    f'Falls der Button nicht funktioniert, kopieren Sie diesen Link in Ihren Browser:<br>'
                    f'<a href="{verify_url}" style="color:#2e7d4f;word-break:break-all">{verify_url}</a></p>'
                )
                notify_mod.send_email(
                    email, vorname,
                    "Bitte bestätigen Sie Ihre E-Mail-Adresse – Dorfladen Oberornau",
                    email_body, verify_btn_html
                )
                logging.info("[auth-register] Verification email requested")
            except Exception as ve:
                logging.warning(f"[auth-register] Verification email failed (non-blocking): {ve}")

            return func.HttpResponse(
                json.dumps({
                    "success": True,
                    "message": (
                        "Registrierung erfolgreich. Bitte bestätigen Sie Ihre E-Mail-Adresse."
                        + (" Ihr Lastschriftantrag wartet anschließend auf die Prüfung durch das Personal." if hat_bank else "")
                    ),
                    "id": record_id,
                    "shopkonto_status": "beantragt" if hat_bank else "kein_mandat",
                }, ensure_ascii=False),
                status_code=201, headers=get_cors_headers()
            )
        elif r.status_code == 204:
            return func.HttpResponse(
                json.dumps({
                    "success": True,
                    "message": "Registrierung erfolgreich. Bitte bestätigen Sie Ihre E-Mail-Adresse.",
                    "shopkonto_status": "beantragt" if hat_bank else "kein_mandat",
                }, ensure_ascii=False),
                status_code=201, headers=get_cors_headers()
            )
        else:
            logging.error(f"Dataverse final error {r.status_code}: {r.text[:500]}")
            return func.HttpResponse(
                json.dumps({"success": False, "error": f"Dataverse-Fehler: {r.status_code}", "detail": r.text[:500]}, ensure_ascii=False),
                status_code=500, headers=get_cors_headers()
            )
    except Exception as e:
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(e)}),
            status_code=500, headers=get_cors_headers()
        )
