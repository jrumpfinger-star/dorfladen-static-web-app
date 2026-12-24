import json
import os
import sys
import unittest
from dataclasses import replace
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))

from shared.shop_mandate_evidence import mandate_evidence_status, prepare_mandate_documents
from shared.shop_sepa_invoice import (
    InvoiceNoticeApproval,
    InvoicePreparationBlocked,
    InvoicePrerequisites,
    prepare_invoice_notice,
)


class MandatePreparationTests(unittest.TestCase):
    def setUp(self):
        self.network = patch("requests.sessions.Session.request", side_effect=AssertionError("No network permitted"))
        self.network.start()
        self.addCleanup(self.network.stop)
        self.arguments = {
            "config": {
                "creditor_id": "DE98ZZZ09999999999", "creditor_name": "Fixture Laden",
                "creditor_address": "Ladenstraße 1, 12345 Fixture",
                "version": "fixture-v1", "text": "  Freigegebener Fixture-Text.\nZweite Zeile.\n",
            },
            "customer": {
                "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
                "dl_vorname": "Anna", "dl_nachname": "Beispiel",
                "dl_strasse": "Fixture 9", "dl_plz": "00001", "dl_ort": "Fixture",
                "dl_email": "anna@example.invalid",
            },
            "account_holder": "Anna Beispiel",
            "iban": "DE89 3704 0044 0532 0130 00",
            "source_ip": "2001:db8::17",
            "mandate_reference": "DL-2026-TEST-0001",
            "granted_at": datetime(2026, 12, 24, 16, 20, 51, 123456, tzinfo=timezone.utc),
        }

    def test_preparation_preserves_full_evidence_and_creates_matching_saveable_copy(self):
        documents = prepare_mandate_documents(**self.arguments)
        proof = json.loads(documents.evidence_json)
        copy = documents.copy_utf8.decode("utf-8")
        self.assertEqual(proof["iban"], "DE89370400440532013000")
        self.assertEqual(proof["source_ip"], "2001:db8::17")
        self.assertEqual(proof["consent"]["granted_at"], "2026-12-24T16:20:51.123456Z")
        self.assertEqual(proof["creditor"], self.arguments["config"])
        self.assertEqual(proof["debtor"]["first_name"], "Anna")
        self.assertEqual(proof["account_holder"], "Anna Beispiel")
        for value in (
            proof["mandate_reference"], proof["iban"], proof["consent"]["granted_at"],
            "DE98ZZZ09999999999", "fixture-v1", "Anna Beispiel",
            "Fixture 9", "00001", "anna@example.invalid", self.arguments["config"]["text"],
        ):
            self.assertIn(value, copy)
        self.assertNotIn(proof["source_ip"], copy)
        self.assertEqual(documents.evidence_status, "prepared_not_persisted")
        self.assertEqual(documents.copy_delivery_status, "not_queued")

    def test_reserved_document_roundtrips_exact_utf8_and_rejects_bad_ciphertext(self):
        from cryptography.fernet import Fernet
        from shared.shop_konto import decrypt_account_document, encrypt_account_document

        prepared = prepare_mandate_documents(**self.arguments)
        document = {
            "evidence_json": prepared.evidence_json,
            "copy_utf8": prepared.copy_utf8.decode("utf-8"),
        }
        with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii")}):
            encrypted = encrypt_account_document(document)
            self.assertEqual(decrypt_account_document(encrypted), document)
            for value in ("DE89370400440532013000", "2001:db8::17", "Anna Beispiel"):
                self.assertNotIn(value, encrypted)
            for value in ("ENCDOC1:invalid", encrypted[:-10], document):
                with self.subTest(value_type=type(value).__name__), self.assertRaises(ValueError) as raised:
                    decrypt_account_document(value)
                self.assertNotIn("DE89370400440532013000", str(raised.exception))
            for value in ([], {"invalid": float("nan")}, {"oversized": "x" * 65537}):
                with self.assertRaises(ValueError):
                    encrypt_account_document(value)

    def test_sensitive_preparation_is_not_a_persistence_or_delivery_attestation(self):
        documents = prepare_mandate_documents(**self.arguments)
        self.arguments["config"]["text"] = "Später verändert"
        self.arguments["customer"]["dl_vorname"] = "Später verändert"
        self.assertNotIn("Später verändert", documents.evidence_json)
        self.assertNotIn("DE89370400440532013000", repr(documents))
        self.assertNotIn("2001:db8::17", repr(documents))
        self.assertNotIn("Anna", repr(documents))
        status = mandate_evidence_status()
        self.assertFalse(status["available"])
        self.assertEqual(status["status"], "blocked")
        self.assertTrue(status["blockers"])
        self.assertEqual(status["copy_delivery"]["status"], "not_queued")

    def test_incomplete_snapshot_is_rejected_without_leaking_sensitive_values(self):
        for key in self.arguments["config"]:
            with self.subTest(key=key):
                config = {**self.arguments["config"], key: ""}
                with self.assertRaises(ValueError) as raised:
                    prepare_mandate_documents(**{**self.arguments, "config": config})
                self.assertNotIn("DE89", str(raised.exception))
        for field in ("dl_strasse", "dl_email", "dl_nachname"):
            with self.subTest(field=field), self.assertRaises(ValueError):
                prepare_mandate_documents(**{
                    **self.arguments, "customer": {**self.arguments["customer"], field: ""},
                })

    def test_invalid_ip_chains_unversioned_time_and_reference_are_not_accepted(self):
        cases = [
            {"source_ip": ""}, {"source_ip": "192.0.2.1, 192.0.2.2"},
            {"source_ip": "not-an-address"}, {"source_ip": "fe80::1%eth0"},
            {"granted_at": datetime(2026, 12, 24)},
            {"mandate_reference": ""}, {"mandate_reference": "DL-" + "X" * 36},
            {"mandate_reference": "../account"}, {"iban": "DE00000000000000000000"},
        ]
        for values in cases:
            with self.subTest(values=values), self.assertRaises(ValueError) as raised:
                prepare_mandate_documents(**{**self.arguments, **values})
            self.assertNotIn("DE00000000000000000000", str(raised.exception))
            self.assertNotIn("192.0.2.1", str(raised.exception))


