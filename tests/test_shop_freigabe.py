import importlib.util
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import azure.functions as func

API = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API))


def load(name, folder):
    spec = importlib.util.spec_from_file_location(name, API / folder / "__init__.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


approval = load("shop_freigabe_workflow", "shop-freigabe")
images = load("shop_image_workflow", "werbebilder")


class Response:
    def __init__(self, value=None, status=200):
        self.value = value or {}
        self.status_code = status
        self.text = ""

    def json(self):
        return self.value


class ShopApprovalTests(unittest.TestCase):
    def test_staff_auth_precedes_article_reads_and_writes(self):
        for method in ("GET", "POST", "DELETE"):
            with self.subTest(method=method), patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture"}), \
                    patch.object(approval, "get_token") as token:
                result = approval.main(func.HttpRequest(
                    method=method, url="http://localhost/api/shop-freigabe", body=b"{}"
                ))
            self.assertEqual(result.status_code, 401)
            token.assert_not_called()

    def test_date_can_be_cleared_without_changing_master_price(self):
        with patch.object(approval.requests, "get", return_value=Response({
            "value": [{"dl_shopfreigabeid": "fixture-id"}]
        })), patch.object(approval.requests, "patch", return_value=Response(status=204)) as save:
            result = approval._upsert_freigabe("https://dataverse.invalid", {}, {
                "strichcode": "80001", "aktiv": True, "gueltig_bis": None,
                "kurzfristig": True, "verfuegbare_tage": "1,2",
            })
        self.assertEqual(result["status"], "updated")
        payload = save.call_args.kwargs["json"]
        self.assertIsNone(payload["dl_gueltig_bis"])
        self.assertEqual(payload["dl_verfuegbare_tage"], "1,2")
        self.assertNotIn("preis", payload)

    def test_failed_existing_record_lookup_never_creates_duplicate_approval(self):
        with patch.object(approval.requests, "get", return_value=Response(status=503)), \
                patch.object(approval.requests, "post") as save:
            result = approval._upsert_freigabe("https://dataverse.invalid", {}, {"strichcode": "80001"})
        self.assertEqual(result["status"], "error")
        save.assert_not_called()

    def test_invalid_article_properties_never_read_or_write_dataverse(self):
        cases = [
            None, "80001", {"strichcode": 80001},
            {"strichcode": "80001", "aktiv": "false"},
            {"strichcode": "80001", "kurzfristig": 1},
            {"strichcode": "80001", "gueltig_bis": "2026-02-30"},
            {"strichcode": "80001", "verfuegbare_tage": "0,7"},
            {"strichcode": "80001", "verfuegbare_tage": [1, 2]},
        ]
        with patch.object(approval.requests, "get") as get, patch.object(approval.requests, "post") as save:
            for item in cases:
                with self.subTest(item=item):
                    result = approval._upsert_freigabe("https://dataverse.invalid", {}, item)
                    self.assertEqual(result["status"], "error")
            get.assert_not_called()
            save.assert_not_called()

    def test_invalid_request_body_is_explicitly_rejected(self):
        for body in ([], {"items": "80001"}, {"items": []}):
            with self.subTest(body=body), patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture"}), \
                    patch.object(approval, "get_token", return_value="fixture"), \
                    patch.object(approval.requests, "get") as get:
                response = approval.main(func.HttpRequest(
                    method="POST", url="http://localhost/api/shop-freigabe",
                    headers={"X-CMS-Auth": "fixture"}, body=json.dumps(body).encode(),
                ))
            self.assertEqual(response.status_code, 400)
            get.assert_not_called()

    def test_delete_read_failure_is_not_reported_as_missing(self):
        with patch.object(approval.requests, "get", return_value=Response(status=503)), \
                patch.object(approval.requests, "delete") as delete:
            result = approval._delete_freigabe("https://dataverse.invalid", {}, "80001")
        self.assertEqual(result["status"], "error")
        delete.assert_not_called()

    def test_incomplete_paginated_read_is_an_error_not_an_empty_or_partial_list(self):
        with patch.object(approval.requests, "get", side_effect=[
            Response({"value": [{"id": "one"}], "@odata.nextLink": "https://dataverse.invalid/next"}),
            Response(status=503),
        ]):
            with self.assertRaises(RuntimeError):
                approval._fetch_all_pages("https://dataverse.invalid/first", {})

    def test_image_delete_is_staff_protected_even_when_global_enforcement_is_off(self):
        with patch.dict(os.environ, {"CMS_AUTH_TOKEN": "fixture", "CMS_AUTH_ENFORCE": "false"}), \
                patch.object(images, "get_headers") as headers:
            response = images.main(func.HttpRequest(
                method="POST", url="http://localhost/api/werbebilder",
                body=b'{"dl_artikelnummer":"80001","loeschen":true}',
            ))
        self.assertEqual(response.status_code, 401)
        headers.assert_not_called()

    def test_failed_image_delete_remains_visible_and_does_not_clear_cache(self):
        with patch.object(images, "get_graph_token", return_value="fixture"), \
                patch.object(images.requests, "get", return_value=Response({"id": "specific-image"})), \
                patch.object(images.requests, "delete", return_value=Response(status=503)), \
                patch.object(images.requests, "patch") as clear:
            response = images._delete_custom_image("80001", "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        self.assertFalse(json.loads(response.get_body())["success"])
        clear.assert_not_called()


if __name__ == "__main__":
    unittest.main()
