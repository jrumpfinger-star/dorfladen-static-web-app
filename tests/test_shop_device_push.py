import importlib.util
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import azure.functions as func

API = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API))
SPEC = importlib.util.spec_from_file_location("shop_device_push", API / "push-subscribe" / "__init__.py")
subscribe = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(subscribe)


class ShopDevicePushTests(unittest.TestCase):
    def request(self):
        return func.HttpRequest(
            method="POST", url="https://fixture.invalid/api/push-subscribe",
            headers={"X-Shop-Token": "fixture"}, params={}, body=json.dumps({
                "email": "spoofed@example.invalid", "categories": ["bestellung"],
                "subscription": {"endpoint": "https://push.invalid/fixture", "keys": {}},
                "device_id": "fixture-device",
            }).encode(),
        )

    def test_authenticated_device_uses_account_email_and_preserves_categories(self):
        account = Mock(status_code=200)
        account.json.return_value = {"dl_email": "account@example.invalid", "dl_aktiv": True, "dl_konto_status": "aktiv"}
        existing = Mock(status_code=200)
        existing.json.return_value = {"value": [{"dl_seiteninhaltid": "fixture", "dl_wert": json.dumps({
            "categories": ["news"], "email": "old@example.invalid", "device_id": "fixture-device",
        })}]}
        with patch.object(subscribe, "get_headers", return_value={}), patch.object(subscribe, "_resolve_entity_set", return_value="dl_seiteninhalts"), \
                patch.object(subscribe, "decode_customer_token", return_value={"sub": "00000000-0000-0000-0000-000000000001", "email": "account@example.invalid"}), \
                patch.object(subscribe, "get_customer_records", return_value=account), patch.object(subscribe.requests, "get", return_value=existing), \
                patch.object(subscribe.requests, "patch", return_value=Mock(status_code=204)) as write:
            response = subscribe.main(self.request())
        self.assertEqual(response.status_code, 200)
        saved = json.loads(write.call_args.kwargs["json"]["dl_wert"])
        self.assertEqual(saved["email"], "account@example.invalid")
        self.assertEqual(saved["categories"], ["news", "bestellung"])
        self.assertEqual(saved["device_id"], "fixture-device")

    def test_foreign_or_blocked_account_cannot_register_device(self):
        for email, active, expected in [("other@example.invalid", True, 401), ("account@example.invalid", False, 403)]:
            account = Mock(status_code=200)
            account.json.return_value = {"dl_email": email, "dl_aktiv": active, "dl_konto_status": "aktiv"}
            with self.subTest(email=email, active=active), patch.object(subscribe, "get_headers", return_value={}), \
                    patch.object(subscribe, "_resolve_entity_set", return_value="dl_seiteninhalts"), \
                    patch.object(subscribe, "decode_customer_token", return_value={"sub": "00000000-0000-0000-0000-000000000001", "email": "account@example.invalid"}), \
                    patch.object(subscribe, "get_customer_records", return_value=account), patch.object(subscribe.requests, "patch") as write:
                response = subscribe.main(self.request())
            self.assertEqual(response.status_code, expected)
            write.assert_not_called()
