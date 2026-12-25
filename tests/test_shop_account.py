import importlib.util
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import azure.functions as func

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "api"
sys.path.insert(0, str(API))

SPEC = importlib.util.spec_from_file_location("shop_account_workflow", API / "shop-account" / "__init__.py")
shop_account = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = shop_account
SPEC.loader.exec_module(shop_account)


class Response:
    status_code = 200
    text = ""

    def __init__(self, value):
        self.value = value

    def json(self):
        return self.value


class ShopAccountWorkflowTests(unittest.TestCase):
    def preferences_request(self, body=None, etag=None):
        return func.HttpRequest(
            method="POST" if body is not None else "GET",
            url="https://example.test/api/shop-account",
            headers={"X-Shop-Token": "fixture", **({"If-Match": etag} if etag else {})},
            params={"action": "notification_preferences"},
            body=json.dumps(body).encode() if body is not None else b"",
        )

    def test_notification_preferences_authenticated_read_defaults_and_saved_choice(self):
        for choice in (None, {"email": False, "push": True}):
            process = {"version": 1, "ereignisse": []}
            if choice is not None:
                process["notification_preferences"] = choice
            customer = self.customer(
                dl_email="kunde@example.test", dl_shopkonto_prozess_json=json.dumps(process),
            )
            with patch.object(shop_account, "_customer_claims", return_value={
                "sub": customer["dl_shopkundeid"], "email": customer["dl_email"],
            }), patch.object(shop_account, "get_token", return_value="fixture"), \
                    patch.object(shop_account, "_refresh_stored_sepa"), \
                    patch.object(shop_account, "_load_customer", return_value=(customer, None)):
                result = shop_account.main(self.preferences_request())
            self.assertEqual(result.status_code, 200)
            account = json.loads(result.get_body())["account"]
            self.assertEqual(account["notification_preferences"], choice or {"email": True, "push": True})
            self.assertEqual(account["etag"], customer["@odata.etag"])
        with patch.object(shop_account, "_customer_claims", return_value=None), \
                patch.object(shop_account, "get_token") as token:
            self.assertEqual(shop_account.main(self.preferences_request()).status_code, 401)
        token.assert_not_called()

    def test_notification_preferences_save_preserves_process_and_uses_etag(self):
        original = {
            "version": 7, "ereignisse": [{"typ": "fixture"}], "status": "freigegeben",
            "mandate_operation": {"phase": "committed", "copy": {"status": "accepted"}},
            "other": {"nested": [1, 2]},
        }
        customer = self.customer(dl_shopkonto_prozess_json=json.dumps(original))
        choice = {"email": False, "push": True}
        saved = {**customer, "@odata.etag": 'W/"2"',
                 "dl_shopkonto_prozess_json": json.dumps({**original, "notification_preferences": choice})}
        with patch.object(shop_account.requests, "patch", return_value=type("Saved", (), {"status_code": 204})()) as save, \
                patch.object(shop_account, "_load_customer", return_value=(saved, None)), \
                patch.object(shop_account, "_send_decision_email") as send:
            result = shop_account._save_notification_preferences(
                self.preferences_request({}, customer["@odata.etag"]),
                {"notification_preferences": choice}, customer, "https://dataverse.invalid", {},
            )
        self.assertEqual(result.status_code, 200)
        payload = save.call_args.kwargs["json"]
        self.assertEqual(set(payload), {"dl_shopkonto_prozess_json"})
        self.assertEqual(json.loads(payload["dl_shopkonto_prozess_json"]), {**original, "notification_preferences": choice})
        self.assertEqual(save.call_args.kwargs["headers"]["If-Match"], customer["@odata.etag"])
        self.assertEqual(json.loads(result.get_body())["account"]["etag"], 'W/"2"')
        send.assert_not_called()

    def test_notification_preferences_reject_invalid_values_and_stale_version(self):
        for choice in (None, {}, {"email": False, "push": False}, {"email": 1, "push": False},
                       {"email": True, "push": "false"}, {"email": True}, {"email": True, "push": True, "extra": True}):
            with self.subTest(choice=choice), patch.object(shop_account.requests, "patch") as save:
                result = shop_account._save_notification_preferences(
                    self.preferences_request({}), {"notification_preferences": choice},
                    self.customer(), "https://dataverse.invalid", {},
                )
            self.assertEqual(result.status_code, 400)
            save.assert_not_called()
        with patch.object(shop_account.requests, "patch") as save:
            result = shop_account._save_notification_preferences(
                self.preferences_request({}, 'W/"stale"'),
                {"notification_preferences": {"email": True, "push": False}},
                self.customer(), "https://dataverse.invalid", {},
            )
        self.assertEqual(result.status_code, 409)
        save.assert_not_called()

    def test_notification_preferences_storage_conflicts_and_failures_never_claim_success(self):
        for customer, status, expected in ((self.customer(), 412, 409), (self.customer(), 500, 503),
                                            (self.customer(**{"@odata.etag": ""}), 204, 503),
                                            (self.customer(dl_shopkonto_prozess_json="[]"), 204, 503)):
            with self.subTest(expected=expected), \
                    patch.object(shop_account.requests, "patch", return_value=type("Saved", (), {"status_code": status})()), \
                    patch.object(shop_account, "_load_customer") as reload:
                result = shop_account._save_notification_preferences(
                    self.preferences_request({}), {"notification_preferences": {"email": True, "push": False}},
                    customer, "https://dataverse.invalid", {},
                )
            self.assertEqual(result.status_code, expected)
            reload.assert_not_called()

    def test_number_change_preserves_reservations_and_only_saves_number_and_audit(self):
        customer = self.customer()
        with patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                patch.object(shop_account, "_reserve_number", return_value=None) as reserve, \
                patch.object(shop_account.requests, "patch", return_value=type("Saved", (), {"status_code": 204})()) as save, \
                patch.object(shop_account.requests, "delete") as delete, \
                patch.object(shop_account, "_send_decision_email") as send:
            response = shop_account._staff_decision({
                "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                "decision": "change_number", "schapfl_kundennummer": "00054321",
                "schapfl_bestaetigt": True, "grund": "Zuordnung geprüft",
            }, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([call.args[0] for call in reserve.call_args_list], ["00012345", "00054321"])
        payload = save.call_args.kwargs["json"]
        self.assertEqual(set(payload), {"dl_schapfl_kundennummer", "dl_shopkonto_prozess_json"})
        self.assertEqual(payload["dl_schapfl_kundennummer"], "00054321")
        self.assertEqual(save.call_args.kwargs["headers"]["If-Match"], customer["@odata.etag"])
        process = json.loads(payload["dl_shopkonto_prozess_json"])
        self.assertEqual(process["status"], "freigegeben")
        self.assertEqual(process["ereignisse"][-1]["alte_nummer"], "00012345")
        self.assertEqual(process["ereignisse"][-1]["neue_nummer"], "00054321")
        self.assertEqual(process["ereignisse"][-1]["grund"], "Zuordnung geprüft")
        delete.assert_not_called()
        send.assert_not_called()

    def test_number_change_invalid_or_locked_requests_never_reserve_or_save(self):
        cases = [
            ({}, {"schapfl_kundennummer": value}) for value in ("", "abc", "1" * 51, "00012345")
        ] + [
            ({}, {"schapfl_bestaetigt": False}), ({}, {"grund": ""}),
            ({}, {"etag": 'W/"stale"'}),
            ({"dl_konto_status": "loeschung_beantragt"}, {}),
            ({"dl_konto_status": "geloescht"}, {}),
            ({"dl_schapfl_kundennummer": ""}, {}),
        ]
        for overrides, body in cases:
            customer = self.customer(**overrides)
            with self.subTest(overrides=overrides, body=body), \
                    patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                    patch.object(shop_account, "_reserve_number") as reserve, \
                    patch.object(shop_account, "_save_customer") as save:
                response = shop_account._staff_decision({
                    "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                    "decision": "change_number", "schapfl_kundennummer": "00054321",
                    "schapfl_bestaetigt": True, "grund": "Geprüft", **body,
                }, "https://dataverse.invalid", {})
            self.assertIn(response.status_code, (400, 409))
            reserve.assert_not_called()
            save.assert_not_called()

    def test_number_change_reservation_and_save_errors_are_returned_without_email(self):
        for old_error, new_error, save_error in ((409, None, None), (None, 409, None), (None, 503, None), (None, None, 409)):
            customer = self.customer()
            error = lambda status: shop_account._error("Fixture: Änderung nicht gespeichert.", status) if status else None
            with self.subTest(old_error=old_error, new_error=new_error, save_error=save_error), \
                    patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                    patch.object(shop_account, "_reserve_number", side_effect=[error(old_error), error(new_error)]), \
                    patch.object(shop_account, "_save_customer", return_value=error(save_error)) as save, \
                    patch.object(shop_account, "_send_decision_email") as send:
                response = shop_account._staff_decision({
                    "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                    "decision": "change_number", "schapfl_kundennummer": "00054321",
                    "schapfl_bestaetigt": True, "grund": "Geprüft",
                }, "https://dataverse.invalid", {})
            self.assertEqual(response.status_code, old_error or new_error or save_error)
            if old_error or new_error:
                save.assert_not_called()
            send.assert_not_called()

    def number_metadata(self):
        return Response({"Keys": [{"KeyAttributes": ["dl_nummer"], "EntityKeyIndexStatus": "Active"}]})

    def test_iban_storage_preserves_data_and_distinguishes_configuration_and_runtime_errors(self):
        from cryptography.fernet import Fernet
        from shared import shop_konto

        with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii")}):
            stored = shop_konto.encrypt_iban("DE89 3704 0044 0532 0130 00")
            self.assertTrue(stored.startswith("ENC2:"))
            self.assertEqual(shop_konto.decrypt_iban(stored), "DE89370400440532013000")
            with self.assertRaisesRegex(ValueError, "could not be decrypted"):
                shop_konto.decrypt_iban("ENC2:invalid")
            with patch.object(shop_konto, "_iban_cipher", side_effect=RuntimeError("fixture failure")):
                with self.assertRaisesRegex(RuntimeError, "fixture failure"):
                    shop_konto.decrypt_iban(stored)
        with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": ""}):
            with self.assertRaises(shop_konto.ConfigurationError):
                shop_konto.decrypt_iban(stored)

    def customer(self, **overrides):
        return {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "@odata.etag": 'W/"1"',
            "dl_aktiv": True, "dl_konto_status": "aktiv",
            "dl_email_verifiziert": True, "dl_shopkonto_status": "freigegeben",
            "dl_mandatsstatus": "aktiv", "dl_schapfl_kundennummer": "00012345",
            "dl_shopkonto_prozess_json": '{"version":1,"status":"freigegeben","ereignisse":[]}',
            **overrides,
        }

    def pending_customer(self, **overrides):
        return self.customer(
            dl_shopkonto_status="beantragt", dl_mandatsstatus="beantragt",
            dl_iban_encrypted="ENC2:fixture",
            dl_sepa_mandat_json=json.dumps({
                "mandatsstatus": "beantragt", "zustimmung_erfasst": True,
                "text_version": "fixture-v1", "mandatstext": "Ausschließlich Fixture-Mandat.",
            }),
            **overrides,
        )

    def test_approval_is_blocked_before_reservation_save_or_email_without_verified_evidence(self):
        customer = self.pending_customer()
        original = dict(customer)
        with patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                patch.object(shop_account, "_reserve_number") as reserve, \
                patch.object(shop_account, "_save_customer") as save, \
                patch.object(shop_account, "_send_decision_email") as send:
            response = shop_account._staff_decision({
                "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                "decision": "approve", "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
            }, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(json.loads(response.get_body())["code"], "mandate_evidence_blocked")
        self.assertEqual(customer, original)
        reserve.assert_not_called()
        save.assert_not_called()
        send.assert_not_called()

    def test_incomplete_or_corrupt_application_never_reserves_a_number(self):
        for mandate in ('{}', '{"zustimmung_erfasst":true}', '{', '[]'):
            customer = self.pending_customer()
            customer["dl_sepa_mandat_json"] = mandate
            with self.subTest(mandate=mandate), patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                    patch.object(shop_account, "_reserve_number") as reserve:
                response = shop_account._staff_decision({
                    "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                    "decision": "approve", "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
                }, "https://dataverse.invalid", {})
            self.assertIn(response.status_code, (409, 503))
            reserve.assert_not_called()

    def test_staff_queue_never_returns_encrypted_iban_or_raw_mandate_json(self):
        customer = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "@odata.etag": 'W/"1"',
            "dl_email": "kunde@example.com",
            "dl_vorname": "Anna",
            "dl_nachname": "Beispiel",
            "dl_iban_encrypted": "ENC2:must-not-leak",
            "dl_sepa_mandat_json": json.dumps({"iban_masked": "DE89 **** **** 3000"}),
            "dl_shopkonto_prozess_json": '{"version":1,"ereignisse":[]}',
        }
        with patch.object(shop_account.requests, "get", return_value=Response({"value": [customer]})):
            response = shop_account._staff_queue("https://dataverse.invalid", {})

        payload = json.loads(response.get_body())
        serialized = json.dumps(payload)
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("ENC2:", serialized)
        self.assertNotIn("dl_iban_encrypted", serialized)
        self.assertNotIn("dl_sepa_mandat_json", serialized)
        self.assertIn("DE89 **** **** 3000", serialized)

    def test_staff_decision_rejects_stale_etag_before_number_reservation(self):
        customer = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "@odata.etag": 'W/"current"',
        }
        with patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                patch.object(shop_account, "_reserve_number") as reserve:
            response = shop_account._staff_decision({
                "id": customer["dl_shopkundeid"],
                "etag": 'W/"stale"',
                "decision": "approve",
                "schapfl_bestaetigt": True,
                "schapfl_kundennummer": "00012345",
            }, "https://dataverse.invalid", {})

        self.assertEqual(response.status_code, 409)
        reserve.assert_not_called()

    def test_deletion_request_immediately_disables_account_and_tokens(self):
        customer = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "dl_shopkonto_prozess_json": '{"version":1,"ereignisse":[]}',
        }
        saved = {}

        def capture_save(record, values, *args):
            saved.update(values)
            return None

        with patch.object(shop_account, "_save_customer", side_effect=capture_save):
            response = shop_account._request_deletion(
                {"confirm": True}, customer, "https://dataverse.invalid", {}
            )

        self.assertEqual(response.status_code, 200)
        self.assertIs(saved["dl_aktiv"], False)
        self.assertEqual(saved["dl_konto_status"], "loeschung_beantragt")
        self.assertEqual(saved["dl_verify_token"], "")
        self.assertEqual(saved["dl_reset_token"], "")

    def test_withdrawal_blocks_card_and_keeps_number_for_manual_schapfl_task(self):
        customer = self.customer()
        with patch.object(shop_account, "_save_customer", return_value=None) as save:
            response = shop_account._withdraw_mandate(
                {"confirm": True}, customer, "https://dataverse.invalid", {}
            )
        self.assertEqual(response.status_code, 200)
        changed = {**customer, **save.call_args.args[1]}
        self.assertFalse(shop_account._public_account(changed)["einkaufsberechtigt"])
        self.assertEqual(shop_account._public_account(changed)["schapfl_kundennummer"], "")
        self.assertEqual(changed["dl_schapfl_kundennummer"], "00012345")
        self.assertEqual(json.loads(changed["dl_shopkonto_prozess_json"])["manual_task"], "schapfl_sperren")

    def test_deletion_needs_all_documented_checks_before_any_write(self):
        customer = self.customer(dl_konto_status="loeschung_beantragt")
        with patch.object(shop_account, "_save_customer") as save:
            response = shop_account._staff_task({
                "decision": "complete_deletion", "grund": "Prüfung offen",
                "forderungen_geklaert": True,
            }, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 409)
        save.assert_not_called()

    def test_completed_deletion_anonymizes_customer_only_and_preserves_audit(self):
        customer = self.customer(dl_konto_status="loeschung_beantragt")
        with patch.object(shop_account, "_save_customer", return_value=None) as save:
            response = shop_account._staff_task({
                "decision": "complete_deletion", "grund": "Belege getrennt aufbewahrt, Prüfung abgeschlossen",
                "forderungen_geklaert": True, "aufbewahrung_geklaert": True,
                "daten_loeschbar": True, "schapfl_bestaetigt": True,
            }, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        saved = save.call_args.args[1]
        self.assertFalse(saved["dl_aktiv"])
        self.assertEqual(saved["dl_konto_status"], "geloescht")
        self.assertEqual(saved["dl_iban_encrypted"], "")
        self.assertEqual(saved["dl_passwort_hash"], "")
        self.assertEqual(json.loads(saved["dl_shopkonto_prozess_json"])["manual_task"], "")
        self.assertIn("@konto.invalid", saved["dl_email"])
        save.assert_called_once()

    def test_unknown_mail_outcome_cannot_resend_without_explicit_review(self):
        customer = self.customer(dl_shopkonto_prozess_json='{"version":1,"mail_status":"unklar","ereignisse":[]}')
        with patch.object(shop_account, "_save_customer") as save, \
                patch.object(shop_account, "_send_decision_email") as send:
            response = shop_account._staff_task({
                "decision": "retry_mail", "grund": "Bitte erneut senden",
            }, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 409)
        send.assert_not_called()
        save.assert_not_called()

    def test_manual_retry_keeps_leading_zero_number_and_exposes_status_save_failure(self):
        customer = self.customer(dl_shopkonto_prozess_json='{"version":1,"mail_status":"unklar","ereignisse":[]}')
        with patch.object(shop_account, "_save_customer", return_value=None), \
                patch.object(shop_account, "_send_decision_email", return_value="gesendet") as send, \
                patch.object(shop_account, "_save_mail_status", return_value=shop_account._error("Konflikt", 409)):
            response = shop_account._staff_task({
                "decision": "retry_mail", "grund": "Provider geprüft: keine Zustellung",
                "zustellung_geprueft": True,
            }, customer, "https://dataverse.invalid", {})
        data = json.loads(response.get_body())
        self.assertEqual(response.status_code, 200)
        self.assertTrue(data["warning"])
        self.assertEqual(send.call_args.args[2], "00012345")

    def test_schapfl_completion_preserves_withdrawal_and_is_versioned(self):
        customer = self.customer(
            dl_mandatsstatus="widerrufen", dl_shopkonto_status="widerrufen",
            dl_shopkonto_prozess_json='{"version":1,"status":"widerrufen","manual_task":"schapfl_sperren","ereignisse":[]}',
        )
        with patch.object(shop_account, "_save_customer", return_value=None) as save:
            response = shop_account._staff_task({
                "decision": "complete_schapfl", "grund": "Manuell in Schapfl gesperrt",
                "schapfl_bestaetigt": True,
            }, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        changed = {**customer, **save.call_args.args[1]}
        self.assertFalse(shop_account._public_account(changed)["einkaufsberechtigt"])
        self.assertEqual(json.loads(changed["dl_shopkonto_prozess_json"])["manual_task"], "")

    def test_public_mandate_config_reads_only_the_settings_record_never_customer_data(self):
        with patch.object(shop_account, "_mandate_config", return_value={"version": ""}), \
                patch.object(shop_account, "get_token", return_value="dv"), \
                patch.object(shop_account, "_refresh_stored_sepa") as refresh, \
                patch.object(shop_account, "_load_customer") as customer:
            response = shop_account.main(func.HttpRequest(
                method="GET", url="http://localhost/api/shop-account?scope=config",
                params={"scope": "config"}, body=b"",
            ))
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(json.loads(response.get_body())["mandat"])
        refresh.assert_called_once()
        customer.assert_not_called()

    def test_saved_sepa_settings_override_app_settings(self):
        stored = {"creditor_id": "DE98ZZZ09999999999", "creditor_name": "Gespeichert", "creditor_address": "Weg 1, 12345 Ort", "text": "T" * 100, "version": "v1"}
        with patch.dict(os.environ, {"SHOP_SEPA_CREDITOR_NAME": "Aus Umgebung", "SHOP_SEPA_CREDITOR_ID": "XX00ZZZ0"}), \
                patch.dict(shop_account._SEPA_STORED, {"values": stored}):
            config = shop_account._mandate_config()
        self.assertEqual(config["creditor_name"], "Gespeichert")
        self.assertEqual(config["creditor_id"], "DE98ZZZ09999999999")

    def test_invalid_sepa_settings_are_rejected_without_any_write(self):
        body = {"creditor_id": "falsch", "creditor_name": "A", "creditor_address": "x", "text": "kurz"}
        with patch.object(shop_account.requests, "post") as post, patch.object(shop_account.requests, "patch") as patch_call:
            response = shop_account._save_sepa_config(body, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 400)
        post.assert_not_called()
        patch_call.assert_not_called()

    def test_valid_sepa_settings_are_saved_with_generated_version_and_normalized_id(self):
        body = {"creditor_id": "de98 zzz 09999999999", "creditor_name": "Dorfladen Oberornau UG", "creditor_address": "Hauptstraße 1, 12345 Oberornau", "text": "Ich ermächtige den Dorfladen. " * 5}
        saved = type("Saved", (), {"status_code": 201})()
        with patch.object(shop_account, "_read_stored_sepa", return_value=({}, "", "dl_seiteninhalts")), \
                patch.object(shop_account.requests, "post", return_value=saved) as post, \
                patch.dict(shop_account._SEPA_STORED, {"values": {}, "loaded_at": 0.0}):
            response = shop_account._save_sepa_config(body, "https://dataverse.invalid", {})
            config = shop_account._mandate_config()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(config["creditor_id"], "DE98ZZZ09999999999")
        self.assertTrue(config["version"].startswith("v"))
        self.assertEqual(json.loads(post.call_args.kwargs["json"]["dl_wert"])["creditor_id"], "DE98ZZZ09999999999")

    def test_staff_auth_is_required_before_any_dataverse_access(self):
        for method, params in (
            ("GET", {"scope": "staff"}),
            ("GET", {"scope": "sepa_config"}),
            ("GET", {"scope": "mandate", "id": "fixture"}),
            ("GET", {"scope": "mandate_print", "id": "fixture"}),
            ("PATCH", {}),
        ):
            with self.subTest(method=method), patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture-staff"}), \
                    patch.object(shop_account, "get_token") as token:
                response = shop_account.main(func.HttpRequest(
                    method=method, url="http://localhost/api/shop-account",
                    params=params, body=b'{"decision":"approve"}',
                ))
            self.assertEqual(response.status_code, 401)
            token.assert_not_called()

    def test_duplicate_number_is_idempotent_only_for_same_customer(self):
        for status in (400, 409, 412):
            response = Response({})
            response.status_code = status
            for customer_id, expected in (("same", None), ("other", 409)):
                with self.subTest(status=status, owner=customer_id), \
                        patch.object(shop_account.requests, "post", return_value=response), \
                        patch.object(shop_account.requests, "get", side_effect=[self.number_metadata(), Response({
                            "value": [{"dl_nummer": "00012345", "dl_shopkundeid": customer_id}]
                        })]):
                    error = shop_account._reserve_number("00012345", "same", "https://dataverse.invalid", {})
                self.assertEqual(error.status_code if error else None, expected)

    def test_apply_retry_is_idempotent_and_does_not_store_or_encrypt_again(self):
        customer = self.customer(
            dl_mandatsstatus="beantragt",
            dl_telefon="000", dl_strasse="Fixture 1", dl_plz="00000", dl_ort="Fixture",
            dl_shopkonto_prozess_json='{"version":1,"idempotency_key":"same-key","ereignisse":[]}',
        )
        request = func.HttpRequest(method="POST", url="http://localhost/api/shop-account",
                                   headers={"Idempotency-Key": "same-key"}, body=b"")
        with patch.object(shop_account, "_mandate_config", return_value={
            "version": "v1", "text": "Test", "creditor_id": "Test",
            "creditor_name": "Test", "creditor_address": "Test",
        }), patch("shared.shop_konto.encrypt_iban") as encrypt, \
                patch.object(shop_account, "_save_customer") as save:
            response = shop_account._apply_mandate(request, {
                "sepa_textversion": "v1", "sepa_zustimmung": True,
            }, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.get_body())
        self.assertTrue(data["idempotent"])
        self.assertEqual(data["nachweis"]["status"], "blocked")
        self.assertEqual(data["nachweis"]["copy_delivery"]["status"], "not_documented")
        encrypt.assert_not_called()
        save.assert_not_called()

    def test_apply_without_usable_encryption_key_explains_storage_failure_without_saving(self):
        customer = self.customer(
            dl_mandatsstatus="widerrufen",
            dl_telefon="000", dl_strasse="Fixture 1", dl_plz="00000", dl_ort="Fixture",
        )
        request = func.HttpRequest(
            method="POST", url="http://localhost/api/shop-account",
            headers={"Idempotency-Key": "fixture-key"}, body=b"",
        )
        for key in ("", "invalid"):
            with self.subTest(key_present=bool(key)), \
                    patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": key}), \
                    patch.object(shop_account, "_mandate_config", return_value={
                        "version": "v1", "text": "Test", "creditor_id": "Test",
                        "creditor_name": "Test", "creditor_address": "Test",
                    }), patch.object(shop_account, "_save_customer") as save:
                response = shop_account._apply_mandate(request, {
                    "sepa_textversion": "v1", "sepa_zustimmung": True,
                    "iban": "DE89370400440532013000", "kontoinhaber": "Fixture",
                }, customer, "https://dataverse.invalid", {})
            data = json.loads(response.get_body())
            self.assertEqual(response.status_code, 503)
            self.assertFalse(data["success"])
            self.assertIn("sichere Speicherung", data["error"])
            self.assertIn("Dorfladen", data["error"])
            self.assertNotIn("DE89370400440532013000", response.get_body().decode())
            save.assert_not_called()

    def test_encryption_alone_cannot_bypass_evidence_gate_or_overwrite_existing_draft(self):
        customer = self.customer(
            dl_mandatsstatus="widerrufen",
            dl_vorname="Anna", dl_nachname="Beispiel", dl_email="anna@example.invalid",
            dl_telefon="000", dl_strasse="Fixture 1", dl_plz="00000", dl_ort="Fixture",
            dl_sepa_mandat_json='{"historischer_antrag":"unverändert"}',
            dl_iban_encrypted="ENC2:existing",
        )
        original = dict(customer)
        request = func.HttpRequest(
            method="POST", url="http://localhost/api/shop-account",
            headers={"Idempotency-Key": "fixture-key", "X-Forwarded-For": "192.0.2.17"}, body=b"",
        )
        with patch("shared.shop_konto.encrypt_iban", return_value="ENC2:new") as encrypt, \
                patch.object(shop_account, "_mandate_config", return_value={
                    "version": "v1", "text": "Test", "creditor_id": "Test",
                    "creditor_name": "Test", "creditor_address": "Test",
                }), patch.object(shop_account, "_save_customer") as save, \
                patch.object(shop_account.logging, "log") as log, \
                patch.object(shop_account.logging, "exception") as log_exception:
            body = {
                "sepa_textversion": "v1", "sepa_zustimmung": True,
                "iban": "DE89370400440532013000", "kontoinhaber": "Fixture",
            }
            response = shop_account._apply_mandate(request, body, customer, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        data = json.loads(response.get_body())
        self.assertFalse(data["success"])
        self.assertEqual(data["nachweis"]["copy_delivery"]["status"], "not_queued")
        self.assertTrue(data["nachweis"]["blockers"])
        self.assertNotIn("DE89370400440532013000", response.get_body().decode())
        self.assertNotIn("192.0.2.17", response.get_body().decode())
        self.assertEqual(customer, original)
        self.assertEqual(body["iban"], "DE89370400440532013000")
        encrypt.assert_not_called()
        save.assert_not_called()
        log.assert_not_called()
        log_exception.assert_not_called()

    def test_complete_text_configuration_does_not_claim_available_storage_or_delivery(self):
        config = {
            "version": "v1", "text": "Fixture exact text", "creditor_id": "Fixture",
            "creditor_name": "Fixture", "creditor_address": "Fixture",
        }
        with patch.object(shop_account, "_mandate_config", return_value=config), \
                patch.object(shop_account, "get_token", return_value=None):
            public = shop_account._public_account(self.customer())
            staff_config = shop_account._sepa_view()
            response = shop_account.main(func.HttpRequest(
                method="GET", url="http://localhost/api/shop-account",
                params={"scope": "config"}, body=b"",
            ))
        self.assertFalse(public["sepa_antrag_verfuegbar"])
        self.assertTrue(public["einkaufsberechtigt"])
        self.assertFalse(staff_config["verfuegbar"])
        data = json.loads(response.get_body())
        self.assertFalse(data["verfuegbar"])
        self.assertEqual(data["mandat"], config)
        self.assertEqual(data["nachweis"]["status"], "blocked")

    def test_staff_mandate_detail_is_snapshot_only_and_masks_iban(self):
        customer = self.customer(
            dl_shopkonto_status="beantragt", dl_mandatsstatus="beantragt",
            dl_sepa_mandat_json=json.dumps({
                "zustimmung_erfasst": True,
                "mandatsstatus": "beantragt",
                "zahlungspflichtiger_name": "Historischer Name",
                "zahlungspflichtiger_strasse": "Damals 1",
                "zahlungspflichtiger_plz": "12345",
                "zahlungspflichtiger_ort": "Beispielort",
                "zahlungspflichtiger_email": "damals@example.invalid",
                "kontoinhaber": "Historischer Kontoinhaber",
                "iban_masked": "DE89 **** **** 3000",
                "mandatstext": "Bestätigter Text",
            }),
            dl_vorname="Aktueller Name", dl_strasse="Heute 9",
            dl_iban_encrypted="ENC2:must-not-leak",
        )
        response = shop_account._staff_mandate_record(customer)
        payload = json.loads(response.get_body())
        serialized = json.dumps(payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(payload["mandat"]["zahlungspflichtiger_name"], "Historischer Name")
        self.assertEqual(payload["mandat"]["zahlungspflichtiger_strasse"], "Damals 1")
        self.assertEqual(payload["mandat"]["status_beim_antrag"], "beantragt")
        self.assertEqual(payload["mandat"]["iban_maskiert"], "DE89 **** **** 3000")
        self.assertEqual(payload["nachweis"]["status"], "legacy_unverified")
        self.assertFalse(payload["nachweis"]["immutable_storage_verified"])
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertNotIn("ENC2:", serialized)
        self.assertNotIn('"iban":', serialized)
        self.assertNotIn("Aktueller Name", serialized)
        self.assertNotIn("Heute 9", serialized)

    def test_staff_mandate_print_is_only_path_that_returns_decrypted_iban(self):
        from cryptography.fernet import Fernet
        from shared.shop_konto import encrypt_iban

        iban = "DE89370400440532013000"
        customer = self.customer(
            dl_shopkonto_status="beantragt", dl_mandatsstatus="beantragt", dl_iban_encrypted="",
            dl_sepa_mandat_json=json.dumps({
                "zustimmung_erfasst": True,
                "iban_masked": "DE89 **** **** 3000",
                "mandatstext": "Bestätigter Text",
            }),
        )
        with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii")}):
            customer["dl_iban_encrypted"] = encrypt_iban(iban)
            detail = json.loads(shop_account._staff_mandate_record(customer).get_body())
            print_record = json.loads(shop_account._staff_mandate_record(customer, include_iban=True).get_body())
        self.assertNotIn(iban, json.dumps(detail))
        self.assertEqual(print_record["mandat"]["iban"], iban)

    def test_staff_mandate_routes_authenticate_then_load_requested_customer(self):
        from cryptography.fernet import Fernet
        from shared.shop_konto import encrypt_iban

        iban = "DE89370400440532013000"
        customer = self.customer(
            dl_shopkonto_status="beantragt", dl_mandatsstatus="beantragt", dl_iban_encrypted="",
            dl_sepa_mandat_json=json.dumps({
                "zustimmung_erfasst": True,
                "iban_masked": "DE89 **** **** 3000",
                "mandatstext": "Fixture-Beleg",
            }),
        )
        with patch.dict(os.environ, {"IBAN_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii")}), \
                patch("shared.auth.admin_auth_required", return_value=None), \
                patch.object(shop_account, "get_token", return_value="fixture-dv"), \
                patch.object(shop_account, "_refresh_stored_sepa"), \
                patch.object(shop_account, "_load_customer", return_value=(customer, None)) as load_customer:
            customer["dl_iban_encrypted"] = encrypt_iban(iban)
            responses = {}
            for scope in ("mandate", "mandate_print"):
                request = func.HttpRequest(
                    method="GET", url=f"http://localhost/api/shop-account?scope={scope}",
                    headers={"X-CMS-Auth": "fixture-staff"},
                    params={"scope": scope, "id": customer["dl_shopkundeid"]}, body=b"",
                )
                responses[scope] = shop_account.main(request)
        details = json.loads(responses["mandate"].get_body())
        printed = json.loads(responses["mandate_print"].get_body())
        self.assertEqual(responses["mandate"].status_code, 200)
        self.assertEqual(responses["mandate_print"].status_code, 200)
        self.assertNotIn(iban, json.dumps(details))
        self.assertEqual(printed["mandat"]["iban"], iban)
        self.assertEqual(load_customer.call_count, 2)

    def test_deleted_customer_cannot_be_reactivated_by_profile_update(self):
        customer = self.customer(dl_konto_status="loeschung_beantragt")
        with patch.object(shop_account, "_save_customer") as save:
            response = shop_account._staff_profile(
                {"profil": {"aktiv": True}}, customer, "https://dataverse.invalid", {}
            )
        self.assertEqual(response.status_code, 409)
        save.assert_not_called()

    def test_existing_cms_profile_route_uses_shared_version_and_deletion_guards(self):
        admin_spec = importlib.util.spec_from_file_location("shop_admin_workflow", API / "shop-admin" / "__init__.py")
        admin = importlib.util.module_from_spec(admin_spec)
        admin_spec.loader.exec_module(admin)
        for state, expected in (("aktiv", 200), ("loeschung_beantragt", 409), ("geloescht", 409)):
            customer = self.customer(dl_konto_status=state)
            request = func.HttpRequest(
                method="PATCH", url="https://local.invalid/api/shop-admin",
                body=json.dumps({"id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"], "aktiv": False}).encode(),
            )
            with self.subTest(state=state), patch.dict(sys.modules, {"shop-account": shop_account}), \
                    patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                    patch.object(shop_account, "_save_customer", return_value=None) as save:
                response = admin._patch_kunde(request, "https://dataverse.invalid", {})
            self.assertEqual(response.status_code, expected)
            if expected == 200:
                self.assertIs(save.call_args.args[1]["dl_aktiv"], False)
            else:
                save.assert_not_called()

    def test_failed_rejection_save_never_sends_email(self):
        customer = self.pending_customer()
        with patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                patch.object(shop_account, "_reserve_number", return_value=None), \
                patch.object(shop_account, "_save_customer", return_value=shop_account._error("Konflikt", 409)), \
                patch.object(shop_account, "_send_decision_email") as send:
            response = shop_account._staff_decision({
                "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                "decision": "reject", "grund": "Fixture Ablehnung",
            }, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 409)
        send.assert_not_called()

    def test_staff_queue_reads_all_pages_and_does_not_hide_corrupted_processes(self):
        with patch.object(shop_account.requests, "get", side_effect=[
            Response({"value": [self.customer()], "@odata.nextLink": "https://dataverse.invalid/api/data/v9.2/next"}),
            Response({"value": [self.customer(dl_shopkonto_prozess_json="{")]}),
        ]) as get:
            response = shop_account._staff_queue("https://dataverse.invalid", {})
        data = json.loads(response.get_body())
        self.assertEqual(len(data["kunden"]), 2)
        self.assertIn("Ungültige", data["kunden"][1]["prozess"]["fehler"])
        self.assertNotIn("$top", get.call_args_list[0].kwargs["params"])
        self.assertIsNone(get.call_args_list[1].kwargs["params"])

    def test_failed_staff_queue_page_never_returns_partial_success(self):
        failure = Response({})
        failure.status_code = 503
        with patch.object(shop_account.requests, "get", side_effect=[
            Response({"value": [self.customer()], "@odata.nextLink": "https://dataverse.invalid/api/data/v9.2/next"}),
            failure,
        ]):
            response = shop_account._staff_queue("https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("kunden", json.loads(response.get_body()))

    def test_new_number_uses_atomic_post_with_active_unique_key(self):
        response = Response({})
        response.status_code = 204
        with patch.object(shop_account.requests, "get", return_value=self.number_metadata()), \
                patch.object(shop_account.requests, "post", return_value=response) as save, \
                patch.object(shop_account.requests, "patch") as upsert:
            result = shop_account._reserve_number("00012345", "fixture", "https://dataverse.invalid", {})
        self.assertIsNone(result)
        self.assertTrue(save.call_args.args[0].endswith("/dl_shopkundennummers"))
        self.assertEqual(save.call_args.kwargs["json"], {"dl_nummer": "00012345", "dl_shopkundeid": "fixture"})
        upsert.assert_not_called()

    def test_staff_queue_reports_actual_shopping_permission_for_status_filter(self):
        released = self.customer()
        blocked = self.customer(dl_shopkundeid="blocked", dl_aktiv=False)
        with patch.object(shop_account.requests, "get", return_value=Response({"value": [released, blocked]})):
            response = shop_account._staff_queue("https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        customers = json.loads(response.get_body())["kunden"]
        self.assertIs(customers[0]["einkaufsberechtigt"], True)
        self.assertIs(customers[1]["einkaufsberechtigt"], False)

    def test_number_creation_is_blocked_without_verified_active_unique_key(self):
        for keys in ([], [{"KeyAttributes": ["dl_nummer"], "EntityKeyIndexStatus": "Pending"}],
                     [{"KeyAttributes": ["dl_shopkundeid"], "EntityKeyIndexStatus": "Active"}]):
            with self.subTest(keys=keys), \
                    patch.object(shop_account.requests, "get", return_value=Response({"Keys": keys})), \
                    patch.object(shop_account.requests, "post") as create:
                result = shop_account._reserve_number("00012345", "fixture", "https://dataverse.invalid", {})
            self.assertEqual(result.status_code, 503)
            create.assert_not_called()

    def test_evidence_gate_prevents_uniqueness_queries_creation_and_approval(self):
        customer = self.pending_customer()
        unavailable = Response({})
        unavailable.status_code = 503
        with patch.object(shop_account, "_load_customer", return_value=(customer, None)), \
                patch.object(shop_account.requests, "get", return_value=unavailable) as get, \
                patch.object(shop_account.requests, "post") as create, \
                patch.object(shop_account, "_save_customer") as save, \
                patch.object(shop_account, "_send_decision_email") as send:
            response = shop_account._staff_decision({
                "id": customer["dl_shopkundeid"], "etag": customer["@odata.etag"],
                "decision": "approve", "schapfl_bestaetigt": True, "schapfl_kundennummer": "00012345",
            }, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        get.assert_not_called()
        create.assert_not_called()
        save.assert_not_called()
        send.assert_not_called()


if __name__ == "__main__":
    unittest.main()
