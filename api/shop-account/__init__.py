"""Self-service and staff workflow for online shop accounts."""

import importlib
import json
import logging
import os
import re
import sys
import uuid
from datetime import datetime

import azure.functions as func
import msal
import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from shared.shop_konto import (  # noqa: E402
    ConfigurationError,
    account_can_login,
    account_can_shop,
    decode_customer_token,
    encrypt_iban,
    get_customer_records,
    mask_iban,
)


DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"
CUSTOMER_ENTITY_SET = "dl_shopkundes"
NUMBER_ENTITY_SET = "dl_shopkundennummers"
CUSTOMER_FIELDS = (
    "dl_shopkundeid,dl_email,dl_vorname,dl_nachname,dl_telefon,dl_strasse,"
    "dl_plz,dl_ort,dl_aktiv,dl_email_verifiziert,dl_iban_encrypted,"
    "dl_kontoinhaber,dl_mandatsreferenz,dl_mandatsdatum,dl_mandatstyp,"
    "dl_mandatsstatus,dl_sepa_mandat_json,dl_shopkonto_status,dl_konto_status,"
    "dl_schapfl_kundennummer,dl_shopkonto_prozess_json,dl_sepa_textversion,"
    "dl_verify_token,dl_reset_token"
)


def get_token():
    from shared.dataverse import get_tenant_id, get_client_id

    tenant_id = get_tenant_id()
    client_id = get_client_id()
    client_secret = os.environ.get("DV_CLIENT_SECRET", "")
    target_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
    if not client_secret:
        return None
    try:
        application = msal.ConfidentialClientApplication(
            client_id,
            authority=f"https://login.microsoftonline.com/{tenant_id}",
            client_credential=client_secret,
        )
        result = application.acquire_token_for_client(scopes=[f"{target_url}/.default"])
        return result.get("access_token")
    except Exception:
        logging.exception("[shop-account] Dataverse token acquisition failed")
        return None


def get_cors_headers():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "*",
        "Content-Type": "application/json; charset=utf-8",
    }


def _base_url():
    return os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)


def _headers(token):
    return {
        "Authorization": f"Bearer {token}",
        "OData-MaxVersion": "4.0",
        "OData-Version": "4.0",
        "Accept": "application/json",
        "Content-Type": "application/json; charset=utf-8",
    }


def _response(payload, status_code=200):
    return func.HttpResponse(
        json.dumps(payload, ensure_ascii=False),
        status_code=status_code,
        headers=get_cors_headers(),
    )


def _error(message, status_code):
    return _response({"success": False, "error": message}, status_code)


def _customer_claims(req):
    token = req.headers.get("X-Shop-Token", "")
    if not token:
        authorization = req.headers.get("Authorization", "")
        if authorization.startswith("Bearer "):
            token = authorization[7:]
    claims = decode_customer_token(token) if token else None
    if not claims or not claims.get("sub") or not claims.get("email"):
        return None
    try:
        claims["sub"] = str(uuid.UUID(claims["sub"]))
    except (ValueError, TypeError, AttributeError):
        return None
    claims["email"] = str(claims["email"]).strip().lower()
    return claims


def _load_customer(customer_id, base_url, headers):
    try:
        customer_id = str(uuid.UUID(customer_id))
    except (ValueError, TypeError, AttributeError):
        return None, _error("Kundenkonto nicht gefunden.", 404)
    url = f"{base_url}/api/data/v9.2/{CUSTOMER_ENTITY_SET}({customer_id})"
    try:
        response = get_customer_records(requests, 
            url, headers,
            params={"$select": CUSTOMER_FIELDS},
        )
    except requests.RequestException:
        logging.exception("[shop-account] Customer lookup failed")
        return None, _error("Kontodaten können gerade nicht geladen werden.", 503)
    if response.status_code == 404:
        return None, _error("Kundenkonto nicht gefunden.", 404)
    if response.status_code != 200:
        logging.error("[shop-account] Customer lookup returned %s", response.status_code)
        return None, _error("Kontodaten können gerade nicht geladen werden.", 503)
    return response.json(), None


def _process_state(customer):
    raw = customer.get("dl_shopkonto_prozess_json") or ""
    if not raw:
        return {"version": 1, "ereignisse": []}
    try:
        value = json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError("Shopkonto-Prozessdaten sind ungültig.") from exc
    if not isinstance(value, dict) or not isinstance(value.get("ereignisse", []), list):
        raise ValueError("Shopkonto-Prozessdaten sind ungültig.")
    value.setdefault("version", 1)
    value.setdefault("ereignisse", [])
    return value


