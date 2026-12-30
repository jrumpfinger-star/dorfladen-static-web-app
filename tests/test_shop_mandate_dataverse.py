import json
import os
import sys
import unittest
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "api"
sys.path.insert(0, str(API))

from shared.shop_mandate_dataverse import (  # noqa: E402
    DataverseMandateEvidenceStore,
    ENTITY_LOGICAL_NAME,
    ENTITY_SET_NAME,
    MandateEvidenceStoreError,
    REQUIRED_ATTRIBUTES,
    prepare_encrypted_evidence,
)
from shared.shop_mandate_evidence import prepare_mandate_documents  # noqa: E402


CUSTOMER_ID = "00000000-0000-4000-8000-000000000001"
EVIDENCE_ID = "00000000-0000-4000-8000-000000000002"
IBAN = "DE89370400440532013000"
CONFIG = {
    "creditor_id": "DE98ZZZ09999999999", "creditor_name": "Fixture Laden",
    "creditor_address": "Ladenstraße 1, 12345 Fixture",
    "version": "fixture-v1", "text": "Fixture-SEPA-Text",
}
CUSTOMER = {
    "dl_shopkundeid": CUSTOMER_ID, "dl_vorname": "Anna", "dl_nachname": "Fixture",
    "dl_strasse": "Fixture 9", "dl_plz": "00001", "dl_ort": "Fixture",
    "dl_email": "anna@example.invalid",
}


def ready_metadata(*, audited=True, key_active=True):
    return {
        "LogicalName": ENTITY_LOGICAL_NAME,
        "EntitySetName": ENTITY_SET_NAME,
        "IsOptimisticConcurrencyEnabled": True,
        "IsAuditEnabled": {"Value": audited},
        "Keys": [{
            "KeyAttributes": ["dl_evidenceid"],
            "EntityKeyIndexStatus": 2 if key_active else 1,
        }],
        "Attributes": [{"LogicalName": name} for name in REQUIRED_ATTRIBUTES],
    }


class DataverseMandateEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii")})
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.documents = prepare_mandate_documents(
            config=CONFIG, customer=CUSTOMER, account_holder="Anna Fixture",
            iban=IBAN, source_ip="192.0.2.17", mandate_reference="DL" + uuid.UUID(EVIDENCE_ID).hex.upper(),
            granted_at=datetime(2026, 12, 28, 12, 0, tzinfo=timezone.utc),
        )
        self.encrypted, self.payload_hash, _ = prepare_encrypted_evidence(
            EVIDENCE_ID, CUSTOMER_ID, self.documents,
        )

    def record(self, encrypted=None, payload_hash=None):
        return {
            "dl_evidenceid": EVIDENCE_ID,
            "dl_customerid": CUSTOMER_ID,
            "dl_payloadsha256": payload_hash or self.payload_hash,
            "dl_payloadencrypted": encrypted or self.encrypted,
            "createdon": "2026-12-28T12:00:00Z",
            "@odata.etag": 'W/"1"',
        }

    def response(self, status_code, body=None):
        return SimpleNamespace(status_code=status_code, json=lambda: body or {})

    def test_create_is_encrypted_and_verified_by_fresh_readback(self):
        http = SimpleNamespace(
            get=Mock(side_effect=[self.response(200, ready_metadata()), self.response(200, self.record())]),
            post=Mock(return_value=self.response(204)),
        )
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {"Authorization": "Bearer fixture"}, http=http)

        receipt = store.create_once(
            EVIDENCE_ID, CUSTOMER_ID, self.documents, self.encrypted, self.payload_hash,
        )

        self.assertEqual(receipt.evidence_id, EVIDENCE_ID)
        self.assertEqual(receipt.payload_hash, self.payload_hash)
        self.assertFalse(receipt.idempotent)
        body = http.post.call_args.kwargs["json"]
        self.assertEqual(body["dl_payloadencrypted"], self.encrypted)
        self.assertNotIn(IBAN, json.dumps(body))
        self.assertNotIn("Fixture-SEPA-Text", json.dumps(body))
        self.assertEqual(http.post.call_args.args[0], "https://dataverse.invalid/api/data/v9.2/" + ENTITY_SET_NAME)
        self.assertEqual(http.get.call_count, 2)

    def test_duplicate_key_only_succeeds_after_exact_content_reconciliation(self):
        http = SimpleNamespace(
            get=Mock(side_effect=[self.response(200, ready_metadata()), self.response(200, self.record())]),
            post=Mock(return_value=self.response(409)),
        )
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=http)

        receipt = store.create_once(EVIDENCE_ID, CUSTOMER_ID, self.documents, self.encrypted, self.payload_hash)

        self.assertTrue(receipt.idempotent)

    def test_conflicting_existing_record_fails_closed(self):
        wrong_hash = "0" * 64
        http = SimpleNamespace(
            get=Mock(side_effect=[self.response(200, ready_metadata()), self.response(200, self.record(payload_hash=wrong_hash))]),
            post=Mock(return_value=self.response(409)),
        )
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=http)

        with self.assertRaises(MandateEvidenceStoreError) as raised:
            store.create_once(EVIDENCE_ID, CUSTOMER_ID, self.documents, self.encrypted, self.payload_hash)

        self.assertEqual(raised.exception.code, "evidence_conflict")

    def test_uncertain_post_is_reconciled_without_rewriting(self):
        http = SimpleNamespace(
            get=Mock(side_effect=[self.response(200, ready_metadata()), self.response(200, self.record())]),
            post=Mock(side_effect=__import__("requests").Timeout()),
        )
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=http)

        receipt = store.create_once(EVIDENCE_ID, CUSTOMER_ID, self.documents, self.encrypted, self.payload_hash)

        self.assertTrue(receipt.idempotent)
        http.post.assert_called_once()

    def test_rejected_post_without_record_reports_write_failure(self):
        http = SimpleNamespace(
            get=Mock(side_effect=[self.response(200, ready_metadata()), self.response(404)]),
            post=Mock(return_value=self.response(400)),
        )
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=http)

        with self.assertRaises(MandateEvidenceStoreError) as raised:
            store.create_once(EVIDENCE_ID, CUSTOMER_ID, self.documents, self.encrypted, self.payload_hash)

        self.assertEqual(raised.exception.code, "evidence_write_failed")

    def test_server_error_without_record_reports_unknown_outcome(self):
        http = SimpleNamespace(
            get=Mock(side_effect=[self.response(200, ready_metadata()), self.response(404)]),
            post=Mock(return_value=self.response(503)),
        )
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=http)

        with self.assertRaises(MandateEvidenceStoreError) as raised:
            store.create_once(EVIDENCE_ID, CUSTOMER_ID, self.documents, self.encrypted, self.payload_hash)

        self.assertEqual(raised.exception.code, "evidence_write_unknown")
        self.assertEqual(raised.exception.outcome, "unknown")

    def test_audit_and_active_alternate_key_are_required_before_writes(self):
        for metadata in (
            ready_metadata(audited=False),
            ready_metadata(key_active=False),
        ):
            with self.subTest(metadata=metadata), patch.object(
                DataverseMandateEvidenceStore, "_metadata", return_value=metadata,
            ):
                store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=SimpleNamespace())
                with self.assertRaises(MandateEvidenceStoreError) as raised:
                    store.check_ready()
                self.assertEqual(raised.exception.code, "schema_not_ready")

    def test_verified_staff_read_returns_validated_snapshot(self):
        http = SimpleNamespace(get=Mock(side_effect=[
            self.response(200, ready_metadata()), self.response(200, self.record()),
        ]))
        store = DataverseMandateEvidenceStore("https://dataverse.invalid", {}, http=http)

        stored = store.read_verified(EVIDENCE_ID, CUSTOMER_ID, self.encrypted, self.payload_hash)

        self.assertEqual(stored.evidence["iban"], IBAN)
        self.assertEqual(stored.documents.copy_utf8, self.documents.copy_utf8)


if __name__ == "__main__":
    unittest.main()