class InvoicePreparationTests(unittest.TestCase):
    def setUp(self):
        self.network = patch("requests.sessions.Session.request", side_effect=AssertionError("No network permitted"))
        self.network.start()
        self.addCleanup(self.network.stop)
        self.approval = InvoiceNoticeApproval(
            legal_business_approval="fixture-legal", agb_approval="fixture-agb-approval",
            agb_version="fixture-agb-v2", agreement_version="fixture-agreement-v2",
            due_date_rule="fixture-explicit-calendar-date",
            protected_delivery_configuration="fixture-private-mail",
            notice_days=1,
        )
        self.prerequisites = InvoicePrerequisites(True, True, True, True)
        self.arguments = {
            "final_positions": [
                {"artikelnummer": "00012", "bezeichnung": "Gewichtsware", "einheit": "kg",
                 "menge": "0.375", "einzelpreis": "19.90", "positionspreis": "7.46", "gepackt": True},
                {"artikelnummer": "00013", "bezeichnung": "Stückware", "einheit": "Stück",
                 "menge": 2, "einzelpreis": "0.15", "positionspreis": "0.30", "gepackt": True},
            ],
            "final_total": "7.76", "currency": "EUR", "invoice_number": "FIXTURE-2026-001",
            "invoice_date": date(2026, 12, 24), "due_date": date(2026, 12, 25),
            "mandate_reference": "DL-2026-TEST-0001", "creditor_id": "DE98ZZZ09999999999",
            "approval": self.approval, "prerequisites": self.prerequisites,
        }

    def test_exact_packed_amount_explicit_due_date_and_versions_are_prepared_not_delivered(self):
        result = prepare_invoice_notice(**self.arguments)
        payload = json.loads(result.payload_json)
        self.assertEqual(payload["amount"], "7.76")
        self.assertEqual(payload["positions"][0]["line_total"], "7.46")
        self.assertEqual(payload["positions"][1]["line_total"], "0.30")
        self.assertEqual(payload["due_date"], "2026-12-25")
        self.assertEqual(payload["agreement_version"], "fixture-agreement-v2")
        self.assertEqual(payload["agb_version"], "fixture-agb-v2")
        self.assertEqual(payload["legal_business_approval"], "fixture-legal")
        self.assertEqual(payload["delivery"], {"status": "not_queued", "proof": None})
        self.assertEqual(result.state, "prepared_not_issued")
        self.assertFalse(result.collection_authorized)

    def test_missing_approvals_or_persisted_prerequisites_fail_closed(self):
        cases = [{"approval": None}, {"prerequisites": None}]
        for field in (
            "legal_business_approval", "agb_approval", "agb_version", "agreement_version",
            "due_date_rule", "protected_delivery_configuration",
        ):
            cases.append({"approval": replace(self.approval, **{field: ""})})
        for field in (
            "final_positions_saved", "final_total_saved", "schapfl_recorded", "mandate_evidence_verified",
        ):
            cases.append({"prerequisites": replace(self.prerequisites, **{field: False})})
        cases.extend({"approval": replace(self.approval, notice_days=value)} for value in (0, 5, True, "1"))
        for values in cases:
            with self.subTest(values=values), self.assertRaises(InvoicePreparationBlocked) as raised:
                prepare_invoice_notice(**{**self.arguments, **values})
            self.assertTrue(raised.exception.blockers)

    def test_missing_due_date_and_short_notice_have_no_default(self):
        for value in (None, "2026-12-25", date(2026, 12, 24), date(2026, 12, 23), datetime(2026, 12, 25)):
            with self.subTest(value=value), self.assertRaises(ValueError):
                prepare_invoice_notice(**{**self.arguments, "due_date": value})

    def test_nonfinal_or_inconsistent_saved_amounts_cannot_produce_a_notice(self):
        for value in ("7.77", "7.761", "NaN", "Infinity", True, "0", "-1", "1e1000"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                prepare_invoice_notice(**{**self.arguments, "final_total": value})
        for override in (
            {"gepackt": False}, {"menge": "0.400"}, {"positionspreis": "7.461"},
            {"positionspreis": "NaN"}, {"einzelpreis": "-1"}, {"einheit": ""},
        ):
            with self.subTest(override=override), self.assertRaises(ValueError):
                prepare_invoice_notice(**{
                    **self.arguments,
                    "final_positions": [{**self.arguments["final_positions"][0], **override}, self.arguments["final_positions"][1]],
                })
        with self.assertRaises(ValueError):
            prepare_invoice_notice(**{**self.arguments, "final_positions": []})

    def test_creditor_reference_currency_and_invoice_number_are_explicit(self):
        for values in (
            {"creditor_id": ""}, {"mandate_reference": ""}, {"invoice_number": ""},
            {"currency": ""}, {"currency": "USD"},
        ):
            with self.subTest(values=values), self.assertRaises(ValueError):
                prepare_invoice_notice(**{**self.arguments, **values})


if __name__ == "__main__":
    unittest.main()