def _add_event(process, event_type, details=None):
    event = {
        "typ": event_type,
        "zeitpunkt": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    if details:
        event.update(details)
    process["ereignisse"].append(event)
    process["ereignisse"] = process["ereignisse"][-30:]
    process["version"] = int(process.get("version", 0)) + 1


def _save_customer(customer, payload, base_url, headers):
    etag = customer.get("@odata.etag")
    if not etag:
        return _error("Kontostatus ohne Versionskennung; Änderung wurde nicht gespeichert.", 503)
    customer_id = customer.get("dl_shopkundeid", "")
    patch_headers = {**headers, "If-Match": etag, "Prefer": "return=minimal"}
    try:
        response = requests.patch(
            f"{base_url}/api/data/v9.2/{CUSTOMER_ENTITY_SET}({customer_id})",
            headers=patch_headers,
            json=payload,
            timeout=30,
        )
    except requests.RequestException:
        logging.exception("[shop-account] Customer update failed")
        return _error("Änderung konnte nicht sicher gespeichert werden.", 503)
    if response.status_code == 412:
        return _error("Das Konto wurde parallel geändert. Bitte laden Sie den aktuellen Stand neu.", 409)
    if response.status_code not in (200, 204):
        logging.error("[shop-account] Customer update returned %s", response.status_code)
        return _error("Änderung konnte nicht sicher gespeichert werden.", 503)
    return None


def _customer_context(req, base_url, headers):
    claims = _customer_claims(req)
    if not claims:
        return None, None, _error("Bitte melden Sie sich erneut an.", 401)
    customer, error = _load_customer(claims["sub"], base_url, headers)
    if error:
        return None, None, error
    if (customer.get("dl_email") or "").strip().lower() != claims["email"]:
        return None, None, _error("Bitte melden Sie sich erneut an.", 401)
    if not account_can_login(customer):
        return None, None, _error("Dieses Konto ist gesperrt. Bitte kontaktieren Sie den Dorfladen.", 403)
    return claims, customer, None


SEPA_CONFIG_KEY = "shop_sepa_config"
SEPA_FIELDS = ("creditor_id", "creditor_name", "creditor_address", "text", "version")
SEPA_ENV = {
    "version": "SHOP_SEPA_MANDATE_VERSION", "creditor_id": "SHOP_SEPA_CREDITOR_ID",
    "creditor_name": "SHOP_SEPA_CREDITOR_NAME", "creditor_address": "SHOP_SEPA_CREDITOR_ADDRESS",
    "text": "SHOP_SEPA_MANDATE_TEXT",
}
_SEPA_STORED = {"loaded_at": 0.0, "values": {}}
_CONTENT_ENTITY = {"name": ""}


def _mandate_config():
    """Im Personalbereich gespeicherte Werte gelten vor den App-Einstellungen."""
    stored = _SEPA_STORED["values"]
    return {
        key: str(stored.get(key) or os.environ.get(SEPA_ENV[key], "")).strip()
        for key in SEPA_FIELDS
    }


def _content_entity_set(base_url, headers):
    if _CONTENT_ENTITY["name"]:
        return _CONTENT_ENTITY["name"]
    for name in ("dl_seiteninhalts", "dl_seiteninhalt"):
        response = requests.get(f"{base_url}/api/data/v9.2/{name}?$top=1", headers=headers, timeout=30)
        if response.status_code == 200:
            _CONTENT_ENTITY["name"] = name
            return name
    raise RuntimeError("Inhaltstabelle nicht erreichbar")


def _read_stored_sepa(base_url, headers):
    """Gibt (Werte, Datensatz-ID, Entitätsname) zurück; wirft bei Lesefehlern."""
    entity = _content_entity_set(base_url, headers)
    response = requests.get(
        f"{base_url}/api/data/v9.2/{entity}",
        params={"$filter": f"dl_schluessel eq '{SEPA_CONFIG_KEY}'", "$select": "dl_seiteninhaltid,dl_wert", "$top": "1"},
        headers=headers, timeout=30,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Einstellungen lesen: {response.status_code}")
    items = response.json().get("value", [])
    if not items:
        return {}, "", entity
    try:
        raw = json.loads(items[0].get("dl_wert") or "{}")
    except (TypeError, ValueError):
        raw = {}
    values = {key: str(raw.get(key) or "") for key in SEPA_FIELDS} if isinstance(raw, dict) else {}
    return values, items[0].get("dl_seiteninhaltid", ""), entity


def _refresh_stored_sepa(base_url, headers, force=False):
    """Best effort mit 60 s Zwischenspeicher; bei Fehlern bleibt der letzte Stand."""
    import time
    if not force and time.time() - _SEPA_STORED["loaded_at"] < 60:
        return
    try:
        values, _, _ = _read_stored_sepa(base_url, headers)
        _SEPA_STORED.update({"loaded_at": time.time(), "values": values})
    except (requests.RequestException, RuntimeError, ValueError):
        logging.exception("[shop-account] SEPA settings could not be loaded")


def _sepa_view():
    config = _mandate_config()
    return {"config": config, "verfuegbar": all(config.values()), "gespeichert": bool(_SEPA_STORED["values"])}


def _save_sepa_config(body, base_url, headers):
    import hashlib
    import re
    import time
    creditor_id = re.sub(r"\s+", "", str(body.get("creditor_id") or "")).upper()
    name = str(body.get("creditor_name") or "").strip()
    address = str(body.get("creditor_address") or "").strip()
    text = str(body.get("text") or "").strip()
    errors = []
    if not re.fullmatch(r"[A-Z]{2}[0-9]{2}[A-Z0-9]{3}[A-Z0-9]{1,28}", creditor_id):
        errors.append("Die Gläubiger-ID hat ein ungültiges Format (zum Beispiel DE98ZZZ09999999999).")
    if not 3 <= len(name) <= 70:
        errors.append("Der Name des Zahlungsempfängers braucht 3 bis 70 Zeichen.")
    if not 5 <= len(address) <= 200:
        errors.append("Bitte die vollständige Anschrift angeben.")
    if not 80 <= len(text) <= 4000:
        errors.append("Der Mandatstext braucht 80 bis 4000 Zeichen.")
    if errors:
        return _error(" ".join(errors), 400)
    version = "v" + time.strftime("%Y%m%d", time.gmtime()) + "-" + hashlib.sha256(
        "\n".join((creditor_id, name, address, text)).encode("utf-8")).hexdigest()[:8]
    values = {"creditor_id": creditor_id, "creditor_name": name, "creditor_address": address, "text": text, "version": version}
    try:
        _, record_id, entity = _read_stored_sepa(base_url, headers)
        payload = {"dl_schluessel": SEPA_CONFIG_KEY, "dl_wert": json.dumps(values, ensure_ascii=False)}
        if record_id:
            response = requests.patch(f"{base_url}/api/data/v9.2/{entity}({record_id})", headers={**headers, "If-Match": "*"}, json=payload, timeout=30)
        else:
            response = requests.post(f"{base_url}/api/data/v9.2/{entity}", headers=headers, json=payload, timeout=30)
    except (requests.RequestException, RuntimeError):
        logging.exception("[shop-account] SEPA settings save failed")
        return _error("Die Einstellungen konnten nicht gespeichert werden. Bitte erneut versuchen.", 503)
    if response.status_code not in (200, 201, 204):
        logging.error("[shop-account] SEPA settings save returned %s", response.status_code)
        return _error("Die Einstellungen konnten nicht gespeichert werden. Bitte erneut versuchen.", 503)
    _SEPA_STORED.update({"loaded_at": time.time(), "values": values})
    return _response({"success": True, **_sepa_view()})


def _masked_iban(customer):
    try:
        mandate = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
        return str(mandate.get("iban_masked") or "")
    except (TypeError, ValueError):
        return ""


def _public_account(customer):
    process = _process_state(customer)
    config = _mandate_config()
    return {
        "profil": {
            "vorname": customer.get("dl_vorname", ""),
            "nachname": customer.get("dl_nachname", ""),
            "email": customer.get("dl_email", ""),
            "telefon": customer.get("dl_telefon", ""),
            "strasse": customer.get("dl_strasse", ""),
            "plz": customer.get("dl_plz", ""),
            "ort": customer.get("dl_ort", ""),
        },
        "email_verifiziert": bool(customer.get("dl_email_verifiziert")),
        "einkaufsberechtigt": account_can_shop(customer),
        "konto_status": customer.get("dl_konto_status", "aktiv"),
        "shopkonto_status": customer.get("dl_shopkonto_status", ""),
        "mandatsstatus": customer.get("dl_mandatsstatus", ""),
        "iban_maskiert": _masked_iban(customer),
        "schapfl_kundennummer": (
            customer.get("dl_schapfl_kundennummer", "")
            if account_can_shop(customer) else ""
        ),
        "einkaufsberechtigt": account_can_shop(customer),
        "prozess": {
            "status": process.get("status", ""),
            "mail_status": process.get("mail_status", ""),
            "manual_task": process.get("manual_task", ""),
            "ereignisse": process.get("ereignisse", []),
        },
        "sepa_antrag_verfuegbar": all(config.values()),
        "sepa_textversion": config["version"],
        "sepa_mandatstext": config["text"] if all(config.values()) else "",
        "sepa_glaeubiger": {
            "name": config["creditor_name"], "adresse": config["creditor_address"], "id": config["creditor_id"],
        } if all(config.values()) else None,
    }


def _apply_mandate(req, body, customer, base_url, headers):
    config = _mandate_config()
    if not all(config.values()):
        return _error("Der Lastschriftantrag ist derzeit nicht verfügbar.", 503)
    if body.get("sepa_textversion") != config["version"] or body.get("sepa_zustimmung") is not True:
        return _error("Bitte bestätigen Sie den aktuellen Mandatstext.", 400)
    if not all((customer.get(field) or "").strip() for field in ("dl_telefon", "dl_strasse", "dl_plz", "dl_ort")):
        return _error("Bitte vervollständigen Sie zuerst Telefon und Adresse in Ihrem Profil.", 400)

    idempotency_key = (req.headers.get("Idempotency-Key") or "").strip()
    if not idempotency_key or len(idempotency_key) > 120 or not idempotency_key.isprintable():
        return _error("Für den Antrag fehlt ein gültiger Wiederholungsschlüssel.", 400)
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)

    current_status = (customer.get("dl_mandatsstatus") or "").strip().lower()
    if current_status == "beantragt":
        if process.get("idempotency_key") == idempotency_key:
            return _response({"success": True, "status": "beantragt", "idempotent": True})
        return _error("Für dieses Konto liegt bereits ein offener Lastschriftantrag vor.", 409)
    if current_status not in ("", "kein_mandat", "abgelehnt", "widerrufen"):
        return _error("Der aktuelle Mandatsstatus erlaubt keinen neuen Antrag.", 409)
    if process.get("manual_task"):
        return _error("Der Dorfladen muss zuerst den offenen Vorgang abschließen.", 409)

    iban = str(body.get("iban") or "").strip()
    kontoinhaber = str(body.get("kontoinhaber") or "").strip()
    from shared.shop_konto import validate_iban
    if not validate_iban(iban):
        return _error("Bitte geben Sie eine gültige IBAN ein.", 400)
    if not kontoinhaber:
        return _error("Bitte geben Sie den Kontoinhaber an.", 400)
    try:
        encrypted_iban = encrypt_iban(iban)
    except ConfigurationError:
        logging.exception("[shop-account] IBAN encryption is not configured")
        return _error(
            "Der Antrag konnte nicht übermittelt werden, weil die sichere Speicherung "
            "der Bankverbindung noch nicht eingerichtet ist. Bitte informieren Sie "
            "den Dorfladen. Ihre Eingaben bleiben erhalten.",
            503,
        )

    now = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    reference = f"DL-{datetime.utcnow().year}-{uuid.uuid4().hex.upper()}"
    mandate = {
        "glaeubiger_id": config["creditor_id"],
        "glaeubiger_name": config["creditor_name"],
        "glaeubiger_adresse": config["creditor_address"],
        "zahlungspflichtiger_name": " ".join(
            part for part in (
                str(customer.get("dl_vorname") or "").strip(),
                str(customer.get("dl_nachname") or "").strip(),
            ) if part
        ),
        "zahlungspflichtiger_strasse": str(customer.get("dl_strasse") or "").strip(),
        "zahlungspflichtiger_plz": str(customer.get("dl_plz") or "").strip(),
        "zahlungspflichtiger_ort": str(customer.get("dl_ort") or "").strip(),
        "zahlungspflichtiger_email": str(customer.get("dl_email") or "").strip(),
        "mandatsreferenz": reference,
        "mandatsdatum": now[:10],
        "mandatstyp": "RCUR",
        "mandatsstatus": "beantragt",
        "text_version": config["version"],
        "mandatstext": config["text"],
        "kontoinhaber": kontoinhaber,
        "iban_masked": mask_iban(iban),
        "zustimmung_erfasst": True,
        "zustimmungsart": "online",
        "zustimmung_zeitpunkt": now,
    }
    process.update({
        "status": "beantragt",
        "mail_status": "nicht_gesendet",
        "idempotency_key": idempotency_key,
        "manual_task": "",
    })
    _add_event(process, "lastschrift_beantragt")
    payload = {
        "dl_iban_encrypted": encrypted_iban,
        "dl_kontoinhaber": kontoinhaber,
        "dl_mandatsreferenz": reference,
        "dl_mandatsdatum": now[:10],
        "dl_mandatstyp": "RCUR",
        "dl_mandatsstatus": "beantragt",
        "dl_shopkonto_status": "beantragt",
        "dl_sepa_mandat_json": json.dumps(mandate, ensure_ascii=False),
        "dl_sepa_textversion": config["version"],
        "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
    }
    error = _save_customer(customer, payload, base_url, headers)
    if error:
        return error
    return _response({"success": True, "status": "beantragt"})


def _staff_mandate_record(customer, include_iban=False):
    try:
        mandate = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
    except (TypeError, ValueError):
        logging.error("[shop-account] Invalid mandate proof data")
        return _error("Der Mandatsnachweis kann nicht sicher gelesen werden.", 503)
    if not isinstance(mandate, dict) or mandate.get("zustimmung_erfasst") is not True:
        return _error("Für dieses Konto ist kein dokumentierter Lastschriftantrag vorhanden.", 404)

    record = {
        "status": customer.get("dl_mandatsstatus") or "",
        "mandat": {
            "glaeubiger_name": mandate.get("glaeubiger_name"),
            "glaeubiger_adresse": mandate.get("glaeubiger_adresse"),
            "glaeubiger_id": mandate.get("glaeubiger_id"),
            "zahlungspflichtiger_name": mandate.get("zahlungspflichtiger_name"),
            "zahlungspflichtiger_strasse": mandate.get("zahlungspflichtiger_strasse"),
            "zahlungspflichtiger_plz": mandate.get("zahlungspflichtiger_plz"),
            "zahlungspflichtiger_ort": mandate.get("zahlungspflichtiger_ort"),
            "zahlungspflichtiger_email": mandate.get("zahlungspflichtiger_email"),
            "kontoinhaber": mandate.get("kontoinhaber"),
            "iban_maskiert": mandate.get("iban_masked"),
            "mandatsreferenz": mandate.get("mandatsreferenz") or customer.get("dl_mandatsreferenz"),
            "mandatsdatum": mandate.get("mandatsdatum") or customer.get("dl_mandatsdatum"),
            "mandatstyp": mandate.get("mandatstyp") or customer.get("dl_mandatstyp"),
            "mandatstext": mandate.get("mandatstext"),
            "text_version": mandate.get("text_version") or customer.get("dl_sepa_textversion"),
            "status_beim_antrag": mandate.get("mandatsstatus"),
            "zustimmung_erfasst": True,
            "zustimmungsart": mandate.get("zustimmungsart"),
            "zustimmung_zeitpunkt": mandate.get("zustimmung_zeitpunkt"),
        },
    }
    if include_iban:
        encrypted_iban = customer.get("dl_iban_encrypted") or ""
        if not encrypted_iban:
            return _error("Für diesen Antrag ist keine sicher gespeicherte Bankverbindung vorhanden.", 409)
        try:
            from shared.shop_konto import decrypt_iban
            record["mandat"]["iban"] = decrypt_iban(encrypted_iban)
        except ConfigurationError:
            logging.exception("[shop-account] IBAN decryption is not configured for mandate printing")
            return _error("Der Mandatsnachweis ist derzeit nicht verfügbar.", 503)
        except ValueError:
            logging.exception("[shop-account] Mandate IBAN could not be decrypted")
            return _error("Der Mandatsnachweis kann nicht sicher gelesen werden.", 503)
    return _response({"success": True, **record})


def _withdraw_mandate(body, customer, base_url, headers):
    if body.get("confirm") is not True:
        return _error("Bitte bestätigen Sie den Widerruf.", 400)
    if (customer.get("dl_mandatsstatus") or "").strip().lower() == "widerrufen":
        return _response({"success": True, "status": "widerrufen", "idempotent": True})
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)
    process.update({"status": "widerrufen", "manual_task": "schapfl_sperren"})
    _add_event(process, "lastschrift_widerrufen", {"manual_task": "schapfl_sperren"})
    payload = {
        "dl_mandatsstatus": "widerrufen",
        "dl_shopkonto_status": "widerrufen",
        "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
    }
    error = _save_customer(customer, payload, base_url, headers)
    if error:
        return error
    return _response({"success": True, "status": "widerrufen"})


