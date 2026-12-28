"""Create-only encrypted mandate evidence in the existing Dataverse service."""

import base64
import hashlib
import json
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

import requests

from shared.shop_mandate_evidence import validate_prepared_mandate_documents


ENTITY_LOGICAL_NAME = "dl_shopmandatnachweis"
ENTITY_SET_NAME = "dl_shopmandatnachweises"
ALTERNATE_KEY = "dl_evidenceid"
REQUIRED_ATTRIBUTES = {
    "dl_name", "dl_evidenceid", "dl_customerid", "dl_payloadsha256", "dl_payloadencrypted",
}


class MandateEvidenceStoreError(RuntimeError):
    def __init__(self, code, *, outcome="not_written"):
        super().__init__("Der Mandatsnachweis konnte in Dataverse nicht sicher gespeichert oder geprüft werden.")
        self.code = code
        self.outcome = outcome


@dataclass(frozen=True)
class DataverseEvidenceReceipt:
    evidence_id: str
    etag: str
    created_at: str
    payload_hash: str
    idempotent: bool


@dataclass(frozen=True)
class StoredMandateEvidence:
    receipt: DataverseEvidenceReceipt
    documents: object
    evidence: dict


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(",", ":")).encode("utf-8")


def prepare_encrypted_evidence(evidence_id, customer_id, documents):
    evidence_id = str(uuid.UUID(evidence_id))
    customer_id = str(uuid.UUID(customer_id))
    evidence = validate_prepared_mandate_documents(documents)
    envelope = {
        "schema_version": 1,
        "evidence_id": evidence_id,
        "customer_id": customer_id,
        "evidence_json": documents.evidence_json,
        "copy_base64": base64.b64encode(documents.copy_utf8).decode("ascii"),
    }
    fingerprint = hashlib.sha256(_canonical(envelope)).hexdigest()
    from shared.shop_konto import encrypt_account_document

    return encrypt_account_document(envelope), fingerprint, evidence


def validate_encrypted_evidence(evidence_id, customer_id, documents, encrypted_payload, payload_hash):
    try:
        evidence_id = str(uuid.UUID(evidence_id))
        customer_id = str(uuid.UUID(customer_id))
        documents_evidence = validate_prepared_mandate_documents(documents)
        from shared.shop_konto import decrypt_account_document

        envelope = decrypt_account_document(encrypted_payload)
        expected = {
            "schema_version": 1,
            "evidence_id": evidence_id,
            "customer_id": customer_id,
            "evidence_json": documents.evidence_json,
            "copy_base64": base64.b64encode(documents.copy_utf8).decode("ascii"),
        }
        return (
            envelope == expected
            and documents_evidence.get("customer_id") == customer_id
            and hashlib.sha256(_canonical(envelope)).hexdigest() == payload_hash
        )
    except (ValueError, TypeError, KeyError, AttributeError):
        return False


