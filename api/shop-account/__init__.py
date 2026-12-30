"""Self-service and staff workflow for online shop accounts.

Authenticated GET (including action=notification_preferences) returns
account.notification_preferences={email: bool, push: bool} and account.etag.
POST action=save_notification_preferences accepts the same object, at least
one channel enabled, and optionally If-Match (or etag/expected_etag); returns a fresh account.
The preference is independent of browser permission and mandatory account mail.
"""

import importlib
import base64
import hashlib
import inspect
import json
import logging
import os
import re
import sys
import uuid
from dataclasses import asdict
from datetime import datetime, timezone

import azure.functions as func
import msal
import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from shared.shop_konto import (  # noqa: E402
    ConfigurationError,
    account_can_login,
    account_can_shop,
    decode_customer_token,
    get_customer_records,
)
from shared.shop_mandate_evidence import (  # noqa: E402
    MandateConfigurationError, PreparedMandateDocuments,
    load_mandate_runtime_config as _load_mandate_runtime_config, mandate_evidence_status,
    prepare_mandate_documents, validate_prepared_mandate_documents, verified_ingress_ip,
)
from shared.shop_mandate_dataverse import (  # noqa: E402
    DataverseMandateEvidenceStore, MandateEvidenceStoreError as EvidenceStoreError,
    prepare_encrypted_evidence, validate_encrypted_evidence,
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
        headers={**get_cors_headers(), "Cache-Control": "no-store"},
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
        logging.error("[shop-account] Customer lookup failed")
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
    operation = value.get("mandate_operation")
    if "mandate_operation" in value and (
        not isinstance(operation, dict)
        or ("copy" in operation and not isinstance(operation["copy"], dict))
    ):
        raise ValueError("Shopkonto-Prozessdaten sind ungültig.")
    retired = value.get("mandate_retired_keys", [])
    if not isinstance(retired, list) or any(
        not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{64}", key) for key in retired
    ):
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
        logging.error("[shop-account] Customer update failed")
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


def load_mandate_runtime_config():
    """Runtime gate derived from the staff-saved SEPA configuration."""
    return _load_mandate_runtime_config(_mandate_config())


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
        return True
    try:
        values, _, _ = _read_stored_sepa(base_url, headers)
        _SEPA_STORED.update({"loaded_at": time.time(), "values": values})
        return True
    except (requests.RequestException, RuntimeError, ValueError):
        logging.exception("[shop-account] SEPA settings could not be loaded")
        return False


def _sepa_view():
    config = _mandate_config()
    evidence = mandate_evidence_status(config)
    return {
        "config": config, "verfuegbar": all(config.values()) and evidence["available"],
        "gespeichert": bool(_SEPA_STORED["values"]), "nachweis": evidence,
    }


def _blocked_mandate_response():
    return _response({
        "success": False,
        "code": "mandate_evidence_blocked",
        "error": (
            "Für den Online-Antrag sind die sichere Speicherung, die "
            "wiederaufnehmbare Kontozuordnung und der geschützte Mandatskopienversand "
            "noch nicht vollständig eingerichtet und freigegeben. "
            "Bitte informieren Sie den Dorfladen. "
            "Ihre Eingaben und bestehende Anträge bleiben erhalten."
        ),
        "nachweis": mandate_evidence_status(),
    }, 503)


def _dataverse_evidence_status(config, base_url, headers):
    evidence = mandate_evidence_status(config)
    if not evidence["available"]:
        return evidence
    readiness = DataverseMandateEvidenceStore(base_url, headers).readiness()
    evidence["dataverse_setup"] = readiness["status"]
    if readiness["status"] != "ready":
        evidence.update({
            "available": False, "status": "blocked",
            "blockers": ["dataverse_evidence_not_ready"],
        })
    return evidence


def prepare_registration_mandate(req, body, base_url, headers):
    """Validate the shared mandate service before creating a customer."""
    if not _opaque_mandate_key((req.headers.get("Idempotency-Key") or "").strip()):
        return _error("Für den Lastschriftantrag fehlt ein gültiger Wiederholungsschlüssel.", 400)
    try:
        request = _mandate_request(body)
    except ValueError as exc:
        return _error(str(exc), 400)
    if not _refresh_stored_sepa(base_url, headers, force=True):
        return _error("Der aktuelle Mandatstext kann nicht geprüft werden. Ihre Eingaben bleiben erhalten.", 503)
    config = _mandate_config()
    try:
        runtime = load_mandate_runtime_config()
        if not all(config.values()) or config["version"] != runtime.approved_text_version or config["creditor_id"] != runtime.approved_creditor_id:
            return _blocked_mandate_response()
        if request["version"] != config["version"]:
            return _error("Bitte laden und bestätigen Sie den aktuellen Mandatstext erneut.", 409)
        _mandate_sender()
        verified_ingress_ip(req.headers, runtime)
        DataverseMandateEvidenceStore(base_url, headers).check_ready()
    except (MandateConfigurationError, ConfigurationError):
        return _blocked_mandate_response()
    except EvidenceStoreError:
        return _blocked_mandate_response()
    except ValueError:
        return _error("Der Lastschriftantrag kann derzeit nicht sicher erfasst werden. Bitte informieren Sie den Dorfladen.", 503)
    return None


def submit_registration_mandate(req, body, customer_id, base_url, headers):
    """Use the account workflow for a newly created, still unverified account."""
    customer, error = _load_customer(customer_id, base_url, headers)
    if error:
        return error
    return _apply_mandate(req, body, customer, base_url, headers)


def deliver_verified_mandate_copy(customer_id, base_url, headers):
    """Resume only a pending copy after email verification, never unknown mail."""
    customer, error = _load_customer(customer_id, base_url, headers)
    if error:
        return error
    try:
        process = _process_state(customer)
        operation = process.get("mandate_operation", {})
        if operation.get("phase") != "committed":
            return None
        if operation.get("copy", {}).get("status") not in ("pending", "awaiting_verification"):
            return _mandate_result(customer, idempotent=True)
        return _deliver_mandate_copy(customer, load_mandate_runtime_config(), base_url, headers)
    except (MandateConfigurationError, ConfigurationError):
        return _blocked_mandate_response()
    except (EvidenceStoreError, ValueError, KeyError, TypeError, AttributeError):
        logging.error("[shop-account] Verified mandate copy could not be resumed safely")
        return _error("Ihre Mandatskopie konnte noch nicht sicher versandt werden. Bitte informieren Sie den Dorfladen.", 503)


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


def _public_account(customer, evidence_status=None):
    process = _process_state(customer)
    config = _mandate_config()
    evidence = evidence_status or mandate_evidence_status(config)
    if process.get("mandate_operation", {}).get("phase") == "committed":
        evidence["copy_delivery"] = {
            "status": process["mandate_operation"].get("copy", {}).get("status", "unknown"),
            "warning": _copy_warning(process),
        }
    return {
        "etag": customer.get("@odata.etag", ""),
        "notification_preferences": _notification_preferences(customer),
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
            "mandate_copy_status": process.get("mandate_operation", {}).get("copy", {}).get("status", "not_documented"),
            "warning": _copy_warning(process),
            "wiederholungsschluessel": _reserved_retry_key(customer, process),
        },
        "sepa_antrag_verfuegbar": all(config.values()) and evidence["available"],
        "sepa_nachweis": evidence,
        "sepa_textversion": config["version"],
        "sepa_mandatstext": config["text"] if all(config.values()) else "",
        "sepa_glaeubiger": {
            "name": config["creditor_name"], "adresse": config["creditor_address"], "id": config["creditor_id"],
        } if all(config.values()) else None,
    }