def _request_deletion(body, customer, base_url, headers):
    if body.get("confirm") is not True:
        return _error("Bitte bestätigen Sie den Löschantrag.", 400)
    if (customer.get("dl_konto_status") or "").strip().lower() == "loeschung_beantragt":
        return _response({"success": True, "status": "loeschung_beantragt", "idempotent": True})
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)
    process.update({"status": "loeschung_beantragt", "manual_task": "loeschpruefung"})
    _add_event(process, "konto_loeschung_beantragt", {"manual_task": "loeschpruefung"})
    payload = {
        "dl_aktiv": False,
        "dl_konto_status": "loeschung_beantragt",
        "dl_shopkonto_status": "loeschung_beantragt",
        "dl_verify_token": "",
        "dl_reset_token": "",
        "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
    }
    error = _save_customer(customer, payload, base_url, headers)
    if error:
        return error
    return _response({"success": True, "status": "loeschung_beantragt"})


def _staff_queue(base_url, headers):
    url = f"{base_url}/api/data/v9.2/{CUSTOMER_ENTITY_SET}"
    params = {
        "$select": CUSTOMER_FIELDS,
        "$orderby": "createdon desc",
    }
    customers = []
    for _ in range(100):
        try:
            response = requests.get(
                url, params=params, headers={**headers, "Prefer": "odata.maxpagesize=500"}, timeout=60
            )
        except requests.RequestException:
            logging.exception("[shop-account] Staff queue lookup failed")
            return _error("Onlinekonten können gerade nicht vollständig geladen werden.", 503)
        if response.status_code != 200:
            logging.error("[shop-account] Staff queue lookup returned %s", response.status_code)
            return _error("Onlinekonten können gerade nicht vollständig geladen werden.", 503)
        page = response.json()
        customers.extend(page.get("value", []))
        url = page.get("@odata.nextLink")
        if not url:
            break
        if not url.startswith(base_url.rstrip("/") + "/api/data/v9.2/"):
            logging.error("[shop-account] Staff queue returned an invalid continuation URL")
            return _error("Die Kundenliste konnte nicht sicher vervollständigt werden.", 503)
        params = None
    else:
        logging.error("[shop-account] Staff queue exceeded the pagination limit")
        return _error("Die Kundenliste überschreitet die sichere Ladegrenze. Bitte den Betrieb kontaktieren.", 503)

    entries = []
    for customer in customers:
        try:
            process = _process_state(customer)
        except ValueError:
            logging.error("[shop-account] Invalid process data in staff queue")
            process = {
                "status": "fehler", "mail_status": "unklar", "ereignisse": [],
                "fehler": "Ungültige Vorgangsdaten. Änderungen sind bis zur technischen Klärung gesperrt.",
            }
        entries.append({
            "id": customer.get("dl_shopkundeid", ""),
            "etag": customer.get("@odata.etag", ""),
            "email": customer.get("dl_email", ""),
            "vorname": customer.get("dl_vorname", ""),
            "nachname": customer.get("dl_nachname", ""),
            "telefon": customer.get("dl_telefon", ""),
            "strasse": customer.get("dl_strasse", ""),
            "plz": customer.get("dl_plz", ""),
            "ort": customer.get("dl_ort", ""),
            "aktiv": bool(customer.get("dl_aktiv")),
            "email_verifiziert": bool(customer.get("dl_email_verifiziert")),
            "einkaufsberechtigt": account_can_shop(customer),
            "konto_status": customer.get("dl_konto_status", ""),
            "shopkonto_status": customer.get("dl_shopkonto_status", ""),
            "mandatsstatus": customer.get("dl_mandatsstatus", ""),
            "schapfl_kundennummer": customer.get("dl_schapfl_kundennummer", ""),
            "iban_maskiert": _masked_iban(customer),
            "kontoinhaber": customer.get("dl_kontoinhaber", ""),
            "prozess": {
                "status": process.get("status", ""),
                "mail_status": process.get("mail_status", ""),
                "manual_task": process.get("manual_task", ""),
                "fehler": process.get("fehler", ""),
                "ereignisse": process.get("ereignisse", []),
            },
        })
    return _response({"success": True, "kunden": entries})


