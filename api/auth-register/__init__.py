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


DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"
ENTITY_SET = "dl_shopkundes"

# SEPA-Gläubigerdaten
GLAEUBIGER_ID = "DE98ZZZ09999999999"  # Gläubiger-Identifikationsnummer (bei Bundesbank beantragt)
GLAEUBIGER_NAME = "Dorfladen Oberornau UG (haftungsbeschränkt)"
GLAEUBIGER_ADRESSE = "Dorfstraße 1, 84166 Adlkofen"
MANDAT_VERFALL_MONATE = 36  # SEPA-Mandat verfällt nach 36 Monaten Inaktivität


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
    """Basic IBAN validation (format + check digits)."""
    iban = iban.replace(" ", "").upper()
    if len(iban) < 15 or len(iban) > 34:
        return False
    if not re.match(r'^[A-Z]{2}\d{2}[A-Z0-9]+$', iban):
        return False
    # Move first 4 chars to end, convert letters to numbers
    rearranged = iban[4:] + iban[:4]
    numeric = ""
    for ch in rearranged:
        if ch.isdigit():
            numeric += ch
        else:
            numeric += str(ord(ch) - 55)
    return int(numeric) % 97 == 1


def _validate_email(email):
    return bool(re.match(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$', email))


def _generate_mandatsreferenz():
    """Generate unique SEPA mandate reference: DL-YYYY-XXXXX"""
    now = jetzt_lokal()
    return f"DL-{now.year}-{uuid.uuid4().hex[:5].upper()}"


def _get_iban_cipher():
    """Return a Fernet cipher built from the IBAN_ENCRYPTION_KEY app setting.
    Returns None if the key is missing or invalid."""
    key = os.environ.get("IBAN_ENCRYPTION_KEY", "").strip()
    if not key:
        return None
    try:
        from cryptography.fernet import Fernet
        return Fernet(key.encode())
    except Exception as e:
        logging.warning(f"[iban] Cipher init failed: {e}")
        return None


def _encrypt_iban(iban):
    """Encrypt IBAN for storage using Fernet (AES-128-CBC + HMAC-SHA256).
    Key comes from the IBAN_ENCRYPTION_KEY app setting (no paid service needed).
    Fernet values are prefixed 'ENC2:'. If no key is configured, falls back to
    legacy base64 obfuscation ('ENC:') and logs a warning.

    Ohne IBAN bleibt das Feld LEER. Sonst entstuende fuer ein Konto ohne
    Bankverbindung ein Kryptogramm des leeren Textes - ein Wert, der
    "da ist" und beim Entschluesseln nichts ergibt. Jede spaetere Pruefung
    "hat der Kunde eine IBAN?" muesste dann entschluesseln, statt hinsehen
    zu koennen. (Spec konto-ohne-bankdaten)
    """
    import base64
    clean = iban.replace(" ", "").upper()
    if not clean:
        return ""
    cipher = _get_iban_cipher()
    if cipher:
        token = cipher.encrypt(clean.encode()).decode()
        return f"ENC2:{token}"
    logging.warning("[iban] IBAN_ENCRYPTION_KEY not set – storing base64-obfuscated IBAN")
    encoded = base64.b64encode(clean.encode()).decode()
    return f"ENC:{encoded}"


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
        if check_r.status_code == 200:
            existing = check_r.json().get("value", [])
            if existing:
                return func.HttpResponse(
                    json.dumps({"success": False, "errors": ["Diese E-Mail-Adresse ist bereits registriert. Bitte melden Sie sich an."]}, ensure_ascii=False),
                    status_code=409, headers=get_cors_headers()
                )
    except:
        pass

    # Hash password
    pw_hash = bcrypt.hashpw(passwort.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

    # Generate verification token
    verify_token = uuid.uuid4().hex

    # Generate SEPA mandate reference
    mandatsreferenz = _generate_mandatsreferenz()

    # Encrypt IBAN
    iban_encrypted = _encrypt_iban(iban)

    # Create customer record
    now = jetzt_lokal()
    mandatsdatum = now.strftime("%Y-%m-%d")
    mandatsdatum_display = now.strftime("%d.%m.%Y")

    # Collect signing metadata for legal compliance
    client_ip = req.headers.get("X-Forwarded-For", req.headers.get("X-Real-IP", "unknown"))
    user_agent = req.headers.get("User-Agent", "unknown")

    # SEPA-Mandat NUR bei vorhandener Bankverbindung. Ein Mandat ohne
    # IBAN waere ein Papier ueber nichts: Es truege eine Mandatsreferenz,
    # den Status "aktiv" und die Angabe, es sei digital unterschrieben
    # worden - und wuerde damit eine Einzugsermaechtigung behaupten, die
    # niemand erteilt hat. Der maskierte IBAN-Eintrag saehe obendrein
    # kurios aus ("****").
    hat_bank = bool(iban)
    sepa_mandat_json = ""
    if hat_bank:
        sepa_mandat_json = json.dumps({
            "glaeubiger_id": GLAEUBIGER_ID,
            "glaeubiger_name": GLAEUBIGER_NAME,
            "glaeubiger_adresse": GLAEUBIGER_ADRESSE,
            "mandatsreferenz": mandatsreferenz,
            "mandatsdatum": mandatsdatum,
            "mandatstyp": "RCUR",  # Wiederkehrende Lastschrift
            "mandatsstatus": "aktiv",
            "kontoinhaber": kontoinhaber,
            "iban_masked": iban.replace(' ', '').upper()[:4] + '****' + iban.replace(' ', '').upper()[-4:],
            "unterschrift_digital": True,
            "unterschrift_ip": client_ip,
            "unterschrift_useragent": user_agent,
            "unterschrift_zeitpunkt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "vorabankuendigung_tage": 5,
            "letzte_lastschrift": None,
            "verfall_monate": MANDAT_VERFALL_MONATE,
        }, ensure_ascii=False)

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
        # Ohne Bankverbindung bleiben die Mandatsfelder leer. Der Shop
        # liest die IBAN ohnehin und schreibt dann "Bar bei Abholung"
        # statt "Lastschrift" - ein solches Konto kann also einkaufen,
        # nur eben nicht per Einzug.
        "dl_mandatsreferenz": mandatsreferenz if hat_bank else "",
        "dl_mandatsdatum": mandatsdatum if hat_bank else None,
        "dl_mandatstyp": "RCUR" if hat_bank else "",
        "dl_mandatsstatus": "aktiv" if hat_bank else "",
        "dl_sepa_mandat_json": sepa_mandat_json,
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
                verify_url = f"{protocol}://{swa_host}/api/auth-verify?token={verify_token}&email={email}"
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
                logging.info(f"[auth-register] Verification email sent to {email}")
            except Exception as ve:
                logging.warning(f"[auth-register] Verification email failed (non-blocking): {ve}")

            return func.HttpResponse(
                json.dumps({
                    "success": True,
                    "message": "Registrierung erfolgreich! Bitte bestätigen Sie Ihre E-Mail-Adresse über den Link in der E-Mail.",
                    "id": record_id,
                    "mandatsreferenz": mandatsreferenz,
                    "mandatsdatum": mandatsdatum_display,
                    "glaeubiger_id": GLAEUBIGER_ID,
                    "glaeubiger_name": GLAEUBIGER_NAME,
                }, ensure_ascii=False),
                status_code=201, headers=get_cors_headers()
            )
        elif r.status_code == 204:
            return func.HttpResponse(
                json.dumps({"success": True, "message": "Registrierung erfolgreich!", "mandatsreferenz": mandatsreferenz}, ensure_ascii=False),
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
