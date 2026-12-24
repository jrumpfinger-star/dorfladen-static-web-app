import json
import sys
import time
import traceback
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import requests
from azure.core.credentials import AccessToken
from azure.core.exceptions import ResourceExistsError, ServiceRequestError
from azure.core.pipeline.transport import HttpResponse, HttpTransport
from azure.storage.blob import BlobClient, BlobType
from requests.structures import CaseInsensitiveDict

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))

from shared.shop_mandate_blob import BlobEvidenceConfig, BlobMandateEvidenceStore, EvidenceStoreError
from shared.shop_mandate_evidence import PreparedMandateDocuments, prepare_mandate_documents


RESOURCE_ID = (
    "/subscriptions/11111111-1111-4111-8111-111111111111/resourceGroups/rg-fixture"
    "/providers/Microsoft.Storage/storageAccounts/sepafixture"
    "/blobServices/default/containers/mandate-evidence"
)
EVIDENCE_ID = "22222222-2222-4222-8222-222222222222"
NOW = datetime(2026, 12, 24, 17, 0, tzinfo=timezone.utc)
PII_ERROR = "DE89370400440532013000 192.0.2.17 provider error"


def fixture_documents(account_holder="Anna Fixture"):
    return prepare_mandate_documents(
        config={
            "creditor_id": "DE98ZZZ09999999999", "creditor_name": "Fixture Laden",
            "creditor_address": "Ladenstraße 1, 12345 Fixture",
            "version": "fixture-v1", "text": "  Freigegebener Fixture-Text.\nZweite Zeile.\n",
        },
        customer={
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "dl_vorname": "Anna", "dl_nachname": "Fixture", "dl_strasse": "Fixture 9",
            "dl_plz": "00001", "dl_ort": "Fixture", "dl_email": "anna@example.invalid",
        },
        account_holder=account_holder, iban="DE89370400440532013000",
        source_ip="192.0.2.17", mandate_reference="DL-2026-TEST-0001", granted_at=NOW,
    )


def fixture_config():
    return BlobEvidenceConfig(
        container_resource_id=RESOURCE_ID, retention_days=365, approved_max_retention_days=400,
        privacy_approval="fixture-privacy-v1", access_approval="fixture-access-v1",
        retention_approval="fixture-retention-v1", trusted_ip_approval="fixture-trusted-ingress-v1",
    )


def fixture_policy():
    return {
        "id": RESOURCE_ID, "name": "mandate-evidence",
        "type": "Microsoft.Storage/storageAccounts/blobServices/containers",
        "properties": {
            "publicAccess": "None", "hasLegalHold": False, "hasImmutabilityPolicy": True,
            "immutabilityPolicy": {
                "etag": '"locked-policy-v1"',
                "properties": {"state": "Locked", "immutabilityPeriodSinceCreationInDays": 365},
            },
        },
    }


class MemoryBlob:
    def __init__(self, events):
        self.data = None
        self.events = events
        self.creation_time = NOW
        self.write_failure = None
        self.properties_failure = None
        self.etag = '"blob-etag-v1"'
        self.uploads = []

    def upload_blob(self, data, **kwargs):
        self.events.append("upload")
        self.uploads.append(kwargs)
        if self.write_failure:
            raise self.write_failure
        if self.data is not None:
            raise ResourceExistsError(PII_ERROR)
        self.data = data
        return {"etag": self.etag}

    def get_blob_properties(self, **kwargs):
        self.events.append("properties")
        if self.properties_failure:
            raise self.properties_failure
        return SimpleNamespace(
            creation_time=self.creation_time, etag=self.etag,
            size=len(self.data), blob_type=BlobType.BLOCKBLOB,
        )

    def download_blob(self, **kwargs):
        self.events.append("read")
        return SimpleNamespace(readall=lambda: self.data)


