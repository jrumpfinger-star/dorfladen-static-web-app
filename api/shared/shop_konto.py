"""Shared customer-token and bank-data security helpers for the shop."""

import json
import os
import re

import jwt


class ConfigurationError(RuntimeError):
    """A required account-security setting is missing or invalid."""


def _jwt_secret():
    secret = os.environ.get("SHOP_JWT_SECRET", "").strip()
    if len(secret.encode("utf-8")) < 32:
        return None
    return secret


def customer_token_secret_configured():
    return bool(_jwt_secret())


def encode_customer_token(payload):
    secret = _jwt_secret()
    if not secret:
        raise ConfigurationError("SHOP_JWT_SECRET is missing or too short")
    return jwt.encode(payload, secret, algorithm="HS256")


def decode_customer_token(token):
    secret = _jwt_secret()
    if not secret or not token:
        return None
    try:
        return jwt.decode(token, secret, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        return None


def _iban_cipher():
    key = os.environ.get("IBAN_ENCRYPTION_KEY", "").strip()
    if not key:
        raise ConfigurationError("IBAN_ENCRYPTION_KEY is not configured")
    try:
        from cryptography.fernet import Fernet
        return Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise ConfigurationError("IBAN_ENCRYPTION_KEY is invalid") from exc


def encrypt_iban(iban):
    clean = "".join((iban or "").split()).upper()
    if not clean:
        return ""
    token = _iban_cipher().encrypt(clean.encode("ascii")).decode("ascii")
    return "ENC2:" + token


def decrypt_iban(value):
    if not value:
        return ""
    if not value.startswith("ENC2:"):
        raise ValueError("IBAN is not stored with the supported encryption format")
    from cryptography.fernet import InvalidToken
    try:
        return _iban_cipher().decrypt(value[5:].encode("ascii")).decode("ascii")
    except ConfigurationError:
        raise
    except (InvalidToken, ValueError) as exc:
        raise ValueError("Encrypted IBAN could not be decrypted") from exc


def encrypt_account_document(value):
    """Freeze a private workflow snapshot using the existing account key."""
    if not isinstance(value, dict):
        raise ValueError("Invalid private account document")
    try:
        data = json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False).encode("utf-8")
    except (ValueError, TypeError):
        raise ValueError("Invalid private account document") from None
    if len(data) > 65536:
        raise ValueError("Private account document is too large")
    return "ENCDOC1:" + _iban_cipher().encrypt(data).decode("ascii")


def decrypt_account_document(value):
    """Read an encrypted snapshot without including its contents in errors."""
    from cryptography.fernet import InvalidToken

    if not isinstance(value, str) or not value.startswith("ENCDOC1:") or len(value) > 90000:
        raise ValueError("Invalid private account document")
    try:
        data = _iban_cipher().decrypt(value[8:].encode("ascii"))
        if len(data) > 65536:
            raise ValueError
        document = json.loads(data.decode("utf-8"))
        if not isinstance(document, dict):
            raise ValueError
        json.dumps(document, allow_nan=False)
    except (InvalidToken, UnicodeError, ValueError, TypeError):
        raise ValueError("Private account document could not be decrypted") from None
    return document


def mask_iban(iban):
    clean = "".join((iban or "").split())
    if not clean:
        return ""
    if len(clean) < 8:
        return "****"
    return clean[:4] + " **** **** " + clean[-4:]


WORKFLOW_COLUMNS = (
    "dl_konto_status", "dl_shopkonto_status", "dl_schapfl_kundennummer",
    "dl_shopkonto_prozess_json", "dl_sepa_textversion",
)


def _drop_workflow_columns(select):
    return ",".join(
        column for column in str(select).split(",")
        if column.strip() not in WORKFLOW_COLUMNS
    )


def get_customer_records(http, url, headers, params=None, timeout=30):
    """GET customer data; tolerate a Dataverse schema without the account-workflow columns.

    Until the additive schema migration has run, requesting the new columns makes
    Dataverse answer 400 "Could not find a property". Retrying without them keeps
    login, profile and favourites working; the missing values default to the
    legacy behaviour and shopping stays gated because no approval can exist yet.
    """
    import re

    def fetch(target, query):
        options = {"headers": headers, "timeout": timeout}
        if query is not None:
            options["params"] = query
        return http.get(target, **options)

    response = fetch(url, params)
    text = response.text if isinstance(getattr(response, "text", None), str) else ""
    if response.status_code != 400 or "Could not find a property" not in text:
        return response
    if params is not None and "$select" in params:
        return fetch(url, {**params, "$select": _drop_workflow_columns(params["$select"])})
    stripped = re.sub(
        r"(\$select=)([^&]*)",
        lambda match: match.group(1) + _drop_workflow_columns(match.group(2)),
        url,
    )
    return fetch(stripped, params) if stripped != url else response


def account_can_login(customer):
    if customer.get("dl_aktiv") is False:
        return False
    status = (customer.get("dl_konto_status") or "aktiv").strip().lower()
    return status == "aktiv"


def account_can_shop(customer):
    return (
        account_can_login(customer)
        and customer.get("dl_email_verifiziert") is True
        and (customer.get("dl_shopkonto_status") or "").strip().lower() == "freigegeben"
        and (customer.get("dl_mandatsstatus") or "").strip().lower() == "aktiv"
        and bool((customer.get("dl_schapfl_kundennummer") or "").strip())
    )


def validate_iban(iban):
    value = "".join(str(iban or "").split()).upper()
    if len(value) < 15 or len(value) > 34 or not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]+", value):
        return False
    rearranged = value[4:] + value[:4]
    numeric = "".join(
        character if character.isdigit() else str(ord(character) - 55)
        for character in rearranged
    )
    return int(numeric) % 97 == 1
