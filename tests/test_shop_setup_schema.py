import importlib.util
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import azure.functions as func


ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "api"
sys.path.insert(0, str(API))

SPEC = importlib.util.spec_from_file_location("shop_setup_schema", API / "shop-setup" / "__init__.py")
shop_setup = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = shop_setup
SPEC.loader.exec_module(shop_setup)


class MetadataResponse:
    status_code = 200

    def __init__(self, value=None, **extra):
        self.payload = {"value": value or [], **extra}

    def json(self):
        return self.payload


class ShopSetupSchemaTests(unittest.TestCase):
    def test_outbox_metadata_update_preserves_definition_and_uses_put(self):
        labels = {"LocalizedLabels": [{"Label": "Bestehender Name", "LanguageCode": 1031}]}
        definition = MetadataResponse(
            LogicalName="dl_shopoutbox", EntitySetName="dl_shopoutboxs",
            IsOptimisticConcurrencyEnabled=False, DisplayName=labels,
            **{"@odata.context": "https://dataverse.invalid/metadata"},
        )
        updated = MetadataResponse()
        updated.status_code = 204
        with patch.object(shop_setup.requests, "get", side_effect=[definition, definition]), \
                patch.object(shop_setup.requests, "put", return_value=updated) as put, \
                patch.object(shop_setup.requests, "patch") as patch_metadata, \
                patch.object(shop_setup, "_add_string_attr", return_value=True), \
                patch.object(shop_setup, "_add_memo_attr", return_value=True):
            result = shop_setup._provision_shop_outbox("https://dataverse.invalid", {})
        self.assertEqual(result["status"], "ready")
        payload = put.call_args.kwargs["json"]
        self.assertEqual(payload["DisplayName"], labels)
        self.assertEqual(payload["EntitySetName"], "dl_shopoutboxes")
        self.assertIs(payload["IsOptimisticConcurrencyEnabled"], True)
        self.assertNotIn("@odata.context", payload)
        patch_metadata.assert_not_called()

    def test_outbox_incomplete_metadata_never_causes_an_update(self):
        inspected = MetadataResponse(LogicalName="dl_shopoutbox", IsOptimisticConcurrencyEnabled=False)
        unavailable = MetadataResponse()
        unavailable.status_code = 503
        for definition in (unavailable, MetadataResponse(LogicalName="another_table"), shop_setup.requests.Timeout()):
            with self.subTest(kind=type(definition).__name__), \
                    patch.object(shop_setup.requests, "get", side_effect=[inspected, definition]), \
                    patch.object(shop_setup.requests, "put") as put:
                result = shop_setup._provision_shop_outbox("https://dataverse.invalid", {})
            self.assertEqual(result["status"], "error")
            put.assert_not_called()

    def test_snapshot_capacity_inspection_requires_sufficient_memo_space_without_writing(self):
        for length, expected in ((10000, "capacity_upgrade_required"), (200000, "ready"), (None, "error")):
            with self.subTest(length=length), \
                    patch.object(shop_setup.requests, "get", return_value=MetadataResponse(MaxLength=length)), \
                    patch.object(shop_setup.requests, "put") as put, \
                    patch.object(shop_setup.requests, "patch") as update:
                result = shop_setup._inspect_account_process_capacity("https://dataverse.invalid", {})
            self.assertEqual(result["status"], expected)
            put.assert_not_called()
            update.assert_not_called()

    def test_existing_attribute_is_not_posted_again(self):
        with patch.object(shop_setup.requests, "get", return_value=MetadataResponse([
            {"LogicalName": "dl_shopkonto_status"}
        ])), patch.object(shop_setup.requests, "post") as post:
            result = shop_setup._add_string_attr(
                "https://dataverse.invalid", {}, "dl_shopkunde",
                "dl_shopkonto_status", "Shopkonto-Status",
            )

        self.assertTrue(result)
        post.assert_not_called()

    def test_existing_alternate_key_is_not_recreated(self):
        with patch.object(shop_setup.requests, "get", return_value=MetadataResponse(
            Keys=[{"KeyAttributes": ["dl_nummer"], "EntityKeyIndexStatus": 2}]
        )), patch.object(shop_setup.requests, "post") as post:
            result = shop_setup._ensure_unique_number_key("https://dataverse.invalid", {})

        self.assertTrue(result)
        post.assert_not_called()

    def test_pending_unique_index_is_not_reported_ready(self):
        with patch.object(shop_setup.requests, "get", return_value=MetadataResponse(
            Keys=[{"KeyAttributes": ["dl_nummer"], "EntityKeyIndexStatus": 1}]
        )), patch.object(shop_setup.requests, "post") as post:
            self.assertFalse(shop_setup._ensure_unique_number_key("https://dataverse.invalid", {}))
        post.assert_not_called()

    def test_new_alternate_key_is_created_but_not_reported_ready_until_active(self):
        class Created:
            status_code = 204

        with patch.object(shop_setup.requests, "get", return_value=MetadataResponse(Keys=[])), \
                patch.object(shop_setup.requests, "post", return_value=Created()) as post:
            self.assertFalse(shop_setup._ensure_unique_number_key("https://dataverse.invalid", {}))
        post.assert_called_once()
    def test_setup_fails_closed_before_dataverse_without_staff_auth(self):
        with patch.dict(os.environ, {"CMS_AUTH_TOKEN": ""}), patch.object(shop_setup, "get_token") as get_token:
            response = shop_setup.main(func.HttpRequest(
                method="GET", url="http://localhost/api/shop-setup", body=b"",
            ))

        self.assertEqual(response.status_code, 503)
        get_token.assert_not_called()


if __name__ == "__main__":
    unittest.main()