def _mandate_request(body):
    from shared.shop_konto import validate_iban

    iban = "".join(str(body.get("iban") or "").split()).upper()
    holder = str(body.get("kontoinhaber") or "").strip()
    version = body.get("sepa_textversion")
    if not validate_iban(iban) or not holder or not isinstance(version, str) or body.get("sepa_zustimmung") is not True:
        raise ValueError("Bitte bestätigen Sie den Mandatstext und prüfen Sie die Bankverbindung.")
    return {"iban": iban, "holder": holder, "version": version, "consent": True}


def _opaque_mandate_key(value):
    from shared.shop_konto import validate_iban

    if not isinstance(value, str) or validate_iban(value):
        return False
    if re.fullmatch(r"[a-f0-9]{32}", value):
        return True
    try:
        parsed = uuid.UUID(value)
        return str(parsed) == value and parsed.version == 4
    except (ValueError, TypeError, AttributeError):
        return False


def _reserved_retry_key(customer, process):
    operation = process.get("mandate_operation", {})
    if operation.get("phase") != "reserved" or process.get("status") != "mandat_reserviert":
        return ""
    try:
        frozen, _, evidence = _frozen_mandate(operation, load_mandate_runtime_config())
        if evidence["customer_id"] == customer["dl_shopkundeid"] and _opaque_mandate_key(frozen["key"]):
            return frozen["key"]
    except (MandateConfigurationError, ConfigurationError, ValueError, KeyError, TypeError, AttributeError):
        logging.error("[shop-account] Reserved mandate recovery unavailable")
    return ""


def _mandate_sender():
    sender = importlib.import_module("shop-notify").send_email
    if not {"sensitive", "attachments"}.issubset(inspect.signature(sender).parameters):
        raise MandateConfigurationError("Der geschützte Kopienversand ist nicht eingerichtet.")
    return sender


