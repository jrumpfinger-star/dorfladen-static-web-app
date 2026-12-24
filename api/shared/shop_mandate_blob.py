"""Optional write-once SEPA evidence service; no account or delivery side effects.

The deployment owner supplies explicit approvals and a dedicated private Azure
Public Cloud container resource ID. Managed identity needs ARM container read
and narrowly scoped Blob create/read permissions. This service neither creates
infrastructure nor changes ACLs, retention, leases, policies or existing blobs.

Every write first reads the ARM container (2024-01-01) and verifies its exact
scope, private access, locked container-level WORM policy and approved retention.
Only one bounded BlockBlob Put with If-None-Match:* is permitted. SDK retries and
HTTP/body logging are disabled. The evidence and complete customer copy share
one immutable blob; delivery remains not_queued. An opaque, stable server UUID
identifies an operation, never an IBAN, IP, email, reference or browser key.

An uncertain write is NOT success. Reconciliation requires the same UUID and
byte-equivalent document snapshot; conflicting content is never overwritten.
Account integration must durably reserve the snapshot and operation before
creation, reconcile uncertain writes and track protected copy delivery
separately. This storage service does not perform those account operations.
"""

import json
import logging
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import requests
from azure.core import MatchConditions
from azure.core.exceptions import AzureError, ResourceExistsError, ResourceModifiedError
from azure.storage.blob import BlobClient, BlobType, ContentSettings

from shared.shop_mandate_evidence import validate_prepared_mandate_documents


_ARM_ORIGIN = "https://management.azure.com"
_ARM_SCOPE = _ARM_ORIGIN + "/.default"
_API_VERSION = "2024-01-01"
_MAX_BYTES = 1024 * 1024
# HttpLoggingPolicy is independent of the Blob SDK's logging_enable switch.
_PRIVATE_HTTP_LOGGER = logging.Logger(__name__ + ".private_http")
_PRIVATE_HTTP_LOGGER.disabled = True
_PRIVATE_HTTP_LOGGER.propagate = False
_APPROVALS = (
    "privacy_approval", "access_approval", "retention_approval", "trusted_ip_approval",
)
_RESOURCE_PATTERN = re.compile(
    r"^/subscriptions/([0-9a-fA-F-]{36})/resourceGroups/([A-Za-z0-9_.()-]{1,90})"
    r"/providers/Microsoft\.Storage/storageAccounts/([a-z0-9]{3,24})"
    r"/blobServices/default/containers/([a-z0-9-]{3,63})$"
)


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False).encode("utf-8")


class EvidenceStoreError(RuntimeError):
    def __init__(self, code, *, outcome="not_written"):
        super().__init__("Der geschützte Mandatsnachweis konnte nicht sicher gespeichert oder geprüft werden.")
        self.code = code
        self.outcome = outcome


@dataclass(frozen=True, repr=False)
class BlobEvidenceConfig:
    """Non-secret deployment approval record, not editable customer settings.

    Both minimum retention and its approved maximum are mandatory. Existing
    legal holds, version-level migration and protected append exceptions are
    rejected rather than assuming they satisfy the approved retention/access
    rules. Approval references must come from the responsible operators; this
    class validates configuration completeness, not juridical authorization.
    """

    container_resource_id: str
    retention_days: int
    approved_max_retention_days: int
    privacy_approval: str
    access_approval: str
    retention_approval: str
    trusted_ip_approval: str
    managed_identity_client_id: str = ""

    def __post_init__(self):
        resource = self.container_resource_id
        match = _RESOURCE_PATTERN.fullmatch(resource) if isinstance(resource, str) else None
        if not match:
            raise EvidenceStoreError("invalid_storage_scope")
        try:
            uuid.UUID(match[1])
            if not isinstance(self.managed_identity_client_id, str):
                raise ValueError
            if self.managed_identity_client_id:
                uuid.UUID(self.managed_identity_client_id)
        except (ValueError, TypeError, AttributeError):
            raise EvidenceStoreError("invalid_storage_scope") from None
        container = match[4]
        if container.startswith("-") or container.endswith("-") or "--" in container:
            raise EvidenceStoreError("invalid_storage_scope")
        if (
            type(self.retention_days) is not int or type(self.approved_max_retention_days) is not int
            or not 1 <= self.retention_days <= self.approved_max_retention_days <= 146000
        ):
            raise EvidenceStoreError("retention_approval_missing")
        for key in _APPROVALS:
            value = getattr(self, key)
            if not isinstance(value, str) or not value.strip():
                raise EvidenceStoreError(key + "_missing")

    @property
    def account_name(self):
        return _RESOURCE_PATTERN.fullmatch(self.container_resource_id)[3]

    @property
    def container_name(self):
        return _RESOURCE_PATTERN.fullmatch(self.container_resource_id)[4]

    @property
    def account_url(self):
        return f"https://{self.account_name}.blob.core.windows.net"


