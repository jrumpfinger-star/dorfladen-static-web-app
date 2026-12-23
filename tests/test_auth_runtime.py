"""TC-AUTH-F5-01/02: imports, early responses and existing password hashes.

Run with the deployed requirements on the target Linux runtime:
    python tests/test_auth_runtime.py
"""
import importlib.util
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import azure.functions as func
import bcrypt

API = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API))


def load(name):
    spec = importlib.util.spec_from_file_location(name, API / name / "__init__.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class AuthRuntimeTests(unittest.TestCase):
    def test_auth_modules_import_and_options_need_no_credentials(self):
        for name in ("auth-login", "auth-register", "auth-reset", "auth-profile"):
            with self.subTest(name=name):
                module = load(name)
                response = module.main(func.HttpRequest(
                    method="OPTIONS", url="http://localhost/api/" + name, body=b"",
                ))
                self.assertEqual(response.status_code, 200)

    def test_empty_login_is_json_validation_not_runtime_error(self):
        with patch.dict(os.environ, {"SHOP_JWT_SECRET": "test-only-shop-jwt-secret-long-enough-32"}):
            response = load("auth-login").main(func.HttpRequest(
                method="POST", url="http://localhost/api/auth-login", body=b"{}",
            ))
        self.assertEqual(response.status_code, 400)
        self.assertIs(json.loads(response.get_body())["success"], False)

    def test_existing_hash_and_new_hash_remain_compatible(self):
        # Generated with bcrypt 5.0.0, before the Linux-wheel fix.
        old_hash = b"$2b$04$E.LmNsvqb9NaZCOejQh.Suonco2u2fGE5st4GHsRiHc27DRyI542."
        password = b"runtime-test-passwort"
        self.assertTrue(bcrypt.checkpw(password, old_hash))
        self.assertFalse(bcrypt.checkpw(b"anderes-passwort", old_hash))
        new_hash = bcrypt.hashpw(password, bcrypt.gensalt(rounds=4))
        self.assertTrue(bcrypt.checkpw(password, new_hash))
        with self.assertRaises(ValueError):
            bcrypt.hashpw(b"x" * 73, bcrypt.gensalt(rounds=4))

    def test_token_only_verification_checks_current_account_version(self):
        module = load("auth-verify")
        customer = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "@odata.etag": 'W/"9"', "dl_aktiv": True, "dl_email_verifiziert": False,
        }
        with patch.object(module, "get_token", return_value="fixture"), \
                patch.object(module.requests, "get", return_value=Mock(status_code=200, json=lambda: {"value": [customer]})) as get, \
                patch.object(module.requests, "patch", return_value=Mock(status_code=204)) as save:
            response = module.main(func.HttpRequest(
                method="GET", url="http://localhost/api/auth-verify", params={"token": "token-only"}, body=b"",
            ))
        self.assertIn("E-Mail bestätigt", response.get_body().decode())
        self.assertNotIn("dl_email eq", get.call_args.args[0])
        self.assertEqual(save.call_args.kwargs["headers"]["If-Match"], 'W/"9"')

    def test_token_only_password_reset_is_conditional_on_current_account(self):
        module = load("auth-reset")
        customer = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "@odata.etag": 'W/"9"', "dl_aktiv": True,
            "dl_reset_token": json.dumps({"token": "token-only", "expiry": "2099-01-01T00:00:00Z"}),
        }
        with patch.object(module.requests, "get", return_value=Mock(status_code=200, json=lambda: {"value": [customer]})), \
                patch.object(module.requests, "patch", return_value=Mock(status_code=204)) as save, \
                patch.object(module, "_hash_password", return_value="fixture-hash"):
            response = module._confirm_reset({"token": "token-only", "passwort": "fixture-password"}, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(save.call_args.kwargs["headers"]["If-Match"], 'W/"9"')
        self.assertEqual(save.call_args.kwargs["json"]["dl_reset_token"], "")

    def test_invalid_reset_expiry_never_changes_password(self):
        module = load("auth-reset")
        customer = {
            "dl_shopkundeid": "fixture", "dl_aktiv": True,
            "dl_reset_token": json.dumps({"token": "token-only", "expiry": "invalid"}),
        }
        with patch.object(module.requests, "get", return_value=Mock(status_code=200, json=lambda: {"value": [customer]})), \
                patch.object(module.requests, "patch") as save:
            response = module._confirm_reset({"token": "token-only", "passwort": "fixture-password"}, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 400)
        save.assert_not_called()

    def test_failed_reset_token_storage_never_sends_a_success_email(self):
        module = load("auth-reset")
        customer = {"dl_shopkundeid": "fixture", "dl_aktiv": True, "@odata.etag": 'W/"1"'}
        with patch.object(module.requests, "get", return_value=Mock(status_code=200, json=lambda: {"value": [customer]})), \
                patch.object(module.requests, "patch", return_value=Mock(status_code=412)), \
                patch.object(module, "_send_reset_email") as send:
            response = module._request_reset({"email": "anna@example.invalid"}, "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        send.assert_not_called()

    def test_staff_password_reset_requires_auth_before_dataverse_access(self):
        module = load("auth-reset")
        for token in ("", "wrong"):
            with self.subTest(token=token), patch.dict(os.environ, {
                "CMS_AUTH_TOKEN": "fixture-staff-token", "CMS_AUTH_ENFORCE": "false",
            }), patch.object(module, "get_token") as credentials:
                response = module.main(func.HttpRequest(
                    method="POST", url="http://localhost/api/auth-reset",
                    headers={"X-CMS-Auth": token},
                    body=b'{"action":"admin-reset","kunde_id":"fixture","passwort":"fixture-password"}',
                ))
            self.assertEqual(response.status_code, 401)
            credentials.assert_not_called()

    def test_staff_password_reset_preserves_version_checks_and_deleted_account_lock(self):
        module = load("auth-reset")
        body = {"kunde_id": "00000000-0000-0000-0000-000000000001", "passwort": "fixture-password"}
        for state, expected in (("aktiv", 200), ("loeschung_beantragt", 409), ("geloescht", 409)):
            customer = {"dl_aktiv": True, "dl_konto_status": state, "@odata.etag": 'W/"4"'}
            with self.subTest(state=state), patch.object(module.requests, "get", return_value=Mock(status_code=200, json=lambda: customer)), \
                    patch.object(module.requests, "patch", return_value=Mock(status_code=204)) as save, \
                    patch.object(module, "_hash_password", return_value="fixture-hash"):
                response = module._admin_reset(body, "https://dataverse.invalid", {})
            self.assertEqual(response.status_code, expected)
            if expected == 200:
                self.assertEqual(save.call_args.kwargs["headers"]["If-Match"], 'W/"4"')
            else:
                save.assert_not_called()


if __name__ == "__main__":
    unittest.main()
