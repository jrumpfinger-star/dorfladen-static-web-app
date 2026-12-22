"""Environment-isolated cms-config feature flags without Dataverse access."""

import importlib.util
import json
import os
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch


try:
    import azure.functions  # noqa: F401
except ImportError:
    azure = types.ModuleType("azure")
    functions = types.ModuleType("azure.functions")

    class HttpResponse:
        def __init__(self, body="", status_code=200, mimetype=None, headers=None):
            self.body = body
            self.status_code = status_code
            self.mimetype = mimetype
            self.headers = headers or {}

    functions.HttpResponse = HttpResponse
    azure.functions = functions
    sys.modules.setdefault("azure", azure)
    sys.modules["azure.functions"] = functions

try:
    import msal  # noqa: F401
except ImportError:
    sys.modules["msal"] = types.ModuleType("msal")

API_DIR = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API_DIR))
MODULE_PATH = API_DIR / "cms-config" / "__init__.py"
SPEC = importlib.util.spec_from_file_location("cms_config_handler", MODULE_PATH)
cms_config = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cms_config)


class FakeRequest:
    def __init__(self, method, url, body=None, params=None, headers=None):
        self.method = method
        self.url = url
        self.headers = headers or {}
        self.params = params or {}
        self._body = body

    def get_json(self):
        return self._body


class FakeResponse:
    def __init__(self, status_code, payload=None, text=""):
        self.status_code = status_code
        self.payload = payload or {}
        self.text = text

    def json(self):
        return self.payload


def response_json(response):
    body = response.body if hasattr(response, "body") else response.get_body()
    if isinstance(body, bytes):
        body = body.decode("utf-8")
    return json.loads(body)