@dataclass(frozen=True)
class BlobEvidenceReceipt:
    evidence_id: str
    etag: str
    created_at: str
    retention_until: str
    policy_etag: str
    idempotent: bool
    copy_delivery_status: str = field(default="not_queued", init=False)


class BlobMandateEvidenceStore:
    def __init__(self, config, *, credential=None, arm_http=None, blob_factory=None, clock=None):
        if not isinstance(config, BlobEvidenceConfig):
            raise EvidenceStoreError("approved_configuration_missing")
        self._config = config
        if credential is None:
            from azure.identity import ManagedIdentityCredential

            credential = ManagedIdentityCredential(
                **({"client_id": config.managed_identity_client_id} if config.managed_identity_client_id else {})
            )
        self._credential = credential
        self._arm_http = arm_http if arm_http is not None else requests
        self._blob_factory = blob_factory if blob_factory is not None else BlobClient
        self._clock = clock if clock is not None else lambda: datetime.now(timezone.utc)

    def _verify_policy(self):
        try:
            token = self._credential.get_token(_ARM_SCOPE)
            if not isinstance(token.token, str) or not token.token:
                raise EvidenceStoreError("policy_verification_unavailable")
            response = self._arm_http.get(
                _ARM_ORIGIN + self._config.container_resource_id,
                params={"api-version": _API_VERSION},
                headers={"Authorization": "Bearer " + token.token},
                timeout=15, allow_redirects=False,
            )
            if response.status_code != 200:
                raise EvidenceStoreError("policy_verification_unavailable")
            container = response.json()
        except (AzureError, requests.RequestException, ValueError, TypeError, AttributeError):
            raise EvidenceStoreError("policy_verification_unavailable") from None
        if not isinstance(container, dict):
            raise EvidenceStoreError("invalid_policy_response")
        if (
            str(container.get("id", "")).casefold() != self._config.container_resource_id.casefold()
            or container.get("name") != self._config.container_name
            or str(container.get("type", "")).casefold() != "microsoft.storage/storageaccounts/blobservices/containers"
        ):
            raise EvidenceStoreError("storage_scope_mismatch")
        properties = container.get("properties")
        if not isinstance(properties, dict) or properties.get("publicAccess") != "None":
            raise EvidenceStoreError("container_not_verified_private")
        if properties.get("hasLegalHold") is not False:
            raise EvidenceStoreError("unapproved_legal_hold")
        versioning = properties.get("immutableStorageWithVersioning")
        if versioning is None:
            versioning = {}
        if (
            not isinstance(versioning, dict)
            or (versioning.get("enabled") is not None and versioning.get("enabled") is not False)
            or versioning.get("migrationState") not in (None, "None")
        ):
            raise EvidenceStoreError("container_level_policy_required")
        policy = properties.get("immutabilityPolicy")
        if properties.get("hasImmutabilityPolicy") is not True or not isinstance(policy, dict):
            raise EvidenceStoreError("immutable_policy_missing")
        rules = policy.get("properties")
        if not isinstance(rules, dict) or rules.get("state") != "Locked":
            raise EvidenceStoreError("immutable_policy_not_locked")
        days = rules.get("immutabilityPeriodSinceCreationInDays")
        if type(days) is not int or days < self._config.retention_days:
            raise EvidenceStoreError("immutable_policy_retention_short")
        if days > self._config.approved_max_retention_days:
            raise EvidenceStoreError("immutable_policy_retention_unapproved")
        if any(rules.get(key) is not None and rules.get(key) is not False
               for key in ("allowProtectedAppendWrites", "allowProtectedAppendWritesAll")):
            raise EvidenceStoreError("protected_append_not_allowed")
        etag = policy.get("etag")
        if not isinstance(etag, str) or not etag:
            raise EvidenceStoreError("invalid_policy_response")
        return {
            "resource_id": self._config.container_resource_id,
            "state": "Locked", "retention_days": days, "etag": etag,
        }

    def create_once(self, evidence_id, documents):
        """Create once, or reconcile identical content; never overwrite/delete.

        Call only with a durably reserved server operation UUID and frozen
        documents containing an independently verified source IP. Approval of a
        trusted-IP procedure is not a resolver and no request header is trusted
        by this service. A receipt proves storage only, not account activation
        or delivery. Unknown outcomes require explicit reconciliation.
        """
        return self._persist(evidence_id, documents, create=True)

    def verify_existing(self, evidence_id, documents):
        """Verify the exact retained snapshot without creating or changing it."""
        return self._persist(evidence_id, documents, create=False)

    def _persist(self, evidence_id, documents, *, create):
        try:
            parsed_id = uuid.UUID(evidence_id)
        except (ValueError, TypeError, AttributeError):
            raise EvidenceStoreError("invalid_evidence_id") from None
        if parsed_id.version != 4 or str(parsed_id) != evidence_id:
            raise EvidenceStoreError("invalid_evidence_id")
        try:
            evidence = validate_prepared_mandate_documents(documents)
            copy = documents.copy_utf8.decode("utf-8")
        except (ValueError, UnicodeError, TypeError, AttributeError):
            raise EvidenceStoreError("invalid_evidence_documents") from None
        intended = {
            "schema_version": 1, "evidence_id": evidence_id,
            "documents": {
                "evidence": evidence,
                "mandate_copy": {"content_type": documents.copy_content_type, "text": copy},
                "copy_delivery": {"status": "not_queued"},
            },
            "approvals": {key: getattr(self._config, key) for key in _APPROVALS},
        }
        try:
            intended_bytes = _canonical(intended)
        except (ValueError, TypeError):
            raise EvidenceStoreError("invalid_evidence_documents") from None
        policy = self._verify_policy()
        data = _canonical({**intended, "policy": policy})
        if len(data) > _MAX_BYTES:
            raise EvidenceStoreError("evidence_document_too_large")
        blob = self._blob_factory(
            account_url=self._config.account_url, container_name=self._config.container_name,
            blob_name=f"mandates/{evidence_id}.json", credential=self._credential,
            retry_total=0, max_single_put_size=_MAX_BYTES,
            logging_enable=False, logger=_PRIVATE_HTTP_LOGGER,
        )
        exists = not create
        uploaded_etag = None
        if create:
            try:
                result = blob.upload_blob(
                    data, blob_type=BlobType.BLOCKBLOB, overwrite=False, length=len(data),
                    content_settings=ContentSettings(
                        content_type="application/json; charset=utf-8", cache_control="no-store",
                    ),
                    logging_enable=False,
                )
                if not isinstance(result, dict):
                    raise EvidenceStoreError("evidence_write_unknown", outcome="unknown")
                uploaded_etag = result.get("etag")
            except (ResourceExistsError, ResourceModifiedError):
                exists = True
            except AzureError:
                raise EvidenceStoreError("evidence_write_unknown", outcome="unknown") from None
        try:
            properties = blob.get_blob_properties(logging_enable=False)
            created = properties.creation_time
            etag = properties.etag
            if (
                not isinstance(created, datetime) or created.utcoffset() is None
                or not isinstance(etag, str) or not etag
                or properties.blob_type != BlobType.BLOCKBLOB
                or type(properties.size) is not int or not 0 < properties.size <= _MAX_BYTES
            ):
                raise EvidenceStoreError("stored_evidence_unverified", outcome="unknown")
            now = self._clock()
            until = created + timedelta(days=policy["retention_days"])
            if created > now + timedelta(minutes=5) or until <= now:
                raise EvidenceStoreError("stored_evidence_retention_expired", outcome="unknown")
            if exists:
                stored = blob.download_blob(
                    length=_MAX_BYTES + 1, etag=etag, match_condition=MatchConditions.IfNotModified,
                    logging_enable=False,
                ).readall()
                existing = json.loads(stored)
                if not isinstance(existing, dict):
                    raise EvidenceStoreError("evidence_content_conflict")
                original_policy = existing.get("policy")
                if (
                    not isinstance(original_policy, dict)
                    or original_policy.get("resource_id") != self._config.container_resource_id
                    or original_policy.get("state") != "Locked"
                    or set(existing) != set(intended) | {"policy"}
                    or _canonical({key: value for key, value in existing.items() if key != "policy"}) != intended_bytes
                ):
                    raise EvidenceStoreError("evidence_content_conflict")
            elif not uploaded_etag or etag != uploaded_etag or properties.size != len(data):
                raise EvidenceStoreError("stored_evidence_unverified", outcome="unknown")
        except (AzureError, ValueError, UnicodeError, AttributeError, TypeError, OverflowError):
            raise EvidenceStoreError("evidence_reconciliation_unknown", outcome="unknown") from None
        return BlobEvidenceReceipt(
            evidence_id=evidence_id, etag=etag, created_at=created.isoformat(),
            retention_until=until.isoformat(), policy_etag=policy["etag"], idempotent=exists,
        )
