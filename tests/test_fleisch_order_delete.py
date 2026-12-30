import importlib.util
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import azure.functions as func

API = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API))
SPEC = importlib.util.spec_from_file_location("fleisch_order_delete", API / "fleisch-order" / "__init__.py")
fleisch_order = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(fleisch_order)

ORDER_ID = "00000000-0000-0000-0000-000000000001"


def delete_request(body, token="fixture-token"):
    return func.HttpRequest(
        method="DELETE", url="http://localhost/api/fleisch-order",
        headers={"X-CMS-Auth": token}, body=body,
    )


class FleischOrderDeleteTests(unittest.TestCase):
    def test_delete_requires_staff_token_before_dataverse_access(self):
        with patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture-token"}), \
                patch.object(fleisch_order, "get_token") as credentials:
            response = fleisch_order.main(delete_request(b'{"id":"%s"}' % ORDER_ID.encode(), token="wrong"))
        self.assertEqual(response.status_code, 401)
        credentials.assert_not_called()

    def test_delete_rejects_non_uuid_ids_and_never_builds_a_url_from_them(self):
        with patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture-token"}), \
                patch.object(fleisch_order, "get_token", return_value="dv"), \
                patch.object(fleisch_order.requests, "delete") as remove:
            response = fleisch_order.main(delete_request(b'{"id":"1)?$filter=x"}'))
        self.assertEqual(response.status_code, 400)
        remove.assert_not_called()

    def test_delete_removes_exactly_the_requested_record(self):
        with patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture-token"}), \
                patch.object(fleisch_order, "get_token", return_value="dv"), \
                patch.object(fleisch_order.requests, "delete", return_value=Mock(status_code=204)) as remove:
            response = fleisch_order.main(delete_request(b'{"id":"%s"}' % ORDER_ID.encode()))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(remove.call_args.args[0].endswith(f"({ORDER_ID})"))

    def test_delete_failure_is_reported_not_hidden(self):
        with patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture-token"}), \
                patch.object(fleisch_order, "get_token", return_value="dv"), \
                patch.object(fleisch_order.requests, "delete", return_value=Mock(status_code=500)):
            response = fleisch_order.main(delete_request(b'{"id":"%s"}' % ORDER_ID.encode()))
        self.assertEqual(response.status_code, 502)


if __name__ == "__main__":
    unittest.main()