def _reserve_number(number, customer_id, base_url, headers):
    try:
        metadata = requests.get(
            f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='dl_shopkundennummer')",
            headers=headers,
            params={"$select": "LogicalName", "$expand": "Keys($select=KeyAttributes,EntityKeyIndexStatus)"},
            timeout=30,
        )
    except requests.RequestException:
        logging.exception("[shop-account] Number uniqueness metadata lookup failed")
        return _error("Die eindeutige Kundennummernvergabe konnte nicht geprüft werden.", 503)
    if metadata.status_code != 200:
        logging.error("[shop-account] Number uniqueness metadata returned %s", metadata.status_code)
        return _error("Die eindeutige Kundennummernvergabe konnte nicht geprüft werden.", 503)
    if not any(
        key.get("KeyAttributes") == ["dl_nummer"]
        and key.get("EntityKeyIndexStatus") in (2, "Active")
        for key in metadata.json().get("Keys", [])
    ):
        logging.error("[shop-account] Number uniqueness key is not active")
        return _error("Die eindeutige Kundennummernvergabe ist noch nicht betriebsbereit.", 503)
    payload = {"dl_nummer": number, "dl_shopkundeid": customer_id}
    try:
        response = requests.post(
            f"{base_url}/api/data/v9.2/{NUMBER_ENTITY_SET}",
            headers=headers,
            json=payload,
            timeout=30,
        )
    except requests.RequestException:
        logging.exception("[shop-account] Schapfl number reservation failed")
        return _error("Die Kundennummer konnte nicht sicher reserviert werden.", 503)
    if response.status_code in (200, 201, 204):
        return None
    if response.status_code not in (400, 409, 412):
        logging.error("[shop-account] Number reservation returned %s", response.status_code)
        return _error("Die Kundennummer konnte nicht sicher reserviert werden.", 503)

    try:
        existing = requests.get(
            f"{base_url}/api/data/v9.2/{NUMBER_ENTITY_SET}",
            params={
                "$select": "dl_nummer,dl_shopkundeid",
                "$filter": f"dl_nummer eq '{number}'",
                "$top": "2",
            },
            headers=headers,
            timeout=30,
        )
    except requests.RequestException:
        logging.exception("[shop-account] Schapfl number conflict lookup failed")
        return _error("Die Kundennummernzuordnung konnte nicht geprüft werden.", 503)
    if existing.status_code != 200:
        return _error("Die Kundennummernzuordnung konnte nicht geprüft werden.", 503)
    matches = existing.json().get("value", [])
    if len(matches) == 1 and matches[0].get("dl_shopkundeid") == customer_id:
        return None
    if not matches:
        logging.error("[shop-account] Number creation returned %s without an existing reservation", response.status_code)
        return _error("Die Kundennummer konnte nicht sicher reserviert werden.", 503)
    return _error("Diese Schapfl-Kundennummer ist bereits einem anderen Konto zugeordnet.", 409)