class DataverseMandateEvidenceStore:
    def __init__(self, base_url, headers, *, http=None):
        self._base_url = base_url.rstrip("/")
        self._headers = dict(headers)
        self._http = http if http is not None else requests

    def _metadata(self):
        url = f"{self._base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{ENTITY_LOGICAL_NAME}')"
        try:
            response = self._http.get(
                url, headers=self._headers,
                params={
                    "$select": "LogicalName,EntitySetName,IsOptimisticConcurrencyEnabled,IsAuditEnabled",
                    "$expand": "Keys($select=KeyAttributes,EntityKeyIndexStatus),Attributes($select=LogicalName)",
                },
                timeout=30,
            )
        except requests.RequestException:
            raise MandateEvidenceStoreError("schema_unavailable") from None
        if response.status_code != 200:
            raise MandateEvidenceStoreError("schema_unavailable")
        try:
            metadata = response.json()
        except (ValueError, TypeError):
            raise MandateEvidenceStoreError("schema_invalid") from None
        if not isinstance(metadata, dict):
            raise MandateEvidenceStoreError("schema_invalid")
        return metadata

    def readiness(self):
        try:
            self.check_ready()
        except MandateEvidenceStoreError as exc:
            return {"status": "not_ready", "reason": exc.code}
        return {"status": "ready", "entity": ENTITY_LOGICAL_NAME}

    def check_ready(self):
        metadata = self._metadata()
        audit = metadata.get("IsAuditEnabled")
        audit_enabled = audit is True or (isinstance(audit, dict) and audit.get("Value") is True)
        keys = metadata.get("Keys")
        attributes = metadata.get("Attributes")
        key_ready = isinstance(keys, list) and any(
            isinstance(key, dict)
            and [str(value).lower() for value in key.get("KeyAttributes", [])] == [ALTERNATE_KEY]
            and key.get("EntityKeyIndexStatus") in (2, "Active")
            for key in keys
        )
        attrs_ready = isinstance(attributes, list) and REQUIRED_ATTRIBUTES.issubset({
            str(attribute.get("LogicalName", "")).lower()
            for attribute in attributes if isinstance(attribute, dict)
        })
        if (
            metadata.get("LogicalName") != ENTITY_LOGICAL_NAME
            or metadata.get("EntitySetName") != ENTITY_SET_NAME
            or metadata.get("IsOptimisticConcurrencyEnabled") is not True
            or not audit_enabled or not key_ready or not attrs_ready
        ):
            raise MandateEvidenceStoreError("schema_not_ready")
        return True

    def _record_url(self, evidence_id):
        return (
            f"{self._base_url}/api/data/v9.2/{ENTITY_SET_NAME}"
            f"({ALTERNATE_KEY}='{evidence_id}')"
        )

    def _read_record(self, evidence_id):
        try:
            response = self._http.get(
                self._record_url(evidence_id), headers=self._headers,
                params={"$select": "dl_evidenceid,dl_customerid,dl_payloadsha256,dl_payloadencrypted,createdon"},
                timeout=30,
            )
        except requests.RequestException:
            raise MandateEvidenceStoreError("read_unknown", outcome="unknown") from None
        if response.status_code == 404:
            return None
        if response.status_code != 200:
            raise MandateEvidenceStoreError("read_unknown", outcome="unknown")
        try:
            record = response.json()
        except (ValueError, TypeError):
            raise MandateEvidenceStoreError("record_invalid", outcome="unknown") from None
        if not isinstance(record, dict):
            raise MandateEvidenceStoreError("record_invalid", outcome="unknown")
        return record

    def _verify_record(self, record, evidence_id, customer_id, expected_encrypted, expected_hash):
        if (
            record.get("dl_evidenceid") != evidence_id
            or record.get("dl_customerid") != customer_id
            or record.get("dl_payloadsha256") != expected_hash
            or record.get("dl_payloadencrypted") != expected_encrypted
            or not isinstance(record.get("@odata.etag"), str)
        ):
            raise MandateEvidenceStoreError("evidence_conflict", outcome="unknown")
        created_at = record.get("createdon")
        try:
            created = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
            if created.utcoffset() is None:
                raise ValueError
            from shared.shop_konto import decrypt_account_document

            envelope = decrypt_account_document(record["dl_payloadencrypted"])
            if (
                envelope.get("schema_version") != 1
                or envelope.get("evidence_id") != evidence_id
                or envelope.get("customer_id") != customer_id
                or not isinstance(envelope.get("evidence_json"), str)
                or not isinstance(envelope.get("copy_base64"), str)
                or hashlib.sha256(_canonical(envelope)).hexdigest() != expected_hash
            ):
                raise ValueError
            raw_copy = base64.b64decode(envelope["copy_base64"], validate=True)
            from shared.shop_mandate_evidence import PreparedMandateDocuments

            documents = PreparedMandateDocuments(envelope["evidence_json"], raw_copy)
            evidence = validate_prepared_mandate_documents(documents)
            if evidence.get("customer_id") != customer_id:
                raise ValueError
        except (ValueError, TypeError, KeyError, AttributeError):
            raise MandateEvidenceStoreError("evidence_invalid", outcome="unknown") from None
        receipt = DataverseEvidenceReceipt(
            evidence_id=evidence_id, etag=record["@odata.etag"],
            created_at=created.isoformat(), payload_hash=expected_hash,
            idempotent=True,
        )
        return StoredMandateEvidence(receipt, documents, evidence)

    def read_verified(self, evidence_id, customer_id, expected_encrypted, expected_hash):
        self.check_ready()
        try:
            evidence_id = str(uuid.UUID(evidence_id))
            customer_id = str(uuid.UUID(customer_id))
        except (ValueError, TypeError, AttributeError):
            raise MandateEvidenceStoreError("invalid_evidence_id") from None
        record = self._read_record(evidence_id)
        if record is None:
            raise MandateEvidenceStoreError("evidence_missing", outcome="unknown")
        return self._verify_record(record, evidence_id, customer_id, expected_encrypted, expected_hash)

    def create_once(self, evidence_id, customer_id, documents, encrypted_payload, payload_hash):
        self.check_ready()
        try:
            evidence_id = str(uuid.UUID(evidence_id))
            customer_id = str(uuid.UUID(customer_id))
        except (ValueError, TypeError, AttributeError):
            raise MandateEvidenceStoreError("invalid_evidence_id") from None
        _, computed_hash, _ = prepare_encrypted_evidence(evidence_id, customer_id, documents)
        if computed_hash != payload_hash or not validate_encrypted_evidence(
            evidence_id, customer_id, documents, encrypted_payload, payload_hash,
        ):
            raise MandateEvidenceStoreError("evidence_request_mismatch")
        body = {
            "dl_name": evidence_id,
            "dl_evidenceid": evidence_id,
            "dl_customerid": customer_id,
            "dl_payloadsha256": payload_hash,
            "dl_payloadencrypted": encrypted_payload,
        }
        created = False
        write_unknown = False
        write_status = None
        try:
            response = self._http.post(
                f"{self._base_url}/api/data/v9.2/{ENTITY_SET_NAME}",
                headers={**self._headers, "Prefer": "return=minimal"},
                json=body, timeout=30,
            )
            if response.status_code in (200, 201, 204):
                created = True
            else:
                write_status = response.status_code
        except requests.RequestException:
            write_unknown = True
        record = self._read_record(evidence_id)
        if record is None:
            if write_unknown or write_status == 409 or (write_status is not None and write_status >= 500):
                raise MandateEvidenceStoreError("evidence_write_unknown", outcome="unknown")
            if write_status is not None:
                raise MandateEvidenceStoreError("evidence_write_failed")
            raise MandateEvidenceStoreError("evidence_readback_missing", outcome="unknown")
        verified = self._verify_record(record, evidence_id, customer_id, encrypted_payload, payload_hash)
        return DataverseEvidenceReceipt(
            evidence_id=verified.receipt.evidence_id,
            etag=verified.receipt.etag,
            created_at=verified.receipt.created_at,
            payload_hash=verified.receipt.payload_hash,
            idempotent=not created,
        )

    def verify_existing(self, evidence_id, customer_id, documents, encrypted_payload, payload_hash):
        _, computed_hash, _ = prepare_encrypted_evidence(evidence_id, customer_id, documents)
        if computed_hash != payload_hash or not validate_encrypted_evidence(
            evidence_id, customer_id, documents, encrypted_payload, payload_hash,
        ):
            raise MandateEvidenceStoreError("evidence_request_mismatch")
        return self.read_verified(evidence_id, customer_id, encrypted_payload, payload_hash).receipt