def _frozen_mandate(operation, runtime):
    from shared.shop_konto import decrypt_account_document

    if not isinstance(operation, dict) or operation.get("phase") not in ("reserved", "committed"):
        raise ValueError("Der Mandatsvorgang ist unvollständig.")
    operation_id = str(uuid.UUID(operation["id"]))
    if operation_id != operation["id"] or uuid.UUID(operation_id).version != 4:
        raise ValueError("Der Mandatsvorgang ist ungültig.")
    if not str(operation.get("snapshot") or "").startswith("ENCDOC1:"):
        raise ValueError("Der geschützte Mandatsvorgang fehlt.")
    frozen = decrypt_account_document(operation["snapshot"])
    if frozen.get("runtime") != asdict(runtime):
        raise MandateConfigurationError("Die Vorgangsfreigabe hat sich geändert. Bitte den Dorfladen kontaktieren.")
    documents = PreparedMandateDocuments(
        evidence_json=frozen["evidence_json"], copy_utf8=base64.b64decode(frozen["copy_base64"], validate=True),
    )
    evidence = validate_prepared_mandate_documents(documents)
    if not validate_encrypted_evidence(
        operation_id, evidence["customer_id"], documents,
        frozen.get("evidence_record"), frozen.get("evidence_record_hash"),
    ):
        raise ValueError("Der Dataverse-Nachweis passt nicht zum Vorgang.")
    if evidence["mandate_reference"] != runtime.reference_prefix + uuid.UUID(operation_id).hex.upper():
        raise ValueError("Die Mandatsreferenz passt nicht zum Vorgang.")
    if evidence["creditor"]["version"] != runtime.approved_text_version or evidence["creditor"]["creditor_id"] != runtime.approved_creditor_id:
        raise MandateConfigurationError("Die Textfreigabe passt nicht zum Vorgang.")
    if (
        frozen["request"] != {
            "iban": evidence["iban"], "holder": evidence["account_holder"],
            "version": evidence["creditor"]["version"], "consent": True,
        }
        or not isinstance(frozen["key"], str) or not frozen["key"]
        or not str(frozen["iban_ciphertext"]).startswith("ENC2:")
    ):
        raise ValueError("Die Antragsdaten passen nicht zum geschützten Vorgang.")
    return frozen, documents, evidence


def _same_operation(customer, operation):
    current = _process_state(customer).get("mandate_operation")
    return (
        isinstance(current, dict) and current.get("id") == operation.get("id")
        and current.get("snapshot") == operation.get("snapshot")
    )