def _send_decision_email(customer, decision, number=""):
    notify = importlib.import_module("shop-notify")
    name = f"{customer.get('dl_vorname', '')} {customer.get('dl_nachname', '')}".strip()
    email = customer.get("dl_email", "")
    if decision == "freigegeben":
        subject = "Ihr Dorfladenkonto ist freigeschaltet"
        text = (
            f"Hallo {name},\n\n"
            "Ihr Lastschriftantrag wurde geprüft und Ihr Dorfladenkonto ist freigeschaltet.\n"
            f"Ihre Dorfladenkundennummer lautet: {number}\n\n"
            "Herzliche Grüße\nIhr Dorfladen-Team"
        )
    else:
        subject = "Rückmeldung zu Ihrem Dorfladenkonto"
        text = (
            f"Hallo {name},\n\n"
            "Ihr Lastschriftantrag konnte derzeit nicht freigeschaltet werden. "
            "Bitte wenden Sie sich an das Dorfladen-Team.\n\n"
            "Herzliche Grüße\nIhr Dorfladen-Team"
        )
    try:
        sent, _ = notify.send_email(
            email, name, subject, text, mit_shop_link=False
        )
        return "gesendet" if sent else "fehlgeschlagen"
    except Exception:
        logging.exception("[shop-account] Decision email outcome is unclear")
        return "unklar"


