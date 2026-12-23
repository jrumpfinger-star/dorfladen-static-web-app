"""TC-AUTH-F5-01/02: imports, early responses and existing password hashes.

Run with the deployed requirements on the target Linux runtime:
    python tests/test_auth_runtime.py
"""
import importlib.util
import json
import sys
import unittest
from pathlib import Path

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


if __name__ == "__main__":
    unittest.main()