def _confirmed_mandate_save(customer, process, fields, base_url, headers):
    """A positive PATCH and a matching fresh read are both mandatory."""
    operation = process["mandate_operation"]
    payload = {**fields, "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False)}
    error = _save_customer(customer, payload, base_url, headers)
    if error:
        return None, error
    current, error = _load_customer(customer["dl_shopkundeid"], base_url, headers)
    if error:
        return None, error
    actual = _process_state(current).get("mandate_operation")
    if (
        not current.get("@odata.etag") or not _same_operation(current, operation)
        or actual != operation or any(current.get(key) != value for key, value in fields.items())
    ):
        return None, _error("Der Vorgang konnte nicht eindeutig bestätigt werden. Bitte den aktuellen Stand neu laden.", 409)
    return current, None


def _mandate_recipient_valid(customer, evidence, *, require_verified=True):
    return (
        (not require_verified or customer.get("dl_email_verifiziert") is True)
        and (customer.get("dl_email") or "").strip().lower() == evidence["debtor"]["email"].strip().lower()
        and account_can_login(customer)
    )


def _mandate_account_current(customer):
    process = _process_state(customer)
    return (
        (customer.get("dl_mandatsstatus"), customer.get("dl_shopkonto_status"), process.get("status"))
        in (("beantragt", "beantragt", "beantragt"), ("aktiv", "freigegeben", "freigegeben"))
        and not process.get("manual_task") and account_can_login(customer)
    )


def _reserved_mandate_valid(customer, frozen, evidence):
    process = _process_state(customer)
    return (
        bool(customer.get("@odata.etag")) and evidence["customer_id"] == customer["dl_shopkundeid"]
        and process.get("status") == "mandat_reserviert" and not process.get("manual_task")
        and customer.get("dl_mandatsstatus", "") == frozen["initial_mandate_status"]
        and customer.get("dl_shopkonto_status", "") == frozen["initial_shop_status"]
        and _mandate_recipient_valid(customer, evidence, require_verified=False)
        and all((customer.get("dl_" + key) or "").strip() == evidence["debtor"][target].strip()
                for key, target in (("vorname", "first_name"), ("nachname", "last_name"),
                                    ("strasse", "street"), ("plz", "postal_code"), ("ort", "city")))
    )


def _receipt_data(receipt, operation_id, payload_hash, previous=None):
    """Accept only a matching Dataverse record verified by a fresh read."""
    from shared.shop_mandate_dataverse import DataverseEvidenceReceipt

    if (
        not isinstance(receipt, DataverseEvidenceReceipt)
        or receipt.evidence_id != operation_id
        or receipt.payload_hash != payload_hash
    ):
        raise ValueError("Der Speichernachweis passt nicht zum Vorgang.")
    value = asdict(receipt)
    created = datetime.fromisoformat(value["created_at"].replace("Z", "+00:00"))
    if created.utcoffset() is None or created > datetime.now(timezone.utc):
        raise ValueError("Der Dataverse-Speichernachweis ist ungültig.")
    if not value["etag"] or not re.fullmatch(r"[a-f0-9]{64}", value["payload_hash"]):
        raise ValueError("Der Speichernachweis ist unvollständig.")
    if previous is not None and (
        not isinstance(previous, dict)
        or any(value[key] != previous.get(key) for key in ("evidence_id", "etag", "created_at", "payload_hash"))
    ):
        raise ValueError("Der Speichernachweis wurde verändert.")
    return value


def _verify_committed_mandate(customer, runtime, base_url, headers):
    operation = _process_state(customer).get("mandate_operation")
    frozen, documents, evidence = _frozen_mandate(operation, runtime)
    if operation["phase"] != "committed" or evidence["customer_id"] != customer["dl_shopkundeid"]:
        raise ValueError("Es fehlt ein bestätigter Mandatsantrag.")
    if not _mandate_account_current(customer):
        raise ValueError("Der Kontovorgang erlaubt keine weitere Mandatsbearbeitung.")
    if not _mandate_recipient_valid(customer, evidence):
        raise ValueError("Die bestätigte E-Mail-Adresse passt nicht zum Mandatsantrag.")
    receipt = DataverseMandateEvidenceStore(base_url, headers).verify_existing(
        operation["id"], evidence["customer_id"], documents,
        frozen["evidence_record"], frozen["evidence_record_hash"],
    )
    _receipt_data(receipt, operation["id"], frozen["evidence_record_hash"], operation.get("receipt"))
    if not operation.get("receipt"):
        raise ValueError("Es fehlt der gespeicherte Mandatsnachweis.")
    if (
        customer.get("dl_mandatsreferenz") != evidence["mandate_reference"]
        or customer.get("dl_sepa_textversion") != evidence["creditor"]["version"]
        or customer.get("dl_iban_encrypted") != frozen["iban_ciphertext"]
        or customer.get("dl_kontoinhaber") != evidence["account_holder"]
        or customer.get("dl_mandatsdatum") != evidence["consent"]["granted_at"][:10]
        or customer.get("dl_mandatstyp") != "RCUR"
    ):
        raise ValueError("Kontozuordnung und Mandatsnachweis stimmen nicht überein.")
    proof = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
    if not isinstance(proof, dict) or any(
        proof.get(key) != value for key, value in _pending_mandate_proof(evidence).items() if key != "mandatsstatus"
    ):
        raise ValueError("Die Kontoübersicht stimmt nicht mit dem Mandatsnachweis überein.")
    return operation, documents, evidence


def _mandate_result(customer, *, warning="", idempotent=False):
    process = _process_state(customer)
    copy = process.get("mandate_operation", {}).get("copy", {})
    return _response({
        "success": True, "status": customer.get("dl_shopkonto_status", ""),
        "idempotent": idempotent, "mail_status": process.get("mail_status", ""),
        "mandate_copy": {"status": copy.get("status", "unknown"), "provider_accepted": copy.get("status") == "accepted"},
        "warning": warning or _copy_warning(process),
    })


def _copy_warning(process):
    operation = process.get("mandate_operation", {})
    if operation.get("phase") == "committed" and operation.get("copy", {}).get("status") == "awaiting_verification":
        return "Ihr Antrag ist gespeichert. Bitte bestätigen Sie Ihre E-Mail-Adresse. Danach erhalten Sie Ihre Mandatskopie und der Dorfladen kann Ihren Antrag freigeben."
    if operation.get("phase") == "committed" and operation.get("copy", {}).get("status") != "accepted":
        return "Ihr Antrag ist gespeichert. Die Annahme der Mandatskopie durch den Mailanbieter ist noch nicht bestätigt. Bei unklarem Versand bitte den Dorfladen kontaktieren; es erfolgt kein automatischer Neuversand."
    return ""


def _deliver_mandate_copy(customer, runtime, base_url, headers, *, manual=False, checked=False):
    _, documents, evidence = _verify_committed_mandate(customer, runtime, base_url, headers)
    process = _process_state(customer)
    operation = process["mandate_operation"]
    status = operation.get("copy", {}).get("status")
    if status == "accepted" or (not manual and status in ("sending", "unknown", "failed")):
        return _mandate_result(customer, idempotent=True)
    if status not in ("pending", "awaiting_verification", "failed", "sending", "unknown"):
        return _error("Der Mandatskopienversand kann nicht sicher aufgenommen werden.", 409)
    if status in ("sending", "unknown") and (not manual or checked is not True):
        return _error("Bei unklarem Versand zuerst die bisherige Zustellung prüfen und bestätigen.", 409)
    sender = _mandate_sender()
    attempt = str(uuid.uuid4())
    operation["copy"] = {
        "status": "sending", "attempt_id": attempt,
        "attempts": int(operation.get("copy", {}).get("attempts", 0)) + 1,
        "claimed_at": datetime.now(timezone.utc).isoformat(),
    }
    process.update({"mail_status": "ausstehend", "mail_kind": "mandate_copy"})
    _add_event(process, "mandatskopie_versand_reserviert")
    claimed, error = _confirmed_mandate_save(customer, process, {}, base_url, headers)
    if error:
        return error
    if not _mandate_recipient_valid(claimed, evidence) or not _mandate_account_current(claimed):
        return _error("Das Konto wurde parallel geändert. Es wurde keine Kopie versandt.", 409)
    try:
        sent, provider_state = sender(
            evidence["debtor"]["email"],
            evidence["debtor"]["first_name"] + " " + evidence["debtor"]["last_name"],
            "Ihre SEPA-Mandatskopie – Dorfladen",
            "Im Anhang erhalten Sie Ihre dauerhaft speicherbare SEPA-Mandatskopie.",
            attachments=[{"name": "SEPA-Mandatskopie.txt", "content": documents.copy_utf8, "type": documents.copy_content_type}],
            mit_shop_link=False, kopie_an_laden=False, sensitive=True,
        )
        rejected = isinstance(provider_state, str) and (
            provider_state == "No Graph token available" or re.fullmatch(r"Graph API error 4[0-9]{2}", provider_state)
        )
        result = "accepted" if sent is True and provider_state == "accepted" else "failed" if sent is False and rejected else "unknown"
    except (requests.RequestException, RuntimeError, ValueError, KeyError, TypeError, AttributeError) as error:
        logging.error("[shop-account] Mandate copy outcome unknown (%s)", type(error).__name__)
        result = "unknown"
    current, error = _load_customer(customer["dl_shopkundeid"], base_url, headers)
    if error:
        return _mandate_result(claimed, warning="Der Versandstatus ist unklar. Vor erneutem Versand persönlich prüfen.")
    latest = _process_state(current)
    current_op = latest.get("mandate_operation", {})
    if not _same_operation(current, operation) or current_op.get("copy", {}).get("attempt_id") != attempt:
        return _mandate_result(current, warning="Der Versandstatus wurde parallel geändert. Vor erneutem Versand prüfen.")
    current_op["copy"]["status"] = result
    current_op["copy"]["finished_at"] = datetime.now(timezone.utc).isoformat()
    if latest.get("mail_kind") == "mandate_copy":
        latest["mail_status"] = {"accepted": "angenommen", "failed": "fehlgeschlagen", "unknown": "unklar"}[result]
    _add_event(latest, "mandatskopie_" + result)
    error = _save_customer(current, {"dl_shopkonto_prozess_json": json.dumps(latest, ensure_ascii=False)}, base_url, headers)
    if error:
        return _mandate_result(claimed, warning="Der Versandstatus konnte nicht bestätigt werden. Vor erneutem Versand prüfen.")
    return _mandate_result({**current, "dl_shopkonto_prozess_json": json.dumps(latest, ensure_ascii=False)})


def _pending_mandate_proof(evidence):
    creditor, debtor = evidence["creditor"], evidence["debtor"]
    from shared.shop_konto import mask_iban

    return {
        "glaeubiger_id": creditor["creditor_id"], "glaeubiger_name": creditor["creditor_name"],
        "glaeubiger_adresse": creditor["creditor_address"],
        "zahlungspflichtiger_name": debtor["first_name"] + " " + debtor["last_name"],
        **{"zahlungspflichtiger_" + key: debtor[source] for key, source in (
            ("strasse", "street"), ("plz", "postal_code"), ("ort", "city"), ("email", "email"))},
        "mandatsreferenz": evidence["mandate_reference"], "mandatsdatum": evidence["consent"]["granted_at"][:10],
        "mandatstyp": "RCUR", "mandatsstatus": "beantragt", "text_version": creditor["version"],
        "mandatstext": creditor["text"], "kontoinhaber": evidence["account_holder"],
        "iban_masked": mask_iban(evidence["iban"]), "zustimmung_erfasst": True,
        "zustimmungsart": "online", "zustimmung_zeitpunkt": evidence["consent"]["granted_at"],
    }


def _finish_mandate_application(customer, runtime, base_url, headers, *, idempotent=False):
    if customer.get("dl_email_verifiziert") is not True:
        return _mandate_result(customer, idempotent=idempotent)
    return _deliver_mandate_copy(customer, runtime, base_url, headers)


def _apply_mandate(req, body, customer, base_url, headers):
    idempotency_key = (req.headers.get("Idempotency-Key") or "").strip()
    if not idempotency_key or len(idempotency_key) > 120 or not idempotency_key.isprintable():
        return _error("Für den Antrag fehlt ein gültiger Wiederholungsschlüssel.", 400)
    try:
        process = _process_state(customer)
        operation = process.get("mandate_operation")
        if not operation and customer.get("dl_mandatsstatus") == "beantragt":
            if process.get("idempotency_key") == idempotency_key:
                status = mandate_evidence_status()
                status["copy_delivery"] = {"status": "not_documented", "reason": "existing_application_unverified"}
                return _response({"success": True, "status": "beantragt", "idempotent": True, "nachweis": status,
                                  "warning": "Der bestehende Antrag bleibt erhalten. Ein passender Dataverse-Nachweis ist nicht verifiziert."})
            return _error("Für dieses Konto liegt bereits ein offener Lastschriftantrag vor.", 409)
        try:
            request = _mandate_request(body)
        except ValueError as exc:
            return _error(str(exc), 400)
        runtime = load_mandate_runtime_config()
        _mandate_sender()
        DataverseMandateEvidenceStore(base_url, headers).check_ready()
        from shared.shop_konto import decrypt_account_document, encrypt_account_document, encrypt_iban

        if not _opaque_mandate_key(idempotency_key):
            return _error("Bitte laden Sie für den Antrag einen neuen gültigen Wiederholungsschlüssel.", 400)
        key_digest = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()
        if key_digest in process.get("mandate_retired_keys", []):
            return _error("Ein abgeschlossener Antrag benötigt einen neuen Wiederholungsschlüssel.", 409)
        if operation and operation.get("phase") in ("committed", "cancelled") and customer.get("dl_mandatsstatus") in ("widerrufen", "abgelehnt"):
            previous = decrypt_account_document(operation["snapshot"])
            if previous.get("key") == idempotency_key:
                return _error("Ein abgeschlossener Antrag darf nicht mit demselben Wiederholungsschlüssel neu erteilt werden.", 409)
            if process.get("manual_task"):
                return _error("Der Dorfladen muss zuerst den offenen Vorgang abschließen.", 409)
            retired = process.setdefault("mandate_retired_keys", [])
            previous_digest = hashlib.sha256(previous["key"].encode("utf-8")).hexdigest()
            if previous_digest not in retired:
                retired.append(previous_digest)
            process.pop("mandate_operation")
            operation = None

        if operation:
            frozen, documents, evidence = _frozen_mandate(operation, runtime)
            if frozen["key"] != idempotency_key or frozen["request"] != request:
                return _error("Der Wiederholungsschlüssel oder die Antragsdaten passen nicht zum bestehenden Vorgang.", 409)
            if operation["phase"] == "committed":
                return _finish_mandate_application(customer, runtime, base_url, headers, idempotent=True)
        else:
            config = _mandate_config()
            if not all(config.values()) or config["version"] != request["version"] or config["version"] != runtime.approved_text_version or config["creditor_id"] != runtime.approved_creditor_id:
                return _error("Bitte bestätigen Sie den aktuell freigegebenen Mandatstext.", 409)
            if customer.get("dl_mandatsstatus", "") not in ("", "kein_mandat", "abgelehnt", "widerrufen") or process.get("manual_task"):
                return _error("Der aktuelle Kontovorgang erlaubt keinen neuen Antrag.", 409)
            if not all((customer.get(field) or "").strip() for field in ("dl_telefon", "dl_strasse", "dl_plz", "dl_ort")):
                return _error("Bitte vervollständigen Sie zuerst Telefon und Adresse.", 400)
            if not account_can_login(customer):
                return _error("Dieses Konto ist gesperrt. Bitte kontaktieren Sie den Dorfladen.", 409)
            operation_id = str(uuid.uuid4())
            documents = prepare_mandate_documents(
                config=config, customer=customer, account_holder=request["holder"], iban=request["iban"],
                source_ip=verified_ingress_ip(req.headers, runtime),
                mandate_reference=runtime.reference_prefix + uuid.UUID(operation_id).hex.upper(),
                granted_at=datetime.now(timezone.utc),
            )
            evidence = validate_prepared_mandate_documents(documents)
            encrypted_evidence, evidence_hash, _ = prepare_encrypted_evidence(
                operation_id, customer["dl_shopkundeid"], documents,
            )
            frozen = {
                "key": idempotency_key, "request": request, "runtime": asdict(runtime),
                "evidence_json": documents.evidence_json, "copy_base64": base64.b64encode(documents.copy_utf8).decode("ascii"),
                "evidence_record": encrypted_evidence, "evidence_record_hash": evidence_hash,
                "iban_ciphertext": encrypt_iban(request["iban"]),
                "initial_mandate_status": customer.get("dl_mandatsstatus", ""),
                "initial_shop_status": customer.get("dl_shopkonto_status", ""),
            }
            operation = {"id": operation_id, "phase": "reserved", "snapshot": encrypt_account_document(frozen)}
            process.update({"status": "mandat_reserviert", "mandate_operation": operation})
            process.pop("idempotency_key", None)
            _add_event(process, "mandatsvorgang_reserviert")
            customer, error = _confirmed_mandate_save(customer, process, {}, base_url, headers)
            if error:
                return error
        if not _reserved_mandate_valid(customer, frozen, evidence):
            return _error("Kontodaten oder Vorgang wurden parallel geändert. Der Antrag wurde nicht aktiviert.", 409)
        receipt = DataverseMandateEvidenceStore(base_url, headers).create_once(
            operation["id"], evidence["customer_id"], documents,
            frozen["evidence_record"], frozen["evidence_record_hash"],
        )
        receipt_data = _receipt_data(receipt, operation["id"], frozen["evidence_record_hash"])
        current, error = _load_customer(customer["dl_shopkundeid"], base_url, headers)
        if error:
            return error
        if not _same_operation(current, operation):
            return _error("Der Mandatsvorgang wurde parallel geändert.", 409)
        process = _process_state(current)
        if process["mandate_operation"].get("phase") == "committed":
            return _finish_mandate_application(current, runtime, base_url, headers)
        if not _reserved_mandate_valid(current, frozen, evidence):
            return _error("Der Kontovorgang wurde parallel gesperrt. Es wurde keine Nachricht versandt.", 409)
        operation = process["mandate_operation"]
        copy_status = "pending" if current.get("dl_email_verifiziert") is True else "awaiting_verification"
        operation.update({"phase": "committed", "receipt": receipt_data, "copy": {"status": copy_status, "attempts": 0}})
        process.update({"status": "beantragt", "manual_task": "", "mail_status": "ausstehend", "mail_kind": "mandate_copy"})
        _add_event(process, "lastschrift_beantragt")
        proof = _pending_mandate_proof(evidence)
        fields = {
            "dl_iban_encrypted": frozen["iban_ciphertext"], "dl_kontoinhaber": evidence["account_holder"],
            "dl_mandatsreferenz": evidence["mandate_reference"], "dl_mandatsdatum": proof["mandatsdatum"],
            "dl_mandatstyp": "RCUR", "dl_mandatsstatus": "beantragt", "dl_shopkonto_status": "beantragt",
            "dl_sepa_textversion": evidence["creditor"]["version"], "dl_sepa_mandat_json": json.dumps(proof, ensure_ascii=False),
        }
        current, error = _confirmed_mandate_save(current, process, fields, base_url, headers)
        if error:
            return error
        return _finish_mandate_application(current, runtime, base_url, headers)
    except MandateConfigurationError:
        return _blocked_mandate_response()
    except EvidenceStoreError:
        return _error("Der verschlüsselte Dataverse-Nachweis ist noch nicht sicher bestätigt. Bitte denselben Antrag erneut laden; es wurde keine Freigabe erteilt.", 503)
    except ConfigurationError:
        return _blocked_mandate_response()
    except (ValueError, KeyError, TypeError, AttributeError):
        return _error("Der geschützte Mandatsvorgang kann nicht sicher verarbeitet werden. Bitte die Eingaben prüfen oder den Dorfladen kontaktieren.", 503)


def _staff_mandate_record(customer, base_url="", headers=None, include_iban=False):
    headers = headers or {}
    process = _process_state(customer)
    operation = process.get("mandate_operation", {})
    stored_evidence = None
    frozen = None
    if operation.get("phase") == "committed":
        try:
            runtime = load_mandate_runtime_config()
            frozen, documents, evidence = _frozen_mandate(operation, runtime)
            if evidence["customer_id"] != customer["dl_shopkundeid"]:
                raise ValueError
            stored = DataverseMandateEvidenceStore(base_url, headers).read_verified(
                operation["id"], evidence["customer_id"], frozen["evidence_record"],
                frozen["evidence_record_hash"],
            )
            if stored.documents != documents or stored.evidence != evidence:
                raise ValueError
            stored_evidence = evidence
            mandate = _pending_mandate_proof(evidence)
            expected_customer_values = {
                "dl_mandatsreferenz": evidence["mandate_reference"],
                "dl_sepa_textversion": evidence["creditor"]["version"],
                "dl_iban_encrypted": frozen["iban_ciphertext"],
                "dl_kontoinhaber": evidence["account_holder"],
                "dl_mandatsdatum": mandate["mandatsdatum"],
                "dl_mandatstyp": "RCUR",
            }
            if any(customer.get(key) != value for key, value in expected_customer_values.items()):
                raise ValueError
            current_proof = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
            if not isinstance(current_proof, dict) or any(
                current_proof.get(key) != value
                for key, value in mandate.items() if key != "mandatsstatus"
            ):
                raise ValueError
        except (MandateConfigurationError, ConfigurationError, EvidenceStoreError, ValueError, KeyError, TypeError, AttributeError):
            logging.error("[shop-account] Dataverse mandate evidence could not be verified")
            return _error("Der Dataverse-Mandatsnachweis kann nicht sicher gelesen werden.", 503)
    else:
        try:
            mandate = json.loads(customer.get("dl_sepa_mandat_json") or "{}")
        except (TypeError, ValueError):
            logging.error("[shop-account] Invalid mandate proof data")
            return _error("Der Mandatsnachweis kann nicht sicher gelesen werden.", 503)
        if not isinstance(mandate, dict) or mandate.get("zustimmung_erfasst") is not True:
            return _error("Für dieses Konto ist kein dokumentierter Lastschriftantrag vorhanden.", 404)
    record = {
        "status": customer.get("dl_mandatsstatus") or "",
        "nachweis": {
            "status": "stored_dataverse_verified" if stored_evidence else "legacy_unverified",
            "copy_delivery": {"status": "not_documented"},
        },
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
    if stored_evidence:
        record["nachweis"].update({
            "copy_delivery": {"status": operation.get("copy", {}).get("status", "unknown")},
        })
    if include_iban:
        if stored_evidence:
            record["mandat"]["iban"] = stored_evidence["iban"]
        else:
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
    if ((customer.get("dl_mandatsstatus") or "").strip().lower() == "widerrufen"
            and _process_state(customer).get("mandate_operation", {}).get("phase") != "reserved"):
        return _response({"success": True, "status": "widerrufen", "idempotent": True})
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)
    process.update({"status": "widerrufen", "manual_task": "schapfl_sperren"})
    if process.get("mandate_operation", {}).get("phase") == "reserved":
        process["mandate_operation"]["phase"] = "cancelled"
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
                "mandate_copy_status": process.get("mandate_operation", {}).get("copy", {}).get("status", "not_documented"),
                "warning": _copy_warning(process),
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
        process.pop("mandate_operation", None)
        process.pop("idempotency_key", None)
        process.pop("mandate_retired_keys", None)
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
        if process.get("mandate_operation") and (
            body.get("mail_kind") == "mandate_copy" or customer.get("dl_shopkonto_status") == "beantragt"
        ):
            try:
                return _deliver_mandate_copy(
                    customer, load_mandate_runtime_config(), base_url, headers,
                    manual=True, checked=body.get("zustellung_geprueft") is True,
                )
            except (MandateConfigurationError, ConfigurationError, EvidenceStoreError, ValueError, KeyError, TypeError, AttributeError):
                return _error("Der geschützte Mandatskopienversand ist derzeit nicht sicher möglich.", 503)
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
        try:
            runtime = load_mandate_runtime_config()
            operation, _, _ = _verify_committed_mandate(customer, runtime, base_url, headers)
            if operation.get("copy", {}).get("status") != "accepted":
                return _error("Vor der Freigabe muss die Mandatskopie vom Mailanbieter angenommen worden sein.", 409)
        except (MandateConfigurationError, ConfigurationError, EvidenceStoreError, ValueError, KeyError, TypeError, AttributeError):
            return _blocked_mandate_response()
        reservation_error = _reserve_number(number, customer["dl_shopkundeid"], base_url, headers)
        if reservation_error:
            return reservation_error
        mandate["mandatsstatus"] = "aktiv"
        process.update({"status": "freigegeben", "mail_status": "ausstehend", "mail_kind": "account_decision", "manual_task": ""})
        _add_event(process, "lastschrift_personal_freigegeben")
        approved, error = _confirmed_mandate_save(customer, process, {
            "dl_mandatsstatus": "aktiv", "dl_shopkonto_status": "freigegeben",
            "dl_schapfl_kundennummer": number, "dl_sepa_mandat_json": json.dumps(mandate, ensure_ascii=False),
        }, base_url, headers)
        if error:
            return error
        mail_status = _send_decision_email(approved, "freigegeben", number)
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
            "mail_kind": "account_decision",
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


def _notification_preferences(customer):
    from shared.shop_outbox import OutboxError, notification_preferences
    try:
        return notification_preferences(customer)
    except OutboxError as exc:
        raise ValueError(str(exc)) from exc


def _save_notification_preferences(req, body, customer, base_url, headers):
    preferences = body.get("notification_preferences")
    if (
        not isinstance(preferences, dict)
        or set(preferences) != {"email", "push"}
        or any(type(value) is not bool for value in preferences.values())
        or not any(preferences.values())
    ):
        return _error("Bitte wählen Sie E-Mail, Push oder beides mit booleschen Werten.", 400)
    supplied_etag = req.headers.get("If-Match") or body.get("etag") or body.get("expected_etag")
    if supplied_etag and supplied_etag != customer.get("@odata.etag"):
        return _error("Das Konto wurde parallel geändert. Bitte laden Sie den aktuellen Stand neu.", 409)
    try:
        process = _process_state(customer)
    except ValueError as exc:
        return _error(str(exc), 503)
    process["notification_preferences"] = dict(preferences)
    error = _save_customer(customer, {
        "dl_shopkonto_prozess_json": json.dumps(process, ensure_ascii=False),
    }, base_url, headers)
    if error:
        return error
    saved, error = _load_customer(customer["dl_shopkundeid"], base_url, headers)
    if error:
        return error
    try:
        return _response({"success": True, "account": _public_account(saved)})
    except ValueError as exc:
        return _error(str(exc), 503)


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())

    scope = (req.params.get("scope") or "").strip().lower()
    if req.method == "GET" and scope == "config":
        public_token = get_token()
        if public_token:
            public_headers = _headers(public_token)
            _refresh_stored_sepa(_base_url(), public_headers)
        config = _mandate_config()
        if not public_token:
            evidence = mandate_evidence_status(config)
            evidence.update({
                "available": False, "status": "blocked",
                "blockers": ["dataverse_credentials_unavailable"],
            })
        else:
            evidence = _dataverse_evidence_status(config, _base_url(), public_headers)
        return _response({
            "success": True, "verfuegbar": all(config.values()) and evidence["available"],
            "mandat": config if all(config.values()) else None,
            "nachweis": evidence,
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
        view = _sepa_view()
        view["nachweis"] = _dataverse_evidence_status(_mandate_config(), base_url, headers)
        view["verfuegbar"] = view["verfuegbar"] and view["nachweis"]["available"]
        return _response({"success": True, **view})
    if req.method == "GET" and scope == "staff":
        return _staff_queue(base_url, headers)
    if req.method == "GET" and scope in ("mandate", "mandate_print"):
        customer_id = req.params.get("id") or ""
        customer, error = _load_customer(customer_id, base_url, headers)
        if error:
            return error
        return _staff_mandate_record(
            customer, base_url, headers, include_iban=scope == "mandate_print",
        )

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
            account = _public_account(
                customer, _dataverse_evidence_status(_mandate_config(), base_url, headers),
            )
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
    if action == "save_notification_preferences":
        return _save_notification_preferences(req, body, customer, base_url, headers)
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
