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
    def test_long_push_reason_is_bounded_and_directs_to_complete_account_details(self):
        with patch.object(shop_notify_api, "get_contact_info", return_value=self.contact):
            message = shop_notify_api._render_notification({
                "type": "cancelled", "bestellnummer": "TEST-1",
                "storno_grund": "Lieferung ausgeblieben. " * 30,
            })
        self.assertLessEqual(len(message["push"]["body"]), 420)
        self.assertIn("Details im Kundenkonto", message["push"]["body"])
        self.assertIn("Lieferung ausgeblieben.", message["push"]["body"])

    def test_shop_templates_escape_customer_data_and_work_without_svg_icons(self):
        with patch.object(shop_notify_api, "get_contact_info", return_value=self.contact):
            message = shop_notify_api._render_notification({
                "type": "missing_items", "bestellnummer": "TEST-1", "kunde_name": "<Kunde>",
                "delivery_changes": ["Brot: bestellt 5 → geliefert 3; Grund: <nicht verfügbar>"],
                "positionen": [{"bezeichnung": "<Brot>", "menge": 3, "einheit": "Stk", "positionspreis": 6}],
                "gesamtsumme": 6,
            })
            html = shop_notify_api.build_shop_email_html(message)
        self.assertIn("&lt;Kunde&gt;", html)
        self.assertIn("&lt;Brot&gt;", html)
        self.assertIn("&lt;nicht verfügbar&gt;", html)
        self.assertNotIn("<svg", html)
        self.assertNotIn("display:flex", html)
        self.assertIn("6,00 €", html)
        self.assertIn('href="https://example.test/shop"', html)
        self.assertIn("Grund:", message["push"]["body"])

    def test_cancelled_message_includes_reason_without_unverified_refund_claim(self):
        with patch.object(shop_notify_api, "get_contact_info", return_value=self.contact):
            message = shop_notify_api._render_notification({
                "type": "cancelled", "bestellnummer": "TEST-2", "storno_grund": "Lieferung ausgeblieben",
            })
        self.assertIn("Lieferung ausgeblieben", message["body"])
        self.assertIn("Lieferung ausgeblieben", message["push"]["body"])
        self.assertNotIn("nichts berechnet", message["body"])
        self.assertIn("nicht mehr erforderlich", message["body"])

    def test_acceptance_is_distinct_from_checkout_receipt(self):
        with patch.object(shop_notify_api, "get_contact_info", return_value=self.contact):
            receipt = shop_notify_api._render_notification({"type": "confirmation", "bestellnummer": "TEST-1"})
            accepted = shop_notify_api._render_notification({"type": "accepted", "bestellnummer": "TEST-1"})
        self.assertIn("separat", receipt["body"])
        self.assertNotIn("beginnen in Kürze", receipt["body"])
        self.assertIn("angenommen", accepted["subject"])
        self.assertIn("unser Team", accepted["body"])
        self.assertNotEqual(receipt["push"]["title"], accepted["push"]["title"])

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

    def test_sensitive_email_retains_complete_attachment_without_logging_private_data(self):
        private_document = "Mandatskopie\nIBAN: DE89370400440532013000\n"
        contact = {
            "mailbox": "service@example.invalid", "name": "Fixture",
            "reply_to": "service@example.invalid",
        }
        for status in (202, 400, 503):
            with self.subTest(status=status), \
                    patch.object(shop_notify_api, "get_graph_token", return_value="fixture"), \
                    patch.object(shop_notify_api, "get_contact_info", return_value=contact), \
                    patch.object(shop_notify_api, "build_email_html", return_value="fixture"), \
                    patch.object(shop_notify_api.requests, "post") as send, \
                    self.assertLogs(level="INFO") as logs:
                send.return_value.status_code = status
                send.return_value.text = private_document
                result = shop_notify_api.send_email(
                    "private@example.invalid", "Private Fixture", "Private subject", "Fixture",
                    sensitive=True, mit_shop_link=False,
                    attachments=[{
                        "name": "Mandatskopie.txt", "content": private_document.encode("utf-8"),
                        "type": "text/plain; charset=utf-8",
                    }],
                )
            import base64
            message = send.call_args.kwargs["json"]["message"]
            attachment = message["attachments"][0]
            self.assertEqual(base64.b64decode(attachment["contentBytes"]).decode(), private_document)
            self.assertNotIn("ccRecipients", message)
            self.assertEqual(result, (True, "accepted") if status == 202 else (False, f"Graph API error {status}"))
            for value in ("private@example.invalid", "Private subject", "DE89370400440532013000"):
                self.assertNotIn(value, "\n".join(logs.output))
                self.assertNotIn(value, str(result))

    def test_sensitive_email_rejects_an_extra_copy_before_provider_access(self):
        with patch.object(shop_notify_api, "get_graph_token") as token:
            with self.assertRaises(ValueError):
                shop_notify_api.send_email(
                    "private@example.invalid", "Fixture", "Fixture", "Fixture",
                    sensitive=True, kopie_an_laden=True,
                )
        token.assert_not_called()

    @patch.object(shop_notify_api, "get_contact_info")
    @patch.object(shop_notify_api, "send_email")
    def test_missing_items_email_contains_updated_positions_and_sum(self, send_email, contact):
        contact.return_value = self.contact
        send_email.return_value = (True, "sent")

        message = shop_notify_api._render_notification({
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
        })
        positions_html = message["positions_html"]
        self.assertIn("Aktualisierte Bestellung", positions_html)
        self.assertIn("Brot", positions_html)
        self.assertIn("Aktualisierte Summe", positions_html)
        self.assertIn("3,00 €", positions_html)

    @patch.object(shop_notify_api, "get_contact_info")
    @patch.object(shop_notify_api, "send_email")
    def test_reports_mail_failure_for_conscious_retry(self, send_email, contact):
        contact.return_value = self.contact
        send_email.return_value = (False, "Graph API error 503")

        result = shop_notify_api._email_provider({
            "type": "cancelled",
            "bestellnummer": "DL-TEST-2",
            "kunde_email": "kunde@example.test",
            "kunde_name": "",
            "storno_grund": "Korrektur",
        })
        self.assertEqual(result["status"], "unknown")
        self.assertIn("unbekannt", result["error"])

    @patch.object(shop_notify_api, "get_contact_info")
    @patch.object(shop_notify_api, "send_email")
    def test_ready_message_uses_selected_pickup_slot(self, send_email, contact):
        contact.return_value = self.contact
        send_email.return_value = (True, "sent")

        message = shop_notify_api._render_notification({
            "type": "ready",
            "bestellnummer": "DL-TEST-3",
            "kunde_email": "kunde@example.test",
            "abholdatum": "2025-01-02",
            "abhol_zeitslot": {"period": "nm", "von": "16:30", "bis": "19:00"},
        })
        email_body = message["body"]
        self.assertIn("Nachmittag (16:30–19:00 Uhr)", email_body)
        self.assertNotIn("vormittags", email_body)


if __name__ == "__main__":
    unittest.main()
