import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

API = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API))

import requests  # noqa: E402
from shared import shop_konto  # noqa: E402

MISSING = Mock(status_code=400, text="Could not find a property named 'dl_konto_status' on type 'Microsoft.Dynamics.CRM.dl_shopkunde'.")
OK = Mock(status_code=200, text="{}")


class SchemaFallbackTests(unittest.TestCase):
    def test_url_select_retries_without_workflow_columns_only(self):
        url = "https://dv/api/data/v9.2/dl_shopkundes?$filter=dl_email eq 'a@b.de'&$select=dl_shopkundeid,dl_aktiv,dl_konto_status"
        with patch("requests.get", side_effect=[MISSING, OK]) as get:
            response = shop_konto.get_customer_records(requests, url, {"h": "1"})
        self.assertIs(response, OK)
        retried = get.call_args_list[1].args[0]
        self.assertIn("$select=dl_shopkundeid,dl_aktiv", retried)
        self.assertNotIn("dl_konto_status", retried)
        self.assertIn("$filter=dl_email eq 'a@b.de'", retried)

    def test_params_select_retries_without_workflow_columns(self):
        with patch("requests.get", side_effect=[MISSING, OK]) as get:
            shop_konto.get_customer_records(requests, "https://dv/x", {}, params={"$select": "dl_email,dl_shopkonto_status,dl_mandatsstatus"})
        self.assertEqual(get.call_args_list[1].kwargs["params"]["$select"], "dl_email,dl_mandatsstatus")

    def test_other_errors_and_success_are_not_retried(self):
        for first in (OK, Mock(status_code=400, text="Bad filter"), Mock(status_code=500, text="Could not find a property")):
            with self.subTest(status=first.status_code), patch("requests.get", return_value=first) as get:
                self.assertIs(shop_konto.get_customer_records(requests, "https://dv/x?$select=dl_konto_status", {}), first)
            self.assertEqual(get.call_count, 1)

    def test_missing_columns_never_grant_shopping(self):
        customer = {"dl_aktiv": True, "dl_email_verifiziert": True}
        self.assertTrue(shop_konto.account_can_login(customer))
        self.assertFalse(shop_konto.account_can_shop(customer))


if __name__ == "__main__":
    unittest.main()
