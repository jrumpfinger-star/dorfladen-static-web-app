"""SEPA runtime gate and sensitive, storage-independent document preparation.

The Dataverse evidence row is encrypted, create-only in the application, and
verified by a fresh read before account commit/delivery. Dataverse administrators
can still change or delete rows; this is not WORM. The staff-saved SEPA
configuration is the operator approval; optional SHOP_SEPA_* settings can pin
values or name a strictly checked ingress header. Without such a header the
platform-reported X-Forwarded-For address is recorded, which is not proof of an
overwritten origin.

The preparation function performs no I/O and does not authorize, persist or
deliver anything. Its result is encrypted before persistence and never appears
in plaintext in logs or the order-message outbox.
"""

import ipaddress
import json
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone

from shared.shop_konto import validate_iban


class MandateConfigurationError(ValueError):
    pass


DERIVED_APPROVAL = "gespeicherte_sepa_konfiguration"
DEFAULT_REFERENCE_PREFIX = "DL"
DEFAULT_IP_HEADER = "X-Forwarded-For"


@dataclass(frozen=True, repr=False)
class MandateRuntimeConfig:
    reference_prefix: str
    reference_approval: str
    copy_mail_approval: str
    copy_mail_configuration: str
    trusted_ip_header: str
    ingress_approval: str
    approved_text_version: str
    approved_creditor_id: str
    lenient_ip: bool = False


def load_mandate_runtime_config(stored_config=None):
    """Load the mandate runtime gate; no network.

    The staff-saved SEPA configuration is the operator approval: its version and
    creditor ID are the approved ones, the reference prefix defaults to "DL" and
    the source address comes from X-Forwarded-For. An explicitly set SHOP_SEPA_*
    variable always wins, so it can still pin a value or a strict ingress header.
    """
    from shared.shop_konto import ConfigurationError, encrypt_account_document

    stored = stored_config if isinstance(stored_config, dict) else {}
    names = {
        "reference_prefix": ("SHOP_SEPA_REFERENCE_PREFIX", DEFAULT_REFERENCE_PREFIX),
        "reference_approval": ("SHOP_SEPA_REFERENCE_APPROVAL", DERIVED_APPROVAL),
        "copy_mail_approval": ("SHOP_SEPA_COPY_MAIL_APPROVAL", DERIVED_APPROVAL),
        "copy_mail_configuration": ("SHOP_SEPA_COPY_MAIL_CONFIGURATION", DERIVED_APPROVAL),
        "trusted_ip_header": ("SHOP_SEPA_TRUSTED_IP_HEADER", DEFAULT_IP_HEADER),
        "ingress_approval": ("SHOP_SEPA_INGRESS_APPROVAL", DERIVED_APPROVAL),
        "approved_text_version": ("SHOP_SEPA_APPROVED_TEXT_VERSION", str(stored.get("version") or "").strip()),
        "approved_creditor_id": ("SHOP_SEPA_APPROVED_CREDITOR_ID", str(stored.get("creditor_id") or "").strip()),
    }
    try:
        values = {key: os.environ.get(name, "").strip() or fallback for key, (name, fallback) in names.items()}
        if not all(values.values()):
            raise ValueError
        if not re.fullmatch(r"[A-Z0-9]{1,3}", values["reference_prefix"]):
            raise ValueError
        if not re.fullmatch(r"[A-Za-z][A-Za-z0-9-]{0,80}", values["trusted_ip_header"]):
            raise ValueError
        lenient = not os.environ.get("SHOP_SEPA_TRUSTED_IP_HEADER", "").strip()
        config = MandateRuntimeConfig(**values, lenient_ip=lenient)
        encrypt_account_document({"purpose": "mandate_configuration_check"})
        return config
    except (ValueError, TypeError, ConfigurationError):
        raise MandateConfigurationError("Die freigegebene Mandatskonfiguration ist unvollständig.") from None


def mandate_evidence_status(mandate_config=None):
    """Public, non-sensitive capability; this is not a storage attestation."""
    try:
        runtime = load_mandate_runtime_config(mandate_config)
        if mandate_config is not None and (
            mandate_config.get("version") != runtime.approved_text_version
            or mandate_config.get("creditor_id") != runtime.approved_creditor_id
        ):
            raise MandateConfigurationError
        available = True
    except MandateConfigurationError:
        available = False
    return {
        "available": available,
        "scope": "new_grants_and_activation",
        "status": "configured_dataverse_schema_verification_required" if available else "blocked",
        "storage_backend": "dataverse_encrypted_create_only",
        "runtime_schema_verification": "required_per_write",
        "blockers": [] if available else ["approved_runtime_configuration_missing"],
        "copy_delivery": {"status": "not_queued", "reason": "evidence_not_persisted"},
    }


def verified_ingress_ip(headers, runtime):
    """Read the configured platform header; without explicit configuration the
    last X-Forwarded-For entry is used and a port is removed."""
    value = headers.get(runtime.trusted_ip_header, "")
    try:
        if not isinstance(value, str) or "%" in value:
            raise ValueError
        if runtime.lenient_ip:
            value = value.split(",")[-1].strip()
            bracketed = re.fullmatch(r"\[([0-9A-Fa-f:.]+)\](?::[0-9]{1,5})?", value)
            with_port = re.fullmatch(r"([0-9.]+):[0-9]{1,5}", value)
            if bracketed or with_port:
                value = (bracketed or with_port).group(1)
        elif value != value.strip():
            raise ValueError
        return str(ipaddress.ip_address(value))
    except ValueError:
        raise ValueError("Die freigegebene Quelladressenerfassung ist nicht verfügbar.") from None


