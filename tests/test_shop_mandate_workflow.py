import copy
import importlib
import json
import os
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock, patch

import azure.functions as func
from cryptography.fernet import Fernet

from test_shop_account import shop_account as account
from shared.shop_mandate_dataverse import DataverseEvidenceReceipt, MandateEvidenceStoreError
from shared.shop_mandate_dataverse import StoredMandateEvidence
from shared.shop_mandate_evidence import PreparedMandateDocuments
from shared.shop_mandate_evidence import load_mandate_runtime_config, mandate_evidence_status


KEY = "44444444-4444-4444-8444-444444444444"
IBAN = "DE89370400440532013000"
IP = "192.0.2.17"
ENV = {
    "SHOP_SEPA_REFERENCE_PREFIX": "DL",
    "SHOP_SEPA_REFERENCE_APPROVAL": "fixture-reference",
    "SHOP_SEPA_COPY_MAIL_APPROVAL": "fixture-private-copy",
    "SHOP_SEPA_COPY_MAIL_CONFIGURATION": "fixture-graph-attachments-no-cc",
    "SHOP_SEPA_TRUSTED_IP_HEADER": "X-Platform-Client-IP",
    "SHOP_SEPA_INGRESS_APPROVAL": "fixture-platform-overwrites-header-origin-isolated",
    "SHOP_SEPA_APPROVED_TEXT_VERSION": "fixture-v1",
    "SHOP_SEPA_APPROVED_CREDITOR_ID": "DE98ZZZ09999999999",
}
CONFIG = {
    "creditor_id": "DE98ZZZ09999999999", "creditor_name": "Fixture Laden",
    "creditor_address": "Ladenstraße 1, 12345 Fixture",
    "text": "  Freigegebener Fixture-Text.\nZweite Zeile.\n", "version": "fixture-v1",
}
REAL_MANDATE_CONFIG = account._mandate_config


class MandateWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.db = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001", "@odata.etag": 'W/"1"',
            "dl_vorname": "Anna", "dl_nachname": "Fixture", "dl_email": "anna@example.invalid",
            "dl_email_verifiziert": True, "dl_aktiv": True, "dl_konto_status": "aktiv",
            "dl_telefon": "000", "dl_strasse": "Fixture 9", "dl_plz": "00001", "dl_ort": "Fixture",
            "dl_mandatsstatus": "kein_mandat", "dl_shopkonto_status": "registriert",
            "dl_shopkonto_prozess_json": '{"version":1,"ereignisse":[]}',
        }
        self.writes = []
        self.blobs = {}
        self.receipts = {}
        self.last_loaded = None
        self.fail_write = None
        self.fail_before_write = None
        self.on_blob = None
        self.blob_unknown = False
        self.mail_outcome = True
        self.mail_label = None
        self.on_mail = None
        self.mails = []
        self.store = SimpleNamespace(
            check_ready=lambda: True, create_once=self.create_blob,
            verify_existing=self.verify_blob, read_verified=self.read_verified,
        )
        patches = (
            patch.dict(os.environ, {**ENV, "IBAN_ENCRYPTION_KEY": Fernet.generate_key().decode()}),
            patch("requests.sessions.Session.request", side_effect=AssertionError("Live HTTP forbidden")),
            patch.object(account, "_mandate_config", return_value=dict(CONFIG)),
            patch.object(account, "_load_customer", side_effect=self.load),
            patch.object(account, "_save_customer", side_effect=self.save),
            patch.object(account, "DataverseMandateEvidenceStore", return_value=self.store),
            patch.object(account, "_mandate_sender", return_value=self.sender),
        )
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def process(self):
        return json.loads(self.db["dl_shopkonto_prozess_json"])

    def update_process(self, process):
        self.db["dl_shopkonto_prozess_json"] = json.dumps(process)
        self.db["@odata.etag"] = 'W/"%s"' % (int(self.db["@odata.etag"][3:-1]) + 1)

    def load(self, customer_id, *args):
        self.events.append("read")
        self.last_loaded = self.db["@odata.etag"]
        return copy.deepcopy(self.db), None

    def save(self, customer, payload, *args):
        if customer.get("@odata.etag") != self.db["@odata.etag"]:
            return account._error("Fixture parallel geändert", 409)
        process = json.loads(payload["dl_shopkonto_prozess_json"])
        operation = process.get("mandate_operation", {})
        if operation.get("phase") == "reserved":
            kind = "reserve"
        elif "dl_mandatsstatus" in payload:
            kind = "commit" if payload["dl_mandatsstatus"] == "beantragt" else "decision"
        elif operation.get("copy", {}).get("status") == "sending":
            kind = "claim"
        else:
            kind = "result"
        self.events.append(kind)
        if self.fail_before_write == kind:
            self.fail_before_write = None
            return account._error("Fixture: Nicht bestätigt", 503)
        self.writes.append(copy.deepcopy(payload))
        self.db.update(copy.deepcopy(payload))
        self.db["@odata.etag"] = 'W/"%s"' % (int(self.db["@odata.etag"][3:-1]) + 1)
        if self.fail_write == kind:
            self.fail_write = None
            return account._error("Fixture: Ausgang unklar", 503)
        return None

    def create_blob(self, operation_id, customer_id, documents, encrypted_payload, payload_hash):
        self.events.append("dataverse_record")
        self.assertEqual(self.process()["mandate_operation"]["phase"], "reserved")
        self.assertEqual(self.last_loaded, self.db["@odata.etag"])
        content = (documents.evidence_json, documents.copy_utf8, encrypted_payload, payload_hash, customer_id)
        if operation_id in self.blobs:
            self.assertEqual(self.blobs[operation_id], content)
        else:
            self.blobs[operation_id] = content
            now = datetime.now(timezone.utc)
            self.receipts[operation_id] = DataverseEvidenceReceipt(
                evidence_id=operation_id, etag='"blob-v1"', created_at=now.isoformat(),
                payload_hash=payload_hash, idempotent=False,
            )
        if self.on_blob:
            self.on_blob()
        if self.blob_unknown:
            raise MandateEvidenceStoreError("fixture_unknown", outcome="unknown")
        return self.receipts[operation_id]

    def verify_blob(self, operation_id, customer_id, documents, encrypted_payload, payload_hash):
        self.events.append("verify")
        content = (documents.evidence_json, documents.copy_utf8, encrypted_payload, payload_hash, customer_id)
        if operation_id not in self.blobs or self.blobs[operation_id] != content:
            raise MandateEvidenceStoreError("fixture_missing")
        receipt = self.receipts[operation_id]
        return DataverseEvidenceReceipt(
            evidence_id=receipt.evidence_id, etag=receipt.etag, created_at=receipt.created_at,
            payload_hash=receipt.payload_hash, idempotent=True,
        )

    def read_verified(self, operation_id, customer_id, encrypted_payload, payload_hash):
        self.events.append("verify")
        content = self.blobs.get(operation_id)
        if not content or content[2:] != (encrypted_payload, payload_hash, customer_id):
            raise MandateEvidenceStoreError("fixture_missing")
        documents = PreparedMandateDocuments(evidence_json=content[0], copy_utf8=content[1])
        evidence = json.loads(documents.evidence_json)
        return StoredMandateEvidence(self.receipts[operation_id], documents, evidence)

    def sender(self, email, name, subject, body, *, attachments, sensitive, **kwargs):
        self.events.append("mail")
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "sending")
        self.assertEqual(self.last_loaded, self.db["@odata.etag"])
        self.assertTrue(sensitive)
        self.assertFalse(kwargs["kopie_an_laden"])
        self.assertEqual(email, "anna@example.invalid")
        self.assertIn(IBAN, attachments[0]["content"].decode())
        self.mails.append(attachments)
        if self.on_mail:
            self.on_mail()
        if isinstance(self.mail_outcome, Exception):
            raise self.mail_outcome
        return self.mail_outcome, self.mail_label if self.mail_label is not None else "accepted" if self.mail_outcome else "Graph API error 400"

    def apply(self, *, key=KEY, ip=IP, body=None, header="X-Platform-Client-IP"):
        current, _ = self.load(self.db["dl_shopkundeid"])
        return account._apply_mandate(func.HttpRequest(
            method="POST", url="http://localhost/api/shop-account",
            headers={"Idempotency-Key": key, header: ip}, body=b"",
        ), body if body is not None else {
            "iban": IBAN, "kontoinhaber": "Anna Fixture",
            "sepa_zustimmung": True, "sepa_textversion": "fixture-v1",
        }, current, "https://dataverse.invalid", {})

    def retry_copy(self, *, checked=False, etag=None):
        return account._staff_decision({
            "id": self.db["dl_shopkundeid"], "etag": etag or self.db["@odata.etag"],
            "decision": "retry_mail", "mail_kind": "mandate_copy",
            "grund": "Fixture geprüft", "zustellung_geprueft": checked,
        }, "https://dataverse.invalid", {})

    def register(self, *, version="fixture-v1", ip=IP, without_bank=False, response_code=201, verification_mail_sent=True):
        registration = importlib.import_module("auth-register")
        body = {
            "vorname": "Anna", "nachname": "Fixture", "email": "anna@example.invalid",
            "passwort": "fixture-password", "dsgvo_zustimmung": True, "agb_zustimmung": True,
            "telefon": "000", "strasse": "Fixture 9", "plz": "00001", "ort": "Fixture",
            "ohne_bankdaten": without_bank, "iban": IBAN, "kontoinhaber": "Anna Fixture",
            "sepa_zustimmung": True, "sepa_text_version": version,
        }

        def create(url, *, json, **kwargs):
            self.events.append("create_customer")
            self.db = {**copy.deepcopy(json), "@odata.etag": 'W/"1"'}
            self.db.setdefault("dl_shopkundeid", "00000000-0000-0000-0000-000000000001")
            self.created_customer = copy.deepcopy(self.db)
            return SimpleNamespace(status_code=response_code, json=lambda: dict(self.db))

        with patch.dict(os.environ, {"SHOP_JWT_SECRET": "fixture-only-jwt-secret-long-enough-32"}), \
                patch.dict("sys.modules", {"shop-account": account, "shop-notify": SimpleNamespace(send_email=Mock(return_value=(verification_mail_sent, "sent")))}), \
                patch.object(registration, "get_token", return_value="fixture"), \
                patch.object(account, "_refresh_stored_sepa", return_value=True), \
                patch.object(registration.requests, "get", return_value=SimpleNamespace(status_code=200, json=lambda: {"value": []})), \
                patch.object(registration.requests, "post", side_effect=create), \
                patch.object(registration.bcrypt, "hashpw", return_value=b"$2b$fixture"):
            return registration.main(func.HttpRequest(
                method="POST", url="http://localhost/api/auth-register",
                headers={"Idempotency-Key": KEY, "X-Platform-Client-IP": ip},
                body=json.dumps(body).encode(),
            ))

    def verify_email(self):
        verification = importlib.import_module("auth-verify")

        def verify(url, *, json, headers, **kwargs):
            self.assertEqual(headers["If-Match"], self.db["@odata.etag"])
            self.db.update(json)
            self.db["@odata.etag"] = 'W/"%s"' % (int(self.db["@odata.etag"][3:-1]) + 1)
            return SimpleNamespace(status_code=204)

        with patch.dict("sys.modules", {"shop-account": account}), \
                patch.object(verification, "get_token", return_value="fixture"), \
                patch.object(verification.requests, "get", side_effect=lambda *a, **k: SimpleNamespace(
                    status_code=200, json=lambda: {"value": [copy.deepcopy(self.db)]},
                )), patch.object(verification.requests, "patch", side_effect=verify):
            return verification.main(func.HttpRequest(
                method="GET", url="http://localhost/api/auth-verify",
                params={"token": self.db["dl_verify_token"]}, body=b"",
            ))

    def test_public_mandate_availability_requires_a_ready_audited_dataverse_table(self):
        registration = account
        with patch.object(registration, "get_token", return_value="fixture"), \
                patch.object(registration, "_refresh_stored_sepa"), \
                patch.object(registration, "DataverseMandateEvidenceStore", return_value=SimpleNamespace(
                    readiness=lambda: {"status": "not_ready", "reason": "schema_not_ready"},
                )):
            response = registration.main(func.HttpRequest(
                method="GET", url="http://localhost/api/shop-account?scope=config",
                params={"scope": "config"}, body=b"",
            ))
        result = json.loads(response.get_body())
        self.assertEqual(response.status_code, 200)
        self.assertFalse(result["verfuegbar"])
        self.assertEqual(result["nachweis"]["dataverse_setup"], "not_ready")
        self.assertEqual(result["nachweis"]["blockers"], ["dataverse_evidence_not_ready"])

    def test_registration_uses_shared_evidence_then_verified_email_sends_copy_once_before_staff_approval(self):
        response = self.register()
        self.assertEqual(response.status_code, 201)
        result = json.loads(response.get_body())
        self.assertTrue(result["mandate_application"]["success"])
        self.assertEqual(result["shopkonto_status"], "beantragt")
        self.assertEqual(self.created_customer["dl_mandatsstatus"], "kein_mandat")
        self.assertFalse(self.created_customer["dl_sepa_mandat_json"])
        self.assertFalse(self.created_customer["dl_iban_encrypted"])
        self.assertEqual(self.db["dl_mandatsstatus"], "beantragt")
        self.assertTrue(self.db["dl_iban_encrypted"].startswith("ENC2:"))
        self.assertFalse(self.db["dl_email_verifiziert"])
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "awaiting_verification")
        self.assertEqual(len(self.blobs), 1)
        self.assertFalse(self.mails)
        self.assertNotIn(IBAN, response.get_body().decode())
        self.assertNotIn(IP, response.get_body().decode())
        with patch.object(account, "_reserve_number") as reserve:
            blocked = account._staff_decision({
                "id": self.db["dl_shopkundeid"], "etag": self.db["@odata.etag"],
                "decision": "approve", "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
            }, "https://dataverse.invalid", {})
        self.assertEqual(blocked.status_code, 409)
        reserve.assert_not_called()
        self.assertEqual(self.apply().status_code, 200)
        self.assertFalse(self.mails)
        page = self.verify_email().get_body().decode()
        self.assertIn("E-Mail bestätigt", page)
        self.assertIn("Mandatskopie wurde vom Mailanbieter angenommen", page)
        self.assertTrue(self.db["dl_email_verifiziert"])
        self.assertEqual(len(self.mails), 1)
        self.assertEqual(self.db["dl_mandatsstatus"], "beantragt")
        self.assertFalse(account.account_can_shop(self.db))
        account.deliver_verified_mandate_copy(self.db["dl_shopkundeid"], "https://dataverse.invalid", {})
        self.assertEqual(len(self.mails), 1)
        with patch.object(account, "_reserve_number", return_value=None), \
                patch.object(account, "_send_decision_email", return_value="gesendet"), \
                patch.object(account, "_save_mail_status", return_value=None):
            approved = account._staff_decision({
                "id": self.db["dl_shopkundeid"], "etag": self.db["@odata.etag"],
                "decision": "approve", "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
            }, "https://dataverse.invalid", {})
        self.assertEqual(approved.status_code, 200)
        self.assertTrue(account.account_can_shop(self.db))

    def test_registration_reads_staff_configuration_instead_of_separate_environment_text(self):
        with patch.dict(account._SEPA_STORED, {"values": dict(CONFIG)}), \
                patch.object(account, "_mandate_config", side_effect=REAL_MANDATE_CONFIG), \
                patch.dict(os.environ, {"SHOP_SEPA_MANDATE_VERSION": "obsolete", "SHOP_SEPA_MANDATE_TEXT": "Wrong text"}):
            response = self.register(response_code=204)
        self.assertEqual(response.status_code, 201)
        self.assertTrue(json.loads(response.get_body())["mandate_application"]["success"])
        evidence = json.loads(next(iter(self.blobs.values()))[0])
        self.assertEqual(evidence["creditor"], {key: value.strip() for key, value in CONFIG.items()})

    def test_registration_preflight_blocks_missing_runtime_stale_text_and_missing_ingress_before_account_creation(self):
        for changes, args, expected in (
            ({"IBAN_ENCRYPTION_KEY": ""}, {}, 503),
            ({}, {"version": "obsolete"}, 409),
            ({}, {"ip": ""}, 503),
        ):
            with self.subTest(expected=expected), patch.dict(os.environ, changes):
                response = self.register(**args)
            self.assertEqual(response.status_code, expected)
            self.assertNotIn("create_customer", self.events)
            self.assertFalse(self.writes)
            self.assertFalse(self.blobs)

    def test_basic_registration_needs_no_mandate_runtime_and_creates_no_bank_record(self):
        with patch.dict(os.environ, {"SHOP_SEPA_REFERENCE_PREFIX": "", "IBAN_ENCRYPTION_KEY": ""}):
            response = self.register(without_bank=True)
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(json.loads(response.get_body())["mandate_application"])
        self.assertEqual(self.db["dl_mandatsstatus"], "kein_mandat")
        self.assertFalse(self.db["dl_iban_encrypted"])
        self.assertFalse(self.blobs)
        self.assertFalse(self.mails)

    def test_registration_reports_unconfirmed_verification_mail_without_undoing_account_or_mandate(self):
        response = self.register(verification_mail_sent=False)
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.get_body())
        self.assertTrue(data["success"])
        self.assertTrue(data["mandate_application"]["success"])
        self.assertFalse(data["verification_mail_sent"])
        self.assertEqual(self.db["dl_mandatsstatus"], "beantragt")
        self.assertEqual(len(self.blobs), 1)
        self.assertFalse(self.mails)

    def test_unconfirmed_registration_mandate_keeps_account_and_encrypted_reservation_recoverable(self):
        self.fail_write = "reserve"
        response = self.register()
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.get_body())
        self.assertTrue(data["success"])
        self.assertFalse(data["mandate_application"]["success"])
        self.assertIn("Registrieren Sie sich nicht erneut", data["mandate_application"]["warning"])
        self.assertEqual(self.process()["mandate_operation"]["phase"], "reserved")
        self.assertNotIn(IBAN, response.get_body().decode())
        self.assertFalse(self.blobs)
        self.verify_email()
        self.assertTrue(self.db["dl_email_verifiziert"])
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(len(self.blobs), 1)
        self.assertEqual(len(self.mails), 1)

    def test_verified_email_stays_confirmed_on_copy_failure_without_automatic_resend(self):
        self.register()
        self.mail_outcome = RuntimeError("fixture private mail failed")
        page = self.verify_email().get_body().decode()
        self.assertTrue(self.db["dl_email_verifiziert"])
        self.assertIn("E-Mail bestätigt", page)
        self.assertIn("Versand Ihrer Mandatskopie ist noch nicht bestätigt", page)
        self.assertEqual(len(self.mails), 1)
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "unknown")
        account.deliver_verified_mandate_copy(self.db["dl_shopkundeid"], "https://dataverse.invalid", {})
        self.assertEqual(len(self.mails), 1)

    def test_email_confirmation_cannot_send_snapshot_to_changed_recipient(self):
        self.register()
        self.db["dl_email"] = "changed@example.invalid"
        page = self.verify_email().get_body().decode()
        self.assertTrue(self.db["dl_email_verifiziert"])
        self.assertIn("Versand Ihrer Mandatskopie ist noch nicht bestätigt", page)
        self.assertFalse(self.mails)

    def test_confirmed_encrypted_reservation_precedes_blob_commit_and_single_automatic_copy(self):
        response = self.apply()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.db["dl_mandatsstatus"], "beantragt")
        self.assertEqual(len(self.blobs), 1)
        self.assertEqual(len(self.mails), 1)
        sequence = [item for item in self.events if item != "read"]
        self.assertEqual(sequence, ["reserve", "dataverse_record", "commit", "verify", "claim", "mail", "result"])
        process = self.process()
        self.assertEqual(process["mail_status"], "angenommen")
        self.assertEqual(process["mandate_operation"]["copy"]["status"], "accepted")
        self.assertTrue(process["mandate_operation"]["snapshot"].startswith("ENCDOC1:"))
        raw = json.dumps(self.writes)
        self.assertNotIn(IBAN, raw)
        self.assertNotIn(IP, raw)
        self.assertNotIn(KEY, raw)
        self.assertNotIn("ENCDOC1:", response.get_body().decode())
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(len(self.mails), 1)

    def test_staff_detail_and_print_read_the_verified_dataverse_snapshot(self):
        self.assertEqual(self.apply().status_code, 200)

        detail = account._staff_mandate_record(self.db, "https://dataverse.invalid", {})
        printed = account._staff_mandate_record(
            self.db, "https://dataverse.invalid", {}, include_iban=True,
        )
        detail_data = json.loads(detail.get_body())
        print_data = json.loads(printed.get_body())

        self.assertEqual(detail_data["nachweis"]["status"], "stored_dataverse_verified")
        self.assertNotIn(IBAN, json.dumps(detail_data))
        self.assertEqual(print_data["mandat"]["iban"], IBAN)

    def test_lost_reservation_confirmation_has_no_blob_or_mail_then_reuses_identical_snapshot(self):
        self.fail_write = "reserve"
        self.assertEqual(self.apply().status_code, 503)
        original = copy.deepcopy(self.process()["mandate_operation"])
        self.assertFalse(self.blobs)
        self.assertFalse(self.mails)
        public = account._public_account(self.db)
        self.assertEqual(public["prozess"]["wiederholungsschluessel"], KEY)
        self.assertEqual(self.apply(ip="198.51.100.18").status_code, 200)
        operation = self.process()["mandate_operation"]
        self.assertEqual(original["id"], operation["id"])
        self.assertEqual(original["snapshot"], operation["snapshot"])
        proof = json.loads(self.blobs[operation["id"]][0])
        self.assertEqual(proof["source_ip"], IP)
        self.assertEqual(account._public_account(self.db)["prozess"]["wiederholungsschluessel"], "")

    def test_unknown_blob_never_commits_or_sends_and_retry_keeps_time_ip_and_text(self):
        self.blob_unknown = True
        self.assertEqual(self.apply().status_code, 503)
        original = copy.deepcopy(self.process()["mandate_operation"])
        self.assertEqual(self.db["dl_mandatsstatus"], "kein_mandat")
        self.assertNotIn("commit", self.events)
        self.assertFalse(self.mails)
        self.blob_unknown = False
        with patch.object(account, "_mandate_config", return_value={**CONFIG, "text": "Unbestätigter neuer Text"}):
            self.assertEqual(self.apply(ip="198.51.100.19").status_code, 200)
        self.assertEqual(original["snapshot"], self.process()["mandate_operation"]["snapshot"])
        self.assertEqual(len(self.blobs), 1)
        self.assertEqual(len(self.mails), 1)

    def test_lost_account_commit_is_reconciled_without_another_blob_upload_or_second_mail(self):
        self.fail_write = "commit"
        self.assertEqual(self.apply().status_code, 503)
        self.assertEqual(self.process()["mandate_operation"]["phase"], "committed")
        self.assertFalse(self.mails)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(self.events.count("dataverse_record"), 1)
        self.assertEqual(len(self.mails), 1)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(len(self.mails), 1)

    def test_unpersisted_commit_retry_reconciles_one_blob_and_commits_same_snapshot(self):
        self.fail_before_write = "commit"
        self.assertEqual(self.apply().status_code, 503)
        original = copy.deepcopy(self.process()["mandate_operation"])
        self.assertEqual(original["phase"], "reserved")
        self.assertFalse(self.mails)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(self.process()["mandate_operation"]["snapshot"], original["snapshot"])
        self.assertEqual(len(self.blobs), 1)
        self.assertEqual(len(self.mails), 1)

    def test_different_key_or_changed_request_never_reuses_existing_reservation(self):
        self.fail_write = "reserve"
        self.apply()
        for key, body in (
            (str(uuid.uuid4()), None),
            (KEY, {"iban": IBAN, "kontoinhaber": "Andere Person", "sepa_zustimmung": True, "sepa_textversion": "fixture-v1"}),
        ):
            with self.subTest(key=key):
                self.assertEqual(self.apply(key=key, body=body).status_code, 409)
        self.assertFalse(self.blobs)
        self.assertFalse(self.mails)

    def test_parallel_withdrawal_after_blob_blocks_commit_and_delivery(self):
        def withdraw():
            process = self.process()
            process.update({"status": "widerrufen", "manual_task": "schapfl_sperren"})
            self.db["dl_mandatsstatus"] = "widerrufen"
            self.update_process(process)
        self.on_blob = withdraw
        self.assertEqual(self.apply().status_code, 409)
        self.assertNotIn("commit", self.events)
        self.assertFalse(self.mails)
        self.assertEqual(self.db["dl_mandatsstatus"], "widerrufen")

    def test_reserved_withdrawal_cancels_key_without_reactivating_or_creating_evidence(self):
        self.fail_write = "reserve"
        self.apply()
        customer, _ = self.load(self.db["dl_shopkundeid"])
        response = account._withdraw_mandate({"confirm": True}, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.process()["mandate_operation"]["phase"], "cancelled")
        self.assertEqual(account._public_account(self.db)["prozess"]["wiederholungsschluessel"], "")
        self.assertEqual(self.apply().status_code, 409)
        self.assertFalse(self.blobs)
        self.assertFalse(self.mails)

    def test_old_committed_key_never_overrides_withdrawal_deletion_rejection_or_changed_email(self):
        self.apply()
        baseline = copy.deepcopy(self.db)
        cases = (
            {"dl_mandatsstatus": "widerrufen", "dl_shopkonto_status": "widerrufen"},
            {"dl_aktiv": False, "dl_konto_status": "loeschung_beantragt", "dl_shopkonto_status": "loeschung_beantragt"},
            {"dl_mandatsstatus": "abgelehnt", "dl_shopkonto_status": "abgelehnt"},
            {"dl_email": "changed@example.invalid"},
        )
        for changes in cases:
            with self.subTest(changes=changes):
                self.db = copy.deepcopy(baseline)
                self.db.update(changes)
                before = copy.deepcopy(self.db)
                response = self.apply()
                self.assertIn(response.status_code, (409, 503))
                self.assertEqual(self.db, before)
                self.assertEqual(len(self.mails), 1)

    def test_unknown_mail_is_visible_after_reload_and_never_automatically_replayed(self):
        self.mail_outcome = RuntimeError(IBAN + " " + IP)
        with self.assertLogs(level="WARNING") as logs:
            response = self.apply()
        self.assertNotIn(IBAN, "\n".join(logs.output))
        self.assertNotIn(IP, "\n".join(logs.output))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(json.loads(response.get_body())["warning"])
        self.assertEqual(self.process()["mail_status"], "unklar")
        public = account._public_account(self.db)
        self.assertEqual(public["prozess"]["mandate_copy_status"], "unknown")
        self.assertTrue(public["prozess"]["warning"])
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(len(self.mails), 1)
        self.assertEqual(self.retry_copy().status_code, 409)
        self.assertEqual(self.retry_copy(checked=True, etag='W/"stale"').status_code, 409)
        self.mail_outcome = True
        self.assertEqual(self.retry_copy(checked=True).status_code, 200)
        self.assertEqual(len(self.mails), 2)
        self.assertEqual(self.retry_copy(checked=True).status_code, 200)
        self.assertEqual(len(self.mails), 2)

    def test_provider_server_error_or_nonaccepted_success_is_unknown_not_retryable_failure(self):
        key = KEY
        for outcome, label in ((False, "Graph API error 500"), (True, "sent"), (False, "opaque provider result")):
            with self.subTest(outcome=outcome, label=label):
                self.mail_outcome, self.mail_label = outcome, label
                response = self.apply(key=key)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "unknown")
                self.assertTrue(json.loads(response.get_body())["warning"])
                count = len(self.mails)
                self.assertEqual(self.apply(key=key).status_code, 200)
                self.assertEqual(len(self.mails), count)
                self.assertEqual(self.retry_copy().status_code, 409)
                process = self.process()
                self.db.update({"dl_mandatsstatus": "widerrufen", "dl_shopkonto_status": "widerrufen"})
                process.update({"status": "widerrufen", "manual_task": ""})
                self.update_process(process)
                key = str(uuid.uuid4())

    def test_lost_sending_claim_and_lost_result_never_cause_automatic_replay(self):
        self.fail_write = "claim"
        self.assertEqual(self.apply().status_code, 503)
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "sending")
        self.assertFalse(self.mails)
        self.assertEqual(self.apply().status_code, 200)
        self.assertFalse(self.mails)
        self.fail_write = "result"
        self.assertEqual(self.retry_copy(checked=True).status_code, 200)
        self.assertEqual(len(self.mails), 1)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(len(self.mails), 1)

    def test_unpersisted_sending_claim_can_resume_pending_once_without_duplicate_mail(self):
        self.fail_before_write = "claim"
        self.assertEqual(self.apply().status_code, 503)
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "pending")
        self.assertFalse(self.mails)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(len(self.mails), 1)

    def test_mail_result_merges_only_its_attempt_and_preserves_parallel_withdrawal(self):
        def withdraw():
            process = self.process()
            process.update({"status": "widerrufen", "manual_task": "schapfl_sperren"})
            self.db.update({"dl_mandatsstatus": "widerrufen", "dl_shopkonto_status": "widerrufen"})
            self.update_process(process)
        self.on_mail = withdraw
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(self.process()["status"], "widerrufen")
        self.assertEqual(self.process()["manual_task"], "schapfl_sperren")
        self.assertEqual(self.db["dl_mandatsstatus"], "widerrufen")
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "accepted")
        self.assertEqual(len(self.mails), 1)

    def test_verified_email_change_blocks_copy_and_receipt_activation(self):
        self.fail_write = "commit"
        self.apply()
        self.db["dl_email"] = "changed@example.invalid"
        self.assertEqual(self.apply().status_code, 503)
        self.assertFalse(self.mails)

    def test_pending_copy_can_be_taken_once_manually_and_stale_claim_cannot_send(self):
        self.fail_write = "commit"
        self.apply()
        stale = self.db["@odata.etag"]
        self.assertEqual(self.retry_copy().status_code, 200)
        self.assertEqual(len(self.mails), 1)
        self.assertEqual(self.retry_copy(etag=stale).status_code, 409)
        self.assertEqual(len(self.mails), 1)

    def test_current_profile_change_cannot_rewrite_reserved_identity_or_bank_snapshot(self):
        self.fail_write = "reserve"
        self.apply()
        original = self.process()["mandate_operation"]["snapshot"]
        self.db["dl_vorname"] = "Geändert"
        self.assertEqual(self.apply().status_code, 409)
        self.assertEqual(self.process()["mandate_operation"]["snapshot"], original)
        self.assertFalse(self.blobs)

    def test_claim_result_cannot_overwrite_a_different_staff_mail_attempt(self):
        def changed_attempt():
            process = self.process()
            process["mandate_operation"]["copy"]["attempt_id"] = str(uuid.uuid4())
            process.update({"status": "abgelehnt", "mail_status": "fehlgeschlagen", "mail_kind": "account_decision"})
            self.db.update({"dl_mandatsstatus": "abgelehnt", "dl_shopkonto_status": "abgelehnt"})
            self.update_process(process)
        self.on_mail = changed_attempt
        response = self.apply()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_body())["status"], "abgelehnt")
        self.assertEqual(self.process()["mail_status"], "fehlgeschlagen")
        self.assertEqual(self.process()["mandate_operation"]["copy"]["status"], "sending")

    def test_activation_requires_existing_blob_exact_snapshot_receipt_and_accepted_copy(self):
        self.mail_outcome = False
        self.apply()
        def approve():
            return account._staff_decision({
                "id": self.db["dl_shopkundeid"], "etag": self.db["@odata.etag"],
                "decision": "approve", "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
            }, "https://dataverse.invalid", {})
        with patch.object(account, "_reserve_number", return_value=None) as number, \
                patch.object(account, "_send_decision_email", return_value="gesendet"), \
                patch.object(account, "_save_mail_status", return_value=None):
            self.assertEqual(approve().status_code, 409)
            number.assert_not_called()
            self.mail_outcome = True
            self.assertEqual(self.retry_copy().status_code, 200)
            blob = self.blobs.pop(next(iter(self.blobs)))
            self.assertEqual(approve().status_code, 503)
            number.assert_not_called()
            operation_id = self.process()["mandate_operation"]["id"]
            self.blobs[operation_id] = blob
            self.assertEqual(approve().status_code, 200)
            number.assert_called_once()
            self.assertEqual(self.db["dl_mandatsstatus"], "aktiv")

    def test_activation_rejects_modified_summary_or_receipt_even_with_accepted_copy(self):
        self.apply()
        baseline = copy.deepcopy(self.db)
        for damage in ("proof", "receipt", "snapshot"):
            with self.subTest(damage=damage):
                self.db = copy.deepcopy(baseline)
                if damage == "proof":
                    proof = json.loads(self.db["dl_sepa_mandat_json"])
                    proof["mandatstext"] = "Nachträglich verändert"
                    self.db["dl_sepa_mandat_json"] = json.dumps(proof)
                else:
                    process = self.process()
                    if damage == "receipt":
                        process["mandate_operation"]["receipt"]["etag"] = '"forged"'
                    else:
                        process["mandate_operation"].pop("snapshot")
                    self.update_process(process)
                with patch.object(account, "_reserve_number") as number:
                    response = account._staff_decision({
                        "id": self.db["dl_shopkundeid"], "etag": self.db["@odata.etag"], "decision": "approve",
                        "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
                    }, "https://dataverse.invalid", {})
                self.assertEqual(response.status_code, 503)
                number.assert_not_called()
                self.assertEqual(self.db["dl_mandatsstatus"], "beantragt")

    def test_deletion_removes_mutable_snapshot_but_never_calls_blob_store(self):
        self.apply()
        original_blobs = copy.deepcopy(self.blobs)
        self.events.clear()
        self.db["dl_konto_status"] = "loeschung_beantragt"
        response = account._staff_decision({
            "id": self.db["dl_shopkundeid"], "etag": self.db["@odata.etag"],
            "decision": "complete_deletion", "grund": "Fixture geprüft",
            "forderungen_geklaert": True, "aufbewahrung_geklaert": True,
            "daten_loeschbar": True, "schapfl_bestaetigt": True,
        }, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("mandate_operation", self.process())
        self.assertEqual(self.blobs, original_blobs)
        self.assertNotIn("verify", self.events)
        self.assertNotIn("dataverse_record", self.events)

    def test_missing_ip_or_untrusted_ip_format_fails_before_any_write(self):
        for ip in ("", "192.0.2.1, 192.0.2.2", "unknown", "192.0.2.17:1234"):
            with self.subTest(ip=ip):
                self.assertEqual(self.apply(ip=ip).status_code, 503)
        self.assertFalse(self.writes)
        self.assertFalse(self.blobs)
        self.assertFalse(self.mails)
        self.assertTrue(mandate_evidence_status(CONFIG)["available"])
        self.assertEqual(load_mandate_runtime_config(CONFIG).trusted_ip_header, "X-Platform-Client-IP")

    def test_TC_SEPA_07_approvals_come_from_stored_configuration_without_shop_sepa_settings(self):
        blank = {name: "" for name in ENV}
        with patch.dict(os.environ, blank):
            runtime = load_mandate_runtime_config(CONFIG)
            self.assertEqual(runtime.approved_text_version, CONFIG["version"])
            self.assertEqual(runtime.approved_creditor_id, CONFIG["creditor_id"])
            self.assertEqual(runtime.reference_prefix, "DL")
            self.assertTrue(mandate_evidence_status(CONFIG)["available"])
            self.assertEqual(self.apply(ip="203.0.113.5:4711", header="X-Forwarded-For").status_code, 200)
            evidence = json.loads(next(iter(self.blobs.values()))[0])
            self.assertEqual(evidence["source_ip"], "203.0.113.5")
            self.assertTrue(evidence["mandate_reference"].startswith("DL"))

    def test_TC_SEPA_07_incomplete_stored_configuration_or_missing_key_stays_blocked(self):
        from shared.shop_mandate_evidence import MandateConfigurationError
        blank = {name: "" for name in ENV}
        with patch.dict(os.environ, blank):
            for key in ("version", "creditor_id"):
                with self.subTest(key=key):
                    config = {**CONFIG, key: ""}
                    self.assertFalse(mandate_evidence_status(config)["available"])
                    with self.assertRaises(MandateConfigurationError):
                        load_mandate_runtime_config(config)
            self.assertFalse(mandate_evidence_status()["available"])
            with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": ""}):
                self.assertFalse(mandate_evidence_status(CONFIG)["available"])

    def test_TC_SEPA_07_explicit_setting_that_differs_from_stored_configuration_blocks(self):
        for name in ("SHOP_SEPA_APPROVED_TEXT_VERSION", "SHOP_SEPA_APPROVED_CREDITOR_ID"):
            with self.subTest(name=name), patch.dict(os.environ, {name: "abweichend"}):
                self.assertFalse(mandate_evidence_status(CONFIG)["available"])
                self.assertIn(self.apply().status_code, (409, 503))
        self.assertFalse(self.writes)
        self.assertFalse(self.blobs)

    def test_TC_SEPA_08_default_header_accepts_platform_forwarded_address_without_port(self):
        from shared.shop_mandate_evidence import verified_ingress_ip
        blank = {name: "" for name in ENV}
        with patch.dict(os.environ, blank):
            runtime = load_mandate_runtime_config(CONFIG)
            self.assertEqual(runtime.trusted_ip_header, "X-Forwarded-For")
            for value, expected in (
                ("203.0.113.5", "203.0.113.5"),
                ("203.0.113.5:4711", "203.0.113.5"),
                ("198.51.100.1, 203.0.113.5:4711", "203.0.113.5"),
                ("[2001:db8::17]:443", "2001:db8::17"),
                ("2001:db8::17", "2001:db8::17"),
            ):
                with self.subTest(value=value):
                    self.assertEqual(verified_ingress_ip({"X-Forwarded-For": value}, runtime), expected)
            for value in ("", "unknown", "203.0.113.5:port", "203.0.113.5%eth0", "a, ", "300.1.1.1"):
                with self.subTest(value=value), self.assertRaises(ValueError):
                    verified_ingress_ip({"X-Forwarded-For": value}, runtime)

    def test_crypto_and_private_mailer_contract_are_required_before_reservation(self):
        with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": ""}):
            self.assertFalse(mandate_evidence_status(CONFIG)["available"])
            self.assertEqual(self.apply().status_code, 503)
        from shared.shop_mandate_evidence import MandateConfigurationError
        with patch.object(account, "_mandate_sender", side_effect=MandateConfigurationError()):
            self.assertEqual(self.apply().status_code, 503)
        self.assertFalse(self.writes)
        self.assertFalse(self.blobs)

    def test_nonopaque_keys_are_rejected_without_writing_or_echoing_them(self):
        for key in (IBAN, IP, "key-containing-personal-data"):
            with self.subTest(key_present=True):
                response = self.apply(key=key)
                self.assertEqual(response.status_code, 400)
                self.assertNotIn(key, response.get_body().decode())
        self.assertFalse(self.writes)
        self.assertFalse(self.blobs)

    def test_public_views_never_expose_snapshot_or_owner_key_to_staff_or_config(self):
        self.fail_write = "reserve"
        self.apply()
        current = copy.deepcopy(self.db)
        with patch.object(account.requests, "get", return_value=SimpleNamespace(status_code=200, json=lambda: {"value": [current]})):
            response = account._staff_queue("https://dataverse.invalid", {})
        for raw in (response.get_body().decode(), json.dumps(account._sepa_view())):
            self.assertNotIn("ENCDOC1:", raw)
            self.assertNotIn(KEY, raw)
            self.assertNotIn(IBAN, raw)
            self.assertNotIn(IP, raw)
        public = account._public_account(self.db)
        self.assertEqual(public["prozess"]["wiederholungsschluessel"], KEY)
        self.assertNotIn("ENCDOC1:", json.dumps(public))

    def test_revoked_completed_key_cannot_authorize_new_grant_but_new_key_can(self):
        self.apply()
        process = self.process()
        process.update({"status": "widerrufen", "manual_task": ""})
        self.db.update({"dl_mandatsstatus": "widerrufen", "dl_shopkonto_status": "widerrufen"})
        self.update_process(process)
        self.assertEqual(account._public_account(self.db)["prozess"]["wiederholungsschluessel"], "")
        self.assertEqual(self.apply().status_code, 409)
        self.assertEqual(self.apply(key=str(uuid.uuid4())).status_code, 200)
        self.assertEqual(len(self.blobs), 2)
        self.assertEqual(len(self.mails), 2)
        process = self.process()
        process.update({"status": "widerrufen", "manual_task": ""})
        self.db.update({"dl_mandatsstatus": "widerrufen", "dl_shopkonto_status": "widerrufen"})
        self.update_process(process)
        self.assertEqual(self.apply(key=KEY).status_code, 409)
        self.assertEqual(len(self.blobs), 2)


if __name__ == "__main__":
    unittest.main()
