import importlib.util
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import azure.functions as func


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))

spec = importlib.util.spec_from_file_location(
    "shop_notify_test_api", ROOT / "api" / "shop-notify" / "__init__.py"
)
shop_notify_api = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = shop_notify_api
spec.loader.exec_module(shop_notify_api)


def request(payload):
    return func.HttpRequest(
        method="POST",
        url="https://example.test/api/shop-notify",
        headers={},
        params={},
        route_params={},
        body=json.dumps(payload).encode("utf-8"),
    )


class ShopNotifyTests(unittest.TestCase):
    def setUp(self):
        self.contact = {
            "name": "Dorfladen Test",
            "adresse": "Dorfplatz 1",
            "telefon": "08000",
            "email": "laden@example.test",
            "shop_url": "https://example.test/shop",
        }
        push_patch = patch("shared.push.send_push_notification", return_value={"sent": 0})
        origin_patch = patch("shared.urls.get_public_origin", return_value="https://example.test")
        push_patch.start()
        origin_patch.start()
        self.addCleanup(push_patch.stop)
        self.addCleanup(origin_patch.stop)

    @patch.object(shop_notify_api, "get_contact_info")
    @patch.object(shop_notify_api, "send_email")
    def test_missing_items_email_contains_updated_positions_and_sum(self, send_email, contact):
        contact.return_value = self.contact
        send_email.return_value = (True, "sent")

        response = shop_notify_api.main(request({
            "type": "missing_items",
            "bestellnummer": "DL-TEST-1",
            "kunde_email": "kunde@example.test",
            "missing_items": ["Käse"],
            "positionen": [{
                "bezeichnung": "Brot",
                "menge": 1,
                "einheit": "Stk",
                "einzelpreis": 3,
                "positionspreis": 3,
            }],
            "gesamtsumme": 3,
        }))

        result = json.loads(response.get_body())
        self.assertTrue(result["email_sent"])
        self.assertIn("email_sent:kunde@example.test", result["notifications"])
        positions_html = send_email.call_args.args[4]
        self.assertIn("Aktualisierte Bestellung", positions_html)
        self.assertIn("Brot", positions_html)
        self.assertIn("Aktualisierte Summe", positions_html)
        self.assertIn("3,00 €", positions_html)

    @patch.object(shop_notify_api, "get_contact_info")
    @patch.object(shop_notify_api, "send_email")
    def test_reports_mail_failure_for_conscious_retry(self, send_email, contact):
        contact.return_value = self.contact
        send_email.return_value = (False, "Graph API error 503")

        response = shop_notify_api.main(request({
            "type": "cancelled",
            "bestellnummer": "DL-TEST-2",
            "kunde_email": "kunde@example.test",
            "storno_grund": "Korrektur",
        }))

        result = json.loads(response.get_body())
        self.assertFalse(result["email_sent"])
        self.assertEqual(result["email_error"], "Graph API error 503")
        self.assertTrue(any(item.startswith("email_failed:") for item in result["notifications"]))

    @patch.object(shop_notify_api, "get_contact_info")
    @patch.object(shop_notify_api, "send_email")
    def test_ready_message_uses_selected_pickup_slot(self, send_email, contact):
        contact.return_value = self.contact
        send_email.return_value = (True, "sent")

        shop_notify_api.main(request({
            "type": "ready",
            "bestellnummer": "DL-TEST-3",
            "kunde_email": "kunde@example.test",
            "abholdatum": "2025-01-02",
            "abhol_zeitslot": {"period": "nm", "von": "16:30", "bis": "19:00"},
        }))

        email_body = send_email.call_args.args[3]
        self.assertIn("Nachmittag (16:30–19:00 Uhr)", email_body)
        self.assertNotIn("vormittags", email_body)


if __name__ == "__main__":
    unittest.main()