@dataclass(frozen=True)
class PreparedMandateDocuments:
    evidence_json: str = field(repr=False)
    copy_utf8: bytes = field(repr=False)
    copy_content_type: str = field(default="text/plain; charset=utf-8", init=False)
    evidence_status: str = field(default="prepared_not_persisted", init=False)
    copy_delivery_status: str = field(default="not_queued", init=False)


def _required(mapping, key):
    if not isinstance(mapping, dict):
        raise ValueError("Die Mandatsdaten sind unvollständig.")
    value = mapping.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Die Mandatsdaten sind unvollständig.")
    return value


def prepare_mandate_documents(
    *, config, customer, account_holder, iban, source_ip, mandate_reference, granted_at
):
    """Prepare a complete evidence snapshot and matching saveable UTF-8 copy.

    The trusted account entry point must establish source-IP provenance independently;
    a syntactically valid IP or X-Forwarded-For header is not such proof. The
    server must supply granted_at and mandate_reference, not the browser.
    No unapproved IP address is included in the customer copy.
    """
    creditor = {key: _required(config, key) for key in (
        "creditor_id", "creditor_name", "creditor_address", "version", "text"
    )}
    debtor = {key: _required(customer, key) for key in (
        "dl_shopkundeid", "dl_vorname", "dl_nachname", "dl_strasse",
        "dl_plz", "dl_ort", "dl_email",
    )}
    if not isinstance(account_holder, str) or not account_holder.strip():
        raise ValueError("Der Kontoinhaber fehlt.")
    if not isinstance(mandate_reference, str) or not re.fullmatch(r"[A-Za-z0-9-]{1,35}", mandate_reference):
        raise ValueError("Die Mandatsreferenz ist ungültig.")
    clean_iban = "".join(str(iban or "").split()).upper()
    if not validate_iban(clean_iban):
        raise ValueError("Die Bankverbindung ist ungültig.")
    try:
        if not isinstance(source_ip, str) or "%" in source_ip:
            raise ValueError
        clean_ip = str(ipaddress.ip_address(source_ip))
    except ValueError:
        raise ValueError("Die verlässliche Quelladresse fehlt oder ist ungültig.") from None
    if not isinstance(granted_at, datetime) or granted_at.utcoffset() is None:
        raise ValueError("Ein eindeutiger Erteilungszeitpunkt ist erforderlich.")
    timestamp = granted_at.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    evidence = {
        "schema_version": 1,
        "customer_id": debtor["dl_shopkundeid"],
        "creditor": creditor,
        "debtor": {
            "first_name": debtor["dl_vorname"], "last_name": debtor["dl_nachname"],
            "street": debtor["dl_strasse"], "postal_code": debtor["dl_plz"],
            "city": debtor["dl_ort"], "email": debtor["dl_email"],
        },
        "account_holder": account_holder,
        "iban": clean_iban,
        "source_ip": clean_ip,
        "mandate_reference": mandate_reference,
        "mandate_type": "RCUR",
        "consent": {"accepted": True, "method": "online", "granted_at": timestamp},
    }
    copy = "\n".join((
        "SEPA-Lastschriftmandat – Mandatskopie",
        f"Mandatsreferenz: {mandate_reference}",
        f"Gläubiger-ID: {creditor['creditor_id']}",
        f"Zahlungsempfänger: {creditor['creditor_name']}",
        f"Anschrift Zahlungsempfänger: {creditor['creditor_address']}",
        f"Zahlungspflichtiger: {debtor['dl_vorname']} {debtor['dl_nachname']}",
        f"Anschrift: {debtor['dl_strasse']}, {debtor['dl_plz']} {debtor['dl_ort']}",
        f"E-Mail: {debtor['dl_email']}",
        f"Kontoinhaber: {account_holder}",
        f"IBAN: {clean_iban}",
        "Mandatstyp: RCUR",
        f"Erteilt am (UTC): {timestamp}",
        "Zustimmung: online bestätigt",
        f"Textversion: {creditor['version']}",
        "",
        creditor["text"],
        "",
    ))
    return PreparedMandateDocuments(
        evidence_json=json.dumps(evidence, ensure_ascii=False, sort_keys=True),
        copy_utf8=copy.encode("utf-8"),
    )


def validate_prepared_mandate_documents(documents):
    """Revalidate completeness and the exact matching copy before persistence."""
    if not isinstance(documents, PreparedMandateDocuments):
        raise ValueError("Die vorbereiteten Mandatsdaten sind ungültig.")
    try:
        evidence = json.loads(documents.evidence_json)
        debtor = evidence["debtor"]
        consent = evidence["consent"]
        if consent["accepted"] is not True or consent["method"] != "online":
            raise ValueError
        prepared = prepare_mandate_documents(
            config=evidence["creditor"],
            customer={
                "dl_shopkundeid": evidence["customer_id"],
                "dl_vorname": debtor["first_name"], "dl_nachname": debtor["last_name"],
                "dl_strasse": debtor["street"], "dl_plz": debtor["postal_code"],
                "dl_ort": debtor["city"], "dl_email": debtor["email"],
            },
            account_holder=evidence["account_holder"], iban=evidence["iban"],
            source_ip=evidence["source_ip"], mandate_reference=evidence["mandate_reference"],
            granted_at=datetime.fromisoformat(consent["granted_at"].replace("Z", "+00:00")),
        )
        if prepared.evidence_json != documents.evidence_json or prepared.copy_utf8 != documents.copy_utf8:
            raise ValueError
    except (ValueError, KeyError, TypeError, AttributeError):
        raise ValueError("Die vorbereiteten Mandatsdaten sind ungültig.") from None
    return evidence