class BlobEvidenceStoreTests(unittest.TestCase):
    def setUp(self):
        self.no_network = patch("requests.sessions.Session.request", side_effect=AssertionError("Live HTTP forbidden"))
        self.no_network.start()
        self.addCleanup(self.no_network.stop)
        self.events = []
        self.policy = fixture_policy()
        self.credential = Mock(spec=["get_token"])
        self.credential.get_token.return_value = AccessToken("fixture-managed-identity", int(time.time()) + 3600)
        self.arm = Mock()
        self.arm.get.side_effect = self.arm_get
        self.blob = MemoryBlob(self.events)
        self.factory = Mock(return_value=self.blob)
        self.store = BlobMandateEvidenceStore(
            fixture_config(), credential=self.credential, arm_http=self.arm,
            blob_factory=self.factory, clock=lambda: NOW,
        )
        self.documents = fixture_documents()

    def arm_get(self, *args, **kwargs):
        self.events.append("policy")
        return SimpleNamespace(status_code=200, json=lambda: self.policy)

    def assert_sanitized(self, error):
        text = "".join(traceback.format_exception(error))
        self.assertNotIn("DE89370400440532013000", text)
        self.assertNotIn("192.0.2.17", text)
        self.assertNotIn("provider error", text)

    def test_create_once_stores_evidence_and_copy_atomically_and_reconciles_exact_retry(self):
        first = self.store.create_once(EVIDENCE_ID, self.documents)
        saved = self.blob.data
        payload = json.loads(saved)
        self.assertEqual(self.events, ["policy", "upload", "properties"])
        self.assertEqual(payload["documents"]["evidence"]["source_ip"], "192.0.2.17")
        self.assertEqual(payload["documents"]["evidence"]["iban"], "DE89370400440532013000")
        self.assertEqual(payload["documents"]["mandate_copy"]["text"], self.documents.copy_utf8.decode())
        self.assertEqual(payload["documents"]["copy_delivery"]["status"], "not_queued")
        self.assertEqual(payload["policy"]["state"], "Locked")
        second = self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertEqual(saved, self.blob.data)
        self.assertFalse(first.idempotent)
        self.assertTrue(second.idempotent)
        self.assertEqual(second.copy_delivery_status, "not_queued")
        self.assertEqual(second.retention_until, (NOW + timedelta(days=365)).isoformat())
        self.assertNotIn("DE89", repr(second))
        self.assertEqual(self.events[-4:], ["policy", "upload", "properties", "read"])
        for kwargs in self.blob.uploads:
            self.assertFalse(kwargs["overwrite"])
            self.assertEqual(kwargs["blob_type"], BlobType.BLOCKBLOB)
            self.assertFalse(kwargs["logging_enable"])
        factory = self.factory.call_args.kwargs
        self.assertEqual(factory["account_url"], "https://sepafixture.blob.core.windows.net")
        self.assertEqual(factory["container_name"], "mandate-evidence")
        self.assertEqual(factory["blob_name"], f"mandates/{EVIDENCE_ID}.json")
        self.assertNotIn("DE89", factory["blob_name"])
        self.assertEqual(factory["retry_total"], 0)
        self.assertFalse(self.arm.get.call_args.kwargs["allow_redirects"])
        self.assertEqual(self.credential.get_token.call_args.args, ("https://management.azure.com/.default",))

    def test_different_snapshot_with_same_operation_never_overwrites(self):
        self.store.create_once(EVIDENCE_ID, self.documents)
        saved = self.blob.data
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, fixture_documents("Anderer Kontoinhaber"))
        self.assertEqual(raised.exception.code, "evidence_content_conflict")
        self.assertEqual(saved, self.blob.data)

    def test_existing_evidence_is_verified_without_an_upload(self):
        created = self.store.create_once(EVIDENCE_ID, self.documents)
        uploads = len(self.blob.uploads)
        self.events.clear()
        verified = self.store.verify_existing(EVIDENCE_ID, self.documents)
        self.assertEqual(verified.etag, created.etag)
        self.assertEqual(self.events, ["policy", "properties", "read"])
        self.assertEqual(len(self.blob.uploads), uploads)
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.verify_existing(EVIDENCE_ID, fixture_documents("Anderer Kontoinhaber"))
        self.assertEqual(raised.exception.code, "evidence_content_conflict")
        self.assertEqual(len(self.blob.uploads), uploads)

    def test_missing_evidence_is_not_recreated_by_verification(self):
        with self.assertRaises(EvidenceStoreError):
            self.store.verify_existing(EVIDENCE_ID, self.documents)
        self.assertEqual(self.blob.uploads, [])
        self.assertIsNone(self.blob.data)

    def test_incomplete_evidence_or_mismatched_copy_never_reaches_storage(self):
        for documents in (
            PreparedMandateDocuments(evidence_json='{"schema_version":1}', copy_utf8=b"incomplete"),
            replace(self.documents, copy_utf8=b"not the granted mandate"),
        ):
            with self.subTest(documents=documents), self.assertRaises(EvidenceStoreError) as raised:
                self.store.create_once(EVIDENCE_ID, documents)
            self.assertEqual(raised.exception.code, "invalid_evidence_documents")
            self.assert_sanitized(raised.exception)
        self.arm.get.assert_not_called()
        self.factory.assert_not_called()

    def test_every_invalid_policy_fails_before_client_creation_or_pii_write(self):
        invalid = []
        for key, value in (
            ("publicAccess", "Blob"), ("publicAccess", None), ("hasLegalHold", True),
            ("hasImmutabilityPolicy", False), ("immutabilityPolicy", None),
            ("immutableStorageWithVersioning", {"enabled": True}),
            ("immutableStorageWithVersioning", {"migrationState": "InProgress"}),
        ):
            policy = fixture_policy()
            policy["properties"][key] = value
            invalid.append(policy)
        for key, value in (
            ("state", "Unlocked"), ("state", None),
            ("immutabilityPeriodSinceCreationInDays", 364),
            ("immutabilityPeriodSinceCreationInDays", 401),
            ("immutabilityPeriodSinceCreationInDays", True),
            ("allowProtectedAppendWrites", True), ("allowProtectedAppendWritesAll", True),
        ):
            policy = fixture_policy()
            policy["properties"]["immutabilityPolicy"]["properties"][key] = value
            invalid.append(policy)
        for key, value in (
            ("id", RESOURCE_ID.replace("sepafixture", "wrongaccount")),
            ("id", RESOURCE_ID.replace("mandate-evidence", "wrong-container")),
            ("name", "wrong-container"), ("type", "Microsoft.Storage/storageAccounts"),
        ):
            policy = fixture_policy()
            policy[key] = value
            invalid.append(policy)
        policy = fixture_policy()
        del policy["properties"]["publicAccess"]
        invalid.append(policy)
        for policy in invalid:
            with self.subTest(policy=policy):
                self.policy = policy
                with self.assertRaises(EvidenceStoreError) as raised:
                    self.store.create_once(EVIDENCE_ID, self.documents)
                self.assertEqual(raised.exception.outcome, "not_written")
                self.assertIsNone(self.blob.data)
                self.factory.assert_not_called()
                self.assertNotIn("upload", self.events)
                self.assert_sanitized(raised.exception)

    def test_policy_is_rechecked_before_each_attempt_not_cached(self):
        self.store.create_once(EVIDENCE_ID, self.documents)
        saved = self.blob.data
        self.policy["properties"]["immutabilityPolicy"]["properties"]["state"] = "Unlocked"
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertEqual(raised.exception.code, "immutable_policy_not_locked")
        self.assertEqual(len(self.blob.uploads), 1)
        self.assertEqual(saved, self.blob.data)

    def test_approved_retention_extension_does_not_change_original_snapshot(self):
        self.store.create_once(EVIDENCE_ID, self.documents)
        saved = self.blob.data
        policy = self.policy["properties"]["immutabilityPolicy"]
        policy["etag"] = '"locked-policy-v2"'
        policy["properties"]["immutabilityPeriodSinceCreationInDays"] = 400
        retry = self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertTrue(retry.idempotent)
        self.assertEqual(retry.retention_until, (NOW + timedelta(days=400)).isoformat())
        self.assertEqual(saved, self.blob.data)

    def test_policy_network_identity_and_malformed_response_errors_are_sanitized_before_write(self):
        for failure in (requests.Timeout(PII_ERROR), ServiceRequestError(PII_ERROR), ValueError(PII_ERROR)):
            with self.subTest(failure=type(failure).__name__):
                self.arm.get.side_effect = failure
                with self.assertRaises(EvidenceStoreError) as raised:
                    self.store.create_once(EVIDENCE_ID, self.documents)
                self.assert_sanitized(raised.exception)
                self.assertEqual(raised.exception.outcome, "not_written")
                self.factory.assert_not_called()
        self.arm.get.side_effect = None
        self.arm.get.return_value = SimpleNamespace(status_code=403, json=lambda: {"error": PII_ERROR})
        with self.assertRaises(EvidenceStoreError):
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.factory.assert_not_called()
        self.credential.get_token.side_effect = ServiceRequestError(PII_ERROR)
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.assert_sanitized(raised.exception)
        self.assertIsNone(self.blob.data)

    def test_unknown_write_is_not_reported_as_success_or_automatically_retried(self):
        self.blob.write_failure = ServiceRequestError(PII_ERROR)
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertEqual(raised.exception.code, "evidence_write_unknown")
        self.assertEqual(raised.exception.outcome, "unknown")
        self.assertEqual(len(self.blob.uploads), 1)
        self.assert_sanitized(raised.exception)

    def test_uncertain_receipt_can_only_reconcile_the_same_durable_snapshot(self):
        self.blob.properties_failure = ServiceRequestError(PII_ERROR)
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertEqual(raised.exception.outcome, "unknown")
        self.assert_sanitized(raised.exception)
        saved = self.blob.data
        self.blob.properties_failure = None
        retry = self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertTrue(retry.idempotent)
        self.assertEqual(saved, self.blob.data)

    def test_corrupt_existing_data_is_not_returned_or_reported_as_success(self):
        self.store.create_once(EVIDENCE_ID, self.documents)
        self.blob.data = PII_ERROR.encode("utf-8")
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertEqual(raised.exception.code, "evidence_reconciliation_unknown")
        self.assert_sanitized(raised.exception)
        self.assertEqual(self.blob.data, PII_ERROR.encode("utf-8"))

    def test_expired_evidence_is_not_presented_as_protected_or_replaced(self):
        self.store.create_once(EVIDENCE_ID, self.documents)
        saved = self.blob.data
        self.blob.creation_time = NOW - timedelta(days=366)
        with self.assertRaises(EvidenceStoreError) as raised:
            self.store.create_once(EVIDENCE_ID, self.documents)
        self.assertEqual(raised.exception.code, "stored_evidence_retention_expired")
        self.assertEqual(saved, self.blob.data)

    def test_config_approvals_scope_and_opaque_operation_id_have_no_unsafe_defaults(self):
        config = fixture_config()
        for key in ("privacy_approval", "access_approval", "retention_approval", "trusted_ip_approval"):
            with self.subTest(key=key), self.assertRaises(EvidenceStoreError):
                replace(config, **{key: ""})
        for values in (
            {"retention_days": 0}, {"retention_days": True}, {"approved_max_retention_days": 364},
            {"container_resource_id": RESOURCE_ID + "?sig=not-allowed"},
            {"container_resource_id": "https://external.example/mandates"},
        ):
            with self.subTest(values=values), self.assertRaises(EvidenceStoreError):
                replace(config, **values)
        with patch("azure.identity.ManagedIdentityCredential") as identity:
            with self.assertRaises(EvidenceStoreError):
                BlobMandateEvidenceStore(None)
            identity.assert_not_called()
        for value in ("192.0.2.17", "DE89370400440532013000", "../mandates", "DL-fixture"):
            with self.subTest(value=value), self.assertRaises(EvidenceStoreError) as raised:
                self.store.create_once(value, self.documents)
            self.assert_sanitized(raised.exception)
        self.arm.get.assert_not_called()
        self.factory.assert_not_called()

    def test_default_runtime_credential_is_managed_identity_only(self):
        client_id = "33333333-3333-4333-8333-333333333333"
        with patch("azure.identity.ManagedIdentityCredential") as identity:
            BlobMandateEvidenceStore(replace(fixture_config(), managed_identity_client_id=client_id))
        identity.assert_called_once_with(client_id=client_id)

    def test_real_blob_sdk_emits_single_conditional_block_put_without_body_logging(self):
        class OfflineResponse(HttpResponse):
            def __init__(self, request, status_code, headers):
                super().__init__(request, None)
                self.status_code = status_code
                self.headers = CaseInsensitiveDict(headers)
                self.reason = "Fixture"

            def body(self):
                return b""

        class OfflineTransport(HttpTransport):
            def __init__(self):
                self.requests = []
                self.saved = None

            def open(self):
                pass

            def close(self):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *args):
                self.close()

            def send(self, request, **kwargs):
                self.requests.append(request)
                if request.method == "PUT":
                    self.saved = request.body
                    return OfflineResponse(request, 201, {"etag": '"sdk-etag"'})
                if request.method == "HEAD":
                    return OfflineResponse(request, 200, {
                        "etag": '"sdk-etag"', "Content-Length": str(len(self.saved)),
                        "x-ms-blob-type": "BlockBlob", "x-ms-creation-time": format_datetime(NOW, usegmt=True),
                        "Last-Modified": format_datetime(NOW, usegmt=True),
                    })
                raise AssertionError("Unexpected SDK request")

        transport = OfflineTransport()
        factory = lambda **kwargs: BlobClient(**kwargs, transport=transport)
        store = BlobMandateEvidenceStore(
            fixture_config(), credential=self.credential, arm_http=self.arm,
            blob_factory=factory, clock=lambda: NOW,
        )
        with self.assertNoLogs("azure", level="DEBUG"):
            receipt = store.create_once(EVIDENCE_ID, self.documents)
        self.assertFalse(receipt.idempotent)
        self.assertEqual([request.method for request in transport.requests], ["PUT", "HEAD"])
        put = transport.requests[0]
        self.assertEqual(put.headers["If-None-Match"], "*")
        self.assertEqual(put.headers["x-ms-blob-type"], "BlockBlob")
        self.assertEqual(put.headers["x-ms-blob-cache-control"], "no-store")
        self.assertIn("DE89370400440532013000", transport.saved.decode())
        self.assertNotIn("DE89", put.url)
        self.assertNotIn("192.0.2.17", put.url)


if __name__ == "__main__":
    unittest.main()
