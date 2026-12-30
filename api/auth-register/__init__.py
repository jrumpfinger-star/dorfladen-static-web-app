from shared.zeit import jetzt_lokal  # noqa: E402
"""
Auth Register API – Customer registration with SEPA mandate.
POST: {email, passwort, vorname, nachname, telefon, strasse, plz, ort, iban, kontoinhaber, sepa_zustimmung, dsgvo_zustimmung, agb_zustimmung}
"""
import azure.functions as func
import importlib
import json
import logging
import os
import re
import uuid
import msal
import requests
import bcrypt
from shared.shop_konto import (
    customer_token_secret_configured,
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
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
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


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())

    try:
        body = req.get_json()
    except ValueError:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Ungültiger JSON-Body"}),
            status_code=400, headers=get_cors_headers()
        )
    if not isinstance(body, dict):
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Bitte prüfen Sie die Registrierungsdaten."}),
            status_code=400, headers=get_cors_headers(),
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

    token = get_token()
    if not token:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Server-Authentifizierung fehlgeschlagen"}),
            status_code=500, headers=get_cors_headers()
        )

    base_url = _base_url()
    headers = _headers(token)
    mandate_body = {
        "iban": iban, "kontoinhaber": kontoinhaber,
        "sepa_zustimmung": sepa_zustimmung, "sepa_textversion": sepa_text_version,
    }
    if not ohne_bank:
        workflow = importlib.import_module("shop-account")
        error = workflow.prepare_registration_mandate(req, mandate_body, base_url, headers)
        if error:
            return error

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

    # Create customer record
    now = jetzt_lokal()
    process_state = {
        "version": 1,
        "status": "kein_mandat",
        "mail_status": "nicht_gesendet",
        "ereignisse": [{
            "typ": "basiskonto_angelegt",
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
        "dl_iban_encrypted": "",
        "dl_kontoinhaber": "",
        "dl_mandatsreferenz": "",
        "dl_mandatsdatum": None,
        "dl_mandatstyp": "",
        "dl_mandatsstatus": "kein_mandat",
        "dl_sepa_mandat_json": "",
        "dl_shopkonto_status": "kein_mandat",
        "dl_konto_status": "aktiv",
        "dl_schapfl_kundennummer": "",
        "dl_shopkonto_prozess_json": json.dumps(process_state, ensure_ascii=False),
        "dl_sepa_textversion": "",
        "dl_email_verifiziert": False,
        "dl_aktiv": True,
        "dl_verify_token": verify_token,
    }
    if not ohne_bank:
        # A known server ID also supports Dataverse's empty 204 response.
        payload["dl_shopkundeid"] = str(uuid.uuid4())

    try:
        post_headers = {**headers, "Prefer": "return=representation"}
        r = requests.post(f"{base_url}/api/data/v9.2/{ENTITY_SET}", headers=post_headers, json=payload, timeout=30)
        if r.status_code in (200, 201, 204):
            record_id = payload.get("dl_shopkundeid", "")
            if not record_id and r.status_code != 204:
                record_id = r.json().get("dl_shopkundeid", "")
            mandate_application = None
            if not ohne_bank:
                result = workflow.submit_registration_mandate(
                    req, mandate_body, record_id, base_url, headers,
                )
                outcome = json.loads(result.get_body())
                mandate_application = {
                    "success": result.status_code == 200 and outcome.get("success") is True,
                    "status": outcome.get("status", "nicht_bestaetigt"),
                    "warning": outcome.get("warning", "") if result.status_code == 200 else (
                        "Ihr Konto wurde angelegt, aber der Lastschriftantrag ist noch nicht bestätigt. "
                        "Bitte bestätigen Sie Ihre E-Mail-Adresse und öffnen Sie danach Ihr Konto. "
                        "Dort können Sie den Antrag prüfen und fortsetzen. Registrieren Sie sich nicht erneut."
                    ),
                }
                if not mandate_application["success"]:
                    logging.warning("[auth-register] Account created; mandate application not confirmed (%s)", result.status_code)

            verification_mail_sent = False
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
                    f"Nach der Bestätigung können Sie sich anmelden. Für den Online-Shop "
                    f"prüft der Dorfladen zusätzlich Ihren Lastschriftantrag und schaltet den Einkauf frei.\n\n"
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
                sent, _ = notify_mod.send_email(
                    email, vorname,
                    "Bitte bestätigen Sie Ihre E-Mail-Adresse – Dorfladen Oberornau",
                    email_body, verify_btn_html
                )
                verification_mail_sent = sent is True
                if verification_mail_sent:
                    logging.info("[auth-register] Verification email accepted")
                else:
                    logging.warning("[auth-register] Verification email acceptance not confirmed")
            except (ImportError, requests.RequestException, RuntimeError, ValueError, TypeError, AttributeError):
                logging.warning("[auth-register] Verification email failed (non-blocking)")

            return func.HttpResponse(
                json.dumps({
                    "success": True,
                    "message": (
                        "Registrierung erfolgreich. Bitte bestätigen Sie Ihre E-Mail-Adresse."
                        + (" Ihr Lastschriftantrag ist gespeichert und wartet auf die Bestätigung Ihrer E-Mail und die Prüfung durch das Personal."
                           if mandate_application and mandate_application["success"] else
                           " Ihr Lastschriftantrag ist noch nicht bestätigt. Öffnen Sie nach der E-Mail-Bestätigung Ihr Konto, um ihn fortzusetzen."
                           if mandate_application else "")
                    ),
                    "id": record_id,
                    "shopkonto_status": "beantragt" if mandate_application and mandate_application["success"] else "kein_mandat",
                    "mandate_application": mandate_application,
                    "verification_mail_sent": verification_mail_sent,
                }, ensure_ascii=False),
                status_code=201, headers=get_cors_headers()
            )
        else:
            logging.error("[auth-register] Customer creation returned %s", r.status_code)
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Das Konto konnte nicht sicher angelegt werden. Bitte versuchen Sie es später erneut."}, ensure_ascii=False),
                status_code=500, headers=get_cors_headers()
            )
    except requests.RequestException:
        logging.error("[auth-register] Customer creation could not be confirmed")
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Die Kontoanlage konnte nicht bestätigt werden. Bitte prüfen Sie Ihre E-Mails oder versuchen Sie später die Anmeldung."}),
            status_code=503, headers=get_cors_headers()
        )