def _save_mail_status(customer_id, status, base_url, headers):
    customer, error = _load_customer(customer_id, base_url, headers)
    if error:
        return error
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)
    process["mail_status"] = status
    _add_event(process, "freigabemail_" + status)
    return _save_customer(
        customer,
        {"dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False)},
        base_url,
        headers,
    )


def _send_verification(customer, token):
    host = os.environ.get("SWA_HOSTNAME", "").strip() or os.environ.get("WEBSITE_HOSTNAME_STATIC", "").strip()
    if not re.fullmatch(r"[A-Za-z0-9.-]+", host):
        return "nicht_verfuegbar"
    link = f"https://{host}/api/auth-verify?token={token}&ziel=shop"
    try:
        notify = importlib.import_module("shop-notify")
        sent, _ = notify.send_email(
            customer.get("dl_email", ""), customer.get("dl_vorname", ""),
            "E-Mail-Adresse bestätigen – Dorfladen",
            "Bitte bestätigen Sie Ihre E-Mail-Adresse über diesen Link:\n\n" + link,
            mit_shop_link=False,
        )
        return "gesendet" if sent else "fehlgeschlagen"
    except Exception:
        logging.exception("[shop-account] Verification email outcome unclear")
        return "unklar"


def _staff_profile(body, customer, base_url, headers):
    if customer.get("dl_konto_status") in ("loeschung_beantragt", "geloescht"):
        return _error("Ein gesperrter Löschvorgang darf nicht über die Profilpflege reaktiviert werden.", 409)
    profile = body.get("profil")
    if not isinstance(profile, dict):
        return _error("Die Profilangaben fehlen.", 400)
    payload = {}
    for key in ("vorname", "nachname", "telefon", "strasse", "plz", "ort"):
        if key in profile:
            value = str(profile[key] or "").strip()
            if len(value) > 200 or (key in ("vorname", "nachname") and not value):
                return _error("Bitte prüfen Sie Name und Länge der Profilangaben.", 400)
            payload["dl_" + key] = value
    if "aktiv" in profile:
        if not isinstance(profile["aktiv"], bool):
            return _error("Der Aktivstatus muss bestätigt oder abgewählt werden.", 400)
        payload["dl_aktiv"] = profile["aktiv"]
    new_email = str(profile.get("email") or customer.get("dl_email") or "").strip().lower()
    changed_email = new_email != customer.get("dl_email", "").strip().lower()
    verification_token = ""
    if changed_email:
        if not re.fullmatch(r"[^@\s'<>]+@[^@\s'<>]+\.[^@\s'<>]+", new_email) or len(new_email) > 200:
            return _error("Bitte geben Sie eine gültige E-Mail-Adresse ein.", 400)
        try:
            existing = requests.get(
                f"{base_url}/api/data/v9.2/{CUSTOMER_ENTITY_SET}",
                params={"$select": "dl_shopkundeid", "$filter": f"dl_email eq '{new_email}'", "$top": "1"},
                headers=headers, timeout=30,
            )
        except requests.RequestException:
            logging.exception("[shop-account] Email uniqueness lookup failed")
            return _error("Die E-Mail-Zuordnung konnte nicht geprüft werden.", 503)
        if existing.status_code != 200:
            return _error("Die E-Mail-Zuordnung konnte nicht geprüft werden.", 503)
        if existing.json().get("value"):
            return _error("Diese E-Mail-Adresse ist bereits einem Konto zugeordnet.", 409)
        verification_token = uuid.uuid4().hex
        payload.update({"dl_email": new_email, "dl_email_verifiziert": False, "dl_verify_token": verification_token})
    process = _process_state(customer)
    _add_event(process, "kundendaten_personal_aktualisiert")
    payload["dl_shopkonto_prozess_json"] = json.dumps(process, ensure_ascii=False)
    error = _save_customer(customer, payload, base_url, headers)
    if error:
        return error
    mail_status = _send_verification({**customer, **payload}, verification_token) if changed_email else ""
    return _response({
        "success": True, "status": "profil_gespeichert", "mail_status": mail_status,
        "warning": "Die neue E-Mail muss erneut bestätigt werden." if changed_email else "",
    })


def _staff_task(body, customer, base_url, headers):
    decision = body["decision"]
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)
    if decision == "profile":
        return _staff_profile(body, customer, base_url, headers)
    reason = str(body.get("grund") or "").strip()
    if not reason or len(reason) > 500:
        return _error("Bitte dokumentieren Sie die Prüfung mit einer kurzen Begründung (maximal 500 Zeichen).", 400)

    if decision == "delete_request":
        return _request_deletion(body, customer, base_url, headers)

    if decision == "change_number":
        if customer.get("dl_konto_status") in ("loeschung_beantragt", "geloescht"):
            return _error("Bei einem Löschvorgang darf die Kundennummer nicht geändert werden.", 409)
        old_number = str(customer.get("dl_schapfl_kundennummer") or "")
        number = str(body.get("schapfl_kundennummer") or "").strip()
        if not old_number:
            return _error("Die erste Kundennummer muss über die Einkaufsfreigabe zugeordnet werden.", 409)
        if body.get("schapfl_bestaetigt") is not True or not re.fullmatch(r"[0-9]{1,50}", number):
            return _error("Bestätigen Sie den manuellen Schapfl-Abgleich und geben Sie eine gültige Nummer ein.", 400)
        if number == old_number:
            return _error("Bitte geben Sie eine andere Kundennummer ein.", 400)
        for reserved_number in (old_number, number):
            error = _reserve_number(reserved_number, customer["dl_shopkundeid"], base_url, headers)
            if error:
                return error
        _add_event(process, "schapfl_kundennummer_geaendert", {
            "grund": reason, "alte_nummer": old_number, "neue_nummer": number,
        })
        error = _save_customer(customer, {
            "dl_schapfl_kundennummer": number,
            "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
        }, base_url, headers)
        if error:
            return error
        return _response({"success": True, "status": "kundennummer_gespeichert"})

    if decision == "complete_schapfl":
        if process.get("manual_task") != "schapfl_sperren":
            return _error("Es liegt keine offene Schapfl-Sperraufgabe vor.", 409)
        if body.get("schapfl_bestaetigt") is not True:
            return _error("Bitte bestätigen Sie die tatsächlich durchgeführte Schapfl-Sperre.", 400)
        process["manual_task"] = ""
        _add_event(process, "schapfl_sperre_bestaetigt", {"grund": reason})
        payload = {"dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False)}
    elif decision == "complete_deletion":
        if customer.get("dl_konto_status") != "loeschung_beantragt":
            return _error("Für dieses Konto liegt kein Löschantrag vor.", 409)
        checks = ("forderungen_geklaert", "aufbewahrung_geklaert", "daten_loeschbar", "schapfl_bestaetigt")
        if any(body.get(check) is not True for check in checks):
            return _error("Forderungen, Aufbewahrung, zulässige Datenbereinigung und Schapfl müssen geklärt und bestätigt sein.", 409)
        process.update({"status": "geloescht", "manual_task": "", "mail_status": "nicht_gesendet"})
        _add_event(process, "konto_anonymisierung_bestaetigt", {"pruefung": reason})
        payload = {
            "dl_aktiv": False,
            "dl_konto_status": "geloescht",
            "dl_shopkonto_status": "geloescht",
            "dl_mandatsstatus": "widerrufen",
            "dl_email": f"geloescht-{customer['dl_shopkundeid']}@konto.invalid",
            "dl_vorname": "Gelöschtes",
            "dl_nachname": "Konto",
            "dl_telefon": "",
            "dl_strasse": "",
            "dl_plz": "",
            "dl_ort": "",
            "dl_passwort_hash": "",
            "dl_verify_token": "",
            "dl_reset_token": "",
            "dl_email_verifiziert": False,
            "dl_iban_encrypted": "",
            "dl_kontoinhaber": "",
            "dl_sepa_mandat_json": "",
            "dl_mandatsreferenz": "",
            "dl_sepa_textversion": "",
            "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
        }
    elif decision == "retry_mail":
        status = process.get("mail_status")
        if status not in ("fehlgeschlagen", "unklar", "ausstehend"):
            return _error("Für diese Nachricht ist kein erneuter Versand offen.", 409)
        if status != "fehlgeschlagen" and body.get("zustellung_geprueft") is not True:
            return _error("Bei unklarem Versand zuerst die bisherige Zustellung prüfen und bestätigen.", 409)
        account_status = customer.get("dl_shopkonto_status")
        if account_status not in ("freigegeben", "abgelehnt") or not account_can_login(customer):
            return _error("Der aktuelle Kontostatus erlaubt diese Bestätigungsmail nicht.", 409)
        process["mail_status"] = "ausstehend"
        _add_event(process, "mailwiederholung_personal_geprueft", {"grund": reason})
        error = _save_customer(
            customer, {"dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False)},
            base_url, headers,
        )
        if error:
            return error
        mail_status = _send_decision_email(
            customer, account_status, str(customer.get("dl_schapfl_kundennummer") or "")
        )
        mail_error = _save_mail_status(customer["dl_shopkundeid"], mail_status, base_url, headers)
        return _response({
            "success": True, "status": account_status, "mail_status": mail_status,
            "warning": "Versand ausgeführt, aber der Zustellstatus konnte nicht gespeichert werden. Vor erneutem Versand prüfen." if mail_error else "",
        })
    else:
        return _error("Unbekannte Personalaktion.", 400)

    error = _save_customer(customer, payload, base_url, headers)
    if error:
        return error
    return _response({"success": True, "status": process["status"]})


def _staff_decision(body, base_url, headers):
    customer_id = str(body.get("id") or "")
    expected_etag = str(body.get("etag") or "")
    decision = str(body.get("decision") or "").strip().lower()
    if decision not in ("approve", "reject", "profile", "change_number", "delete_request", "complete_schapfl", "complete_deletion", "retry_mail") or not expected_etag:
        return _error("Entscheidung und aktuelle Versionskennung sind erforderlich.", 400)
    customer, error = _load_customer(customer_id, base_url, headers)
    if error:
        return error
    if customer.get("@odata.etag") != expected_etag:
        return _error("Das Konto wurde parallel geändert. Bitte laden Sie den aktuellen Stand neu.", 409)
    if decision not in ("approve", "reject"):
        return _staff_task({**body, "decision": decision}, customer, base_url, headers)

    if decision == "approve":
        number = str(body.get("schapfl_kundennummer") or "").strip()
        if body.get("schapfl_bestaetigt") is not True or not re.fullmatch(r"[0-9]{1,50}", number):
            return _error("Bestätigen Sie die manuelle Schapfl-Zuordnung und geben Sie die Nummer ein.", 400)
        if customer.get("dl_email_verifiziert") is not True:
            return _error("Die E-Mail-Adresse ist noch nicht bestätigt.", 409)
        if not account_can_login(customer):
            return _error("Das Konto ist gesperrt und kann nicht freigegeben werden.", 409)
        if (
            (customer.get("dl_mandatsstatus") or "").strip().lower() != "beantragt"
            or (customer.get("dl_shopkonto_status") or "").strip().lower() != "beantragt"
        ):
            return _error("Für dieses Konto liegt kein freigabefähiger Lastschriftantrag vor.", 409)
        try:
            process = _process_state(customer)
            mandate = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
        except (TypeError, ValueError):
            return _error("Mandats- oder Prozessdaten sind ungültig.", 503)
        if (
            not isinstance(mandate, dict)
            or mandate.get("zustimmung_erfasst") is not True
            or not mandate.get("text_version")
            or not mandate.get("mandatstext")
            or not customer.get("dl_iban_encrypted")
        ):
            return _error("Es fehlt ein vollständig dokumentierter Lastschriftantrag.", 409)
        reservation_error = _reserve_number(
            number, customer.get("dl_shopkundeid", ""), base_url, headers
        )
        if reservation_error:
            return reservation_error
        mandate["mandatsstatus"] = "aktiv"
        process.update({
            "status": "freigegeben",
            "mail_status": "ausstehend",
            "manual_task": "",
        })
        _add_event(process, "lastschrift_personal_freigegeben")
        payload = {
            "dl_mandatsstatus": "aktiv",
            "dl_shopkonto_status": "freigegeben",
            "dl_schapfl_kundennummer": number,
            "dl_sepa_mandat_json": json.dumps(mandate, ensure_ascii=False),
            "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
        }
        error = _save_customer(customer, payload, base_url, headers)
        if error:
            return error
        mail_status = _send_decision_email(customer, "freigegeben", number)
    else:
        reason = str(body.get("grund") or "").strip()
        if not reason or len(reason) > 500:
            return _error("Bitte begründen Sie die Ablehnung (maximal 500 Zeichen).", 400)
        if (
            not account_can_login(customer)
            or (customer.get("dl_mandatsstatus") or "").strip().lower() != "beantragt"
            or (customer.get("dl_shopkonto_status") or "").strip().lower() != "beantragt"
        ):
            return _error("Für dieses Konto liegt kein offener Lastschriftantrag vor.", 409)
        try:
            process = _process_state(customer)
            mandate = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
        except (TypeError, ValueError):
            return _error("Mandats- oder Prozessdaten sind ungültig.", 503)
        mandate["mandatsstatus"] = "abgelehnt"
        process.update({
            "status": "abgelehnt",
            "mail_status": "ausstehend",
            "manual_task": "",
        })
        _add_event(process, "lastschrift_personal_abgelehnt", {"grund": reason})
        payload = {
            "dl_mandatsstatus": "abgelehnt",
            "dl_shopkonto_status": "abgelehnt",
            "dl_schapfl_kundennummer": "",
            "dl_sepa_mandat_json": json.dumps(mandate, ensure_ascii=False),
            "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
        }
        error = _save_customer(customer, payload, base_url, headers)
        if error:
            return error
        mail_status = _send_decision_email(customer, "abgelehnt")

    mail_error = _save_mail_status(customer_id, mail_status, base_url, headers)
    if mail_error:
        logging.error("[shop-account] Decision stored; mail status remains pending")
    return _response({
        "success": True,
        "status": "freigegeben" if decision == "approve" else "abgelehnt",
        "mail_status": mail_status,
        "warning": "Die Entscheidung ist gespeichert, der Mailstatus jedoch unklar. Vor erneutem Versand prüfen." if mail_error else "",
    })


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())

    scope = (req.params.get("scope") or "").strip().lower()
    if req.method == "GET" and scope == "config":
        public_token = get_token()
        if public_token:
            _refresh_stored_sepa(_base_url(), _headers(public_token))
        config = _mandate_config()
        return _response({
            "success": True, "verfuegbar": all(config.values()),
            "mandat": config if all(config.values()) else None,
        })
    is_staff = (
        req.method == "GET" and scope in ("staff", "sepa_config", "mandate", "mandate_print")
    ) or req.method == "PATCH"
    if is_staff:
        from shared.auth import admin_auth_required

        auth_error = admin_auth_required(req)
        if auth_error:
            return auth_error
    elif not _customer_claims(req):
        return _error("Bitte melden Sie sich erneut an.", 401)

    token = get_token()
    if not token:
        return _error("Kontodienst derzeit nicht verfügbar.", 503)
    base_url = _base_url()
    headers = _headers(token)
    _refresh_stored_sepa(base_url, headers)

    if req.method == "GET" and scope == "sepa_config":
        _refresh_stored_sepa(base_url, headers, force=True)
        return _response({"success": True, **_sepa_view()})
    if req.method == "GET" and scope == "staff":
        return _staff_queue(base_url, headers)
    if req.method == "GET" and scope in ("mandate", "mandate_print"):
        customer_id = req.params.get("id") or ""
        customer, error = _load_customer(customer_id, base_url, headers)
        if error:
            return error
        return _staff_mandate_record(customer, include_iban=scope == "mandate_print")

    if req.method == "PATCH":
        try:
            body = req.get_json()
        except Exception:
            return _error("Ungültiger JSON-Body.", 400)
        if not isinstance(body, dict):
            return _error("Ungültiger JSON-Body.", 400)
        if body.get("action") == "save_sepa_config":
            return _save_sepa_config(body, base_url, headers)
        return _staff_decision(body, base_url, headers)

    claims, customer, error = _customer_context(req, base_url, headers)
    if error:
        return error

    if req.method == "GET":
        try:
            account = _public_account(customer)
        except ValueError as exc:
            return _error(str(exc), 503)
        return _response({"success": True, "account": account})
    if req.method != "POST":
        return _error("Methode nicht unterstützt.", 405)

    try:
        body = req.get_json()
    except Exception:
        return _error("Ungültiger JSON-Body.", 400)
    if not isinstance(body, dict):
        return _error("Ungültiger JSON-Body.", 400)

    action = str(body.get("action") or "").strip().lower()
    if action == "apply":
        return _apply_mandate(req, body, customer, base_url, headers)
    if action == "withdraw":
        return _withdraw_mandate(body, customer, base_url, headers)
    if action == "delete_request":
        return _request_deletion(body, customer, base_url, headers)
    if action == "resend_verification":
        if customer.get("dl_email_verifiziert") is True:
            return _error("Ihre E-Mail-Adresse ist bereits bestätigt.", 409)
        token = uuid.uuid4().hex
        error = _save_customer(customer, {"dl_verify_token": token}, base_url, headers)
        if error:
            return error
        status = _send_verification(customer, token)
        if status != "gesendet":
            return _error("Der Bestätigungslink konnte nicht sicher versendet werden. Bitte später erneut versuchen.", 503)
        return _response({"success": True, "status": "bestaetigungslink_gesendet"})
    return _error("Unbekannte Kontoaktion.", 400)