class CmsConfigFeatureFlagTests(unittest.TestCase):
    def setUp(self):
        self.env = ("DV_DEFAULT_URL", "https://dataverse.example", {}, "dl_seiteninhalts")
        self.env_patch = patch.object(cms_config, "_find_env_and_entity_set", return_value=self.env)
        self.env_patch.start()
        self.addCleanup(self.env_patch.stop)
        self.auth_patch = patch.dict(os.environ, {"CMS_AUTH_ENFORCE": "0"})
        self.auth_patch.start()
        self.addCleanup(self.auth_patch.stop)

    def get_config(self, url, items, params=None):
        req = FakeRequest("GET", url, params=params)
        result = FakeResponse(200, {"value": items})
        with patch.object(cms_config.requests, "get", return_value=result):
            response = cms_config.main(req)
        return response_json(response)

    def test_TC_F1_01_to_03_known_hosts_and_untrusted_selector(self):
        for host in (
            "proud-dune-05a8bb803.7.azurestaticapps.net",
            "witty-island-064f9d903.westeurope.7.azurestaticapps.net",
            "dorfladen-test",
            "localhost",
            "127.0.0.1",
        ):
            with self.subTest(host=host):
                req = FakeRequest("POST", "https://" + host + "/api/cms-config")
                self.assertTrue(cms_config._is_dev_test_request(req))
                self.assertEqual(cms_config._feature_flags_storage_key(req), "feature_flags_dev")

        for url in (
            "https://kind-pebble-072605b03.7.azurestaticapps.net/api/cms-config",
            "https://www.dorfladen-oberornau.de/api/cms-config",
            "https://unknown.example/api/cms-config?environment=dev",
        ):
            with self.subTest(url=url):
                req = FakeRequest("POST", url, params={"environment": "dev"})
                self.assertFalse(cms_config._is_dev_test_request(req))
                self.assertEqual(cms_config._feature_flags_storage_key(req), "feature_flags")

        forwarded = FakeRequest(
            "GET",
            "https://internal-functions.azurewebsites.net/api/cms-config",
            headers={"X-Forwarded-Host": "proud-dune-05a8bb803.7.azurestaticapps.net"},
        )
        self.assertTrue(cms_config._is_dev_test_request(forwarded))

    def test_TC_F2_02_and_04_dev_prefers_own_flags_then_falls_back(self):
        items = [
            {"dl_schluessel": "feature_flags", "dl_wert": '{"orders":true}'},
            {"dl_schluessel": "feature_flags_dev", "dl_wert": '{"orders":"dev"}'},
        ]
        dev = self.get_config("https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config", items)
        self.assertEqual(dev["data"]["feature_flags"], {"orders": "dev"})
        self.assertNotIn("feature_flags_dev", dev["data"])

        live = self.get_config("https://kind-pebble-072605b03.7.azurestaticapps.net/api/cms-config", items)
        self.assertEqual(live["data"]["feature_flags"], {"orders": True})
        self.assertNotIn("feature_flags_dev", live["data"])

        fallback = self.get_config(
            "https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config",
            items[:1],
        )
        self.assertEqual(fallback["data"]["feature_flags"], {"orders": True})

    def test_TC_F2_06_full_and_debug_responses_hide_internal_key(self):
        items = [
            {"dl_schluessel": "feature_flags", "dl_bezeichnung": "feature_flags", "dl_wert": '{"a":true}'},
            {"dl_schluessel": "feature_flags_dev", "dl_bezeichnung": "feature_flags_dev", "dl_wert": '{"a":"dev"}'},
        ]
        full = self.get_config(
            "https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config",
            items,
            params={"full": "true"},
        )
        flags = [entry for entry in full["data"] if entry["key"] == "feature_flags"]
        self.assertEqual(len(flags), 1)
        self.assertEqual(flags[0]["wert"], {"a": "dev"})
        self.assertNotIn("feature_flags_dev", json.dumps(full))

        debug = self.get_config(
            "https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config",
            items,
            params={"debug": "true"},
        )
        self.assertNotIn("feature_flags_dev", json.dumps(debug))

    def test_TC_F2_01_and_03_feature_flag_posts_use_environment_storage_key(self):
        for host, expected_key in (
            ("proud-dune-05a8bb803.7.azurestaticapps.net", "feature_flags_dev"),
            ("kind-pebble-072605b03.7.azurestaticapps.net", "feature_flags"),
        ):
            with self.subTest(host=host):
                req = FakeRequest(
                    "POST",
                    "https://" + host + "/api/cms-config",
                    body={"name": "feature_flags", "wert": {"orders": "dev", "custom": True}},
                )
                with patch.object(cms_config.requests, "get", return_value=FakeResponse(200, {"value": []})) as get:
                    with patch.object(cms_config.requests, "post", return_value=FakeResponse(201, {"id": "new"})) as post:
                        response = cms_config.main(req)
                self.assertEqual(response.status_code, 200)
                self.assertIn("dl_schluessel eq '" + expected_key + "'", get.call_args.args[0])
                self.assertEqual(post.call_args.kwargs["json"]["dl_schluessel"], expected_key)
                self.assertEqual(
                    json.loads(post.call_args.kwargs["json"]["dl_wert"]),
                    {"orders": "dev", "custom": True},
                )

    def test_TC_F2_05_other_config_keys_remain_shared(self):
        req = FakeRequest(
            "POST",
            "https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config",
            body={"name": "hero_titel", "wert": "Neuer Titel"},
        )
        with patch.object(cms_config.requests, "get", return_value=FakeResponse(200, {"value": []})) as get:
            with patch.object(cms_config.requests, "post", return_value=FakeResponse(201, {})) as post:
                response = cms_config.main(req)
        self.assertEqual(response.status_code, 200)
        self.assertIn("dl_schluessel eq 'hero_titel'", get.call_args.args[0])
        self.assertEqual(post.call_args.kwargs["json"]["dl_schluessel"], "hero_titel")

    def test_followup_dev_save_updates_only_dev_entry(self):
        req = FakeRequest(
            "POST",
            "https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config",
            body={"name": "feature_flags", "wert": {"orders": False}},
        )
        with patch.object(
            cms_config.requests,
            "get",
            return_value=FakeResponse(200, {"value": [{"dl_seiteninhaltid": "dev-record"}]}),
        ) as get:
            with patch.object(cms_config.requests, "patch", return_value=FakeResponse(204)) as patch_request:
                response = cms_config.main(req)
        self.assertEqual(response.status_code, 200)
        self.assertIn("feature_flags_dev", get.call_args.args[0])
        self.assertIn("dev-record", patch_request.call_args.args[0])
        self.assertEqual(patch_request.call_args.kwargs["json"]["dl_schluessel"], "feature_flags_dev")

    def test_TC_F3_02_failed_dev_create_reports_error_without_live_write(self):
        req = FakeRequest(
            "POST",
            "https://proud-dune-05a8bb803.7.azurestaticapps.net/api/cms-config",
            body={"name": "feature_flags", "wert": {"orders": False}},
        )
        with patch.object(cms_config.requests, "get", return_value=FakeResponse(200, {"value": []})) as get:
            with patch.object(cms_config.requests, "post", return_value=FakeResponse(503, {}, "unavailable")) as post:
                response = cms_config.main(req)
        self.assertEqual(response.status_code, 503)
        self.assertIn("feature_flags_dev", get.call_args.args[0])
        self.assertEqual(post.call_args.kwargs["json"]["dl_schluessel"], "feature_flags_dev")

    def test_internal_dev_key_cannot_be_written_directly(self):
        req = FakeRequest(
            "POST",
            "https://kind-pebble-072605b03.7.azurestaticapps.net/api/cms-config",
            body={"name": "feature_flags_dev", "wert": {"orders": True}},
        )
        with patch.object(cms_config.requests, "get") as get:
            response = cms_config.main(req)
        self.assertEqual(response.status_code, 400)
        get.assert_not_called()


if __name__ == "__main__":
    unittest.main()
