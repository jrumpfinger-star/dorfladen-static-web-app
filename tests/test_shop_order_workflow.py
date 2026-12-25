import importlib.util
import json
import sys
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

import azure.functions as func


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))

from shared.shop_order_workflow import (  # noqa: E402
    STATUS_ABGEHOLT,
    STATUS_ABHOLBEREIT,
    STATUS_FAKTURIERT,
    STATUS_PAKETIERT,
    STATUS_IN_BEARBEITUNG,
    STATUS_NEU,
    STATUS_STORNIERT,
    finalize_packed_positions,
    prepare_admin_order_patch,
    validate_status_transition,
)

def load_api_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


shop_order_api = load_api_module(
    "shop_order_workflow_api", ROOT / "api" / "shop-order" / "__init__.py"
)
shop_admin_api = load_api_module(
    "shop_admin_workflow_api", ROOT / "api" / "shop-admin" / "__init__.py"
)


class ApiResponse:
    def __init__(self, status_code, body=None, text=""):
        self.status_code = status_code
        self._body = body or {}
        self.text = text

    def json(self):
        return self._body


def order_record(status=STATUS_IN_BEARBEITUNG):
    return {
        "dl_status": status,
        "dl_positionen_json": json.dumps([
            {
                "artikelnummer": "A-1",
                "strichcode": "1001",
                "bezeichnung": "Brot",
                "menge": 2,
                "einheit": "Stück",
                "einzelpreis": 3,
                "positionspreis": 6,
            },
        ]),
        "dl_gesamtsumme": 6,
        "dl_pack_json": "{}",
        "@odata.etag": 'W/"25"',
    }


class FinalizePackedPositionsTests(unittest.TestCase):
    def setUp(self):
        self.positions = [
            {
                "artikelnummer": "A-1",
                "strichcode": "1001",
                "bezeichnung": "Brot",
                "menge": 2,
                "einheit": "Stück",
                "einzelpreis": 3.25,
                "positionspreis": 6.5,
                "gewichtsware": False,
            },
            {
                "artikelnummer": "A-2",
                "strichcode": "1002",
                "bezeichnung": "Käse",
                "menge": 1.5,
                "einheit": "kg",
                "einzelpreis": 18.99,
                "positionspreis": 28.49,
                "gewichtsware": True,
            },
        ]

    def pack_item(self, article, barcode, packed, amount, unit, unavailable=None):
        return {
            "artikelnummer": article,
            "strichcode": barcode,
            "gepackt": packed,
            "nicht_lieferbar": not packed if unavailable is None else unavailable,
            "gepackt_menge": amount,
            "gepackt_menge_einheit": unit,
            "liefergrund": "Fixture: Teilmenge oder nicht verfügbar",
        }

    def test_rebuilds_actual_units_and_weighted_amount_from_saved_order_prices(self):
        pack = {
            "items": [
                self.pack_item("A-1", "1001", True, 1, "Stk"),
                self.pack_item("A-2", "1002", True, 1250, "g"),
            ],
        }

        final_positions, total, normalized_pack = finalize_packed_positions(self.positions, pack)

        self.assertEqual([item["menge"] for item in final_positions], [1, 1.25])
        self.assertEqual([item["positionspreis"] for item in final_positions], [3.25, 23.74])
        self.assertEqual(total, Decimal("26.99"))
        self.assertTrue(normalized_pack["finalisiert"])

    def test_omits_unavailable_items_and_reports_zero_total_when_none_remain(self):
        pack = {
            "items": [
                self.pack_item("A-1", "1001", False, 2, "Stk"),
                self.pack_item("A-2", "1002", False, 1500, "g"),
            ],
        }

        final_positions, total, _ = finalize_packed_positions(self.positions, pack)

        self.assertEqual(final_positions, [])
        self.assertEqual(total, 0)

    def test_rejects_mismatched_pack_item_and_overpacking(self):
        mismatch = {
            "items": [
                self.pack_item("wrong", "1001", True, 1, "Stk"),
                self.pack_item("A-2", "1002", True, 1000, "g"),
            ],
        }
        overpacked = {
            "items": [
                self.pack_item("A-1", "1001", True, 3, "Stk"),
                self.pack_item("A-2", "1002", True, 1000, "g"),
            ],
        }

        with self.assertRaisesRegex(ValueError, "passt nicht"):
            finalize_packed_positions(self.positions, mismatch)
        with self.assertRaises(ValueError):
            finalize_packed_positions(self.positions, overpacked)

    def test_rejects_conflicting_or_missing_packing_state(self):
        pack = {
            "items": [
                self.pack_item("A-1", "1001", True, 1, "Stk", unavailable=True),
                self.pack_item("A-2", "1002", True, 1000, "g"),
            ],
        }

        with self.assertRaisesRegex(ValueError, "eindeutigen Lieferstatus"):
            finalize_packed_positions(self.positions, pack)

    def test_weight_reason_boundary_is_inclusive_in_both_directions(self):
        position = {**self.positions[1], "menge": 0.5}
        for grams, required in ((449, True), (450, True), (451, False), (549, False), (550, True), (551, True)):
            with self.subTest(grams=grams):
                item = self.pack_item("A-2", "1002", True, grams, "g")
                item["liefergrund"] = "  "
                item["bestellt_menge"] = 99
                if required:
                    with self.assertRaisesRegex(ValueError, "Liefergrund"):
                        finalize_packed_positions([position], {"items": [item]})
                    item["liefergrund"] = " Zuschnitt "
                final, _, pack = finalize_packed_positions([position], {"items": [item]})
                self.assertEqual(final[0]["menge"], grams / 1000)
                self.assertEqual(pack["items"][0]["bestellt_menge"], 0.5)
                self.assertEqual(pack["items"][0]["liefergrund"], "Zuschnitt" if required else "")

    def test_unavailable_and_reduced_piece_positions_require_a_reason(self):
        for packed, quantity in ((False, 2), (True, 1)):
            with self.subTest(packed=packed):
                item = self.pack_item("A-1", "1001", packed, quantity, "Stk")
                item.pop("liefergrund")
                with self.assertRaisesRegex(ValueError, "Liefergrund"):
                    finalize_packed_positions(self.positions[:1], {"items": [item]})

    def test_decimal_weight_reason_boundaries_use_the_original_quantity(self):
        for ordered, amounts in ((1.001, (900.9, 1101.1)), (0.4999, (449.91, 549.89))):
            for grams in amounts:
                with self.subTest(ordered=ordered, grams=grams):
                    item = self.pack_item("A-2", "1002", True, grams, "g")
                    item["liefergrund"] = ""
                    position = {**self.positions[1], "menge": ordered}
                    with self.assertRaisesRegex(ValueError, "Liefergrund"):
                        finalize_packed_positions([position], {"items": [item]})

    def test_unrepresentable_weight_is_rejected_as_an_input_error(self):
        item = self.pack_item("A-2", "1002", True, "1e100", "g")
        with self.assertRaisesRegex(ValueError, "zu groß"):
            finalize_packed_positions(self.positions[1:], {"items": [item]})

    def test_unrepresentable_total_is_rejected_as_an_input_error(self):
        positions = [{**self.positions[1], "artikelnummer": article, "einzelpreis": 1} for article in ("A-2", "A-3")]
        items = [self.pack_item(position["artikelnummer"], "1002", True, "9e28", "g") for position in positions]
        with self.assertRaisesRegex(ValueError, "Gesamtbetrag ist zu groß"):
            finalize_packed_positions(positions, {"items": items})


class StatusTransitionTests(unittest.TestCase):
    def test_allows_the_required_invoice_ready_pickup_sequence(self):
        validate_status_transition(STATUS_NEU, STATUS_IN_BEARBEITUNG)
        validate_status_transition(
            STATUS_IN_BEARBEITUNG,
            STATUS_PAKETIERT,
            pack_data={"items": [{"gepackt": True}]},
        )
        validate_status_transition(
            STATUS_PAKETIERT,
            STATUS_FAKTURIERT,
            pack_data={"finalisiert": True, "items": [{"gepackt": True}]},
            schapfl_erfasst_bestaetigt=True,
        )
        validate_status_transition(STATUS_FAKTURIERT, STATUS_ABHOLBEREIT)
        validate_status_transition(STATUS_ABHOLBEREIT, STATUS_ABGEHOLT)

    def test_requires_saved_pack_and_nonempty_order_before_invoicing(self):
        with self.assertRaisesRegex(ValueError, "Packdaten"):
            validate_status_transition(STATUS_PAKETIERT, STATUS_FAKTURIERT)
        with self.assertRaisesRegex(ValueError, "ohne lieferbare"):
            validate_status_transition(
                STATUS_IN_BEARBEITUNG,
                STATUS_PAKETIERT,
                pack_data={"items": []},
                no_positions_after_pack=True,
            )

    def test_storno_after_invoice_requires_schapfl_reversal_confirmation(self):
        for current in (STATUS_FAKTURIERT, STATUS_ABHOLBEREIT):
            with self.subTest(current=current):
                with self.assertRaisesRegex(ValueError, "Schapfl-Korrektur"):
                    validate_status_transition(current, STATUS_STORNIERT)
                validate_status_transition(
                    current,
                    STATUS_STORNIERT,
                    schapfl_storno_bestaetigt=True,
                    storno_grund="Lieferschein in Schapfl korrigiert",
                )

    def test_rejects_status_skips_and_terminal_state_changes(self):
        for current, target in (
            (STATUS_NEU, STATUS_ABHOLBEREIT),
            (STATUS_IN_BEARBEITUNG, STATUS_ABGEHOLT),
            (STATUS_IN_BEARBEITUNG, STATUS_FAKTURIERT),
            (STATUS_PAKETIERT, STATUS_ABHOLBEREIT),
            (STATUS_STORNIERT, STATUS_IN_BEARBEITUNG),
        ):
            with self.subTest(current=current, target=target):
                with self.assertRaises(ValueError):
                    validate_status_transition(current, target)


class PrepareAdminOrderPatchTests(unittest.TestCase):
    def setUp(self):
        self.order = {
            "dl_status": STATUS_IN_BEARBEITUNG,
            "dl_positionen_json": json.dumps([
                {
                    "artikelnummer": "A-1",
                    "strichcode": "1001",
                    "bezeichnung": "Brot",
                    "menge": 2,
                    "einheit": "Stück",
                    "einzelpreis": 3,
                    "positionspreis": 6,
                },
                {
                    "artikelnummer": "A-2",
                    "strichcode": "1002",
                    "bezeichnung": "Käse",
                    "menge": 1,
                    "einheit": "kg",
                    "einzelpreis": 20,
                    "positionspreis": 20,
                    "gewichtsware": True,
                },
            ]),
        }
        self.pack = {
            "items": [
                {
                    "artikelnummer": "A-1",
                    "strichcode": "1001",
                    "gepackt": True,
                    "nicht_lieferbar": False,
                    "gepackt_menge": 1,
                    "gepackt_menge_einheit": "Stk",
                    "liefergrund": "Nur eine Position verfügbar",
                },
                {
                    "artikelnummer": "A-2",
                    "strichcode": "1002",
                    "gepackt": False,
                    "nicht_lieferbar": True,
                    "gepackt_menge": 1000,
                    "gepackt_menge_einheit": "g",
                    "liefergrund": "Lieferung ausgeblieben",
                },
            ],
        }

    def test_pack_completion_and_separate_invoice_preserve_final_positions(self):
        self.pack["schapfl_erfasst_bestaetigt_um"] = "client-provided-time"
        confirmed_at = datetime(2026, 12, 24, 18, 30, tzinfo=timezone.utc)
        with patch("shared.shop_order_workflow.datetime") as clock:
            clock.now.return_value = confirmed_at
            saved_patch, result = prepare_admin_order_patch(
                self.order,
                new_status=STATUS_PAKETIERT,
                pack_data=self.pack,
                schapfl_erfasst_bestaetigt=True,
            )

        self.assertEqual(saved_patch["dl_status"], STATUS_PAKETIERT)
        final_positions = json.loads(saved_patch["dl_positionen_json"])
        self.assertEqual(len(final_positions), 1)
        self.assertEqual(final_positions[0]["menge"], 1)
        self.assertEqual(final_positions[0]["positionspreis"], 3)
        self.assertEqual(saved_patch["dl_gesamtsumme"], 3)
        saved_pack = json.loads(saved_patch["dl_pack_json"])
        self.assertTrue(saved_pack["finalisiert"])
        self.assertNotIn("schapfl_erfasst_bestaetigt", saved_pack)
        self.assertNotIn("fakturiert_um", saved_pack)
        self.assertEqual(saved_pack["paketiert_um"], confirmed_at.isoformat())
        self.assertEqual(result["status"], STATUS_PAKETIERT)
        invoice_patch, _ = prepare_admin_order_patch(
            {**self.order, **saved_patch}, new_status=STATUS_FAKTURIERT,
            schapfl_erfasst_bestaetigt=True,
        )
        self.assertNotIn("dl_positionen_json", invoice_patch)
        self.assertNotIn("dl_gesamtsumme", invoice_patch)
        invoiced = json.loads(invoice_patch["dl_pack_json"])
        self.assertEqual(invoiced["items"], saved_pack["items"])
        self.assertEqual(invoiced["paketiert_um"], saved_pack["paketiert_um"])
        self.assertTrue(invoiced["schapfl_erfasst_bestaetigt"])
        self.assertEqual(invoiced["schapfl_erfasst_bestaetigt_um"], invoiced["fakturiert_um"])

    def test_packed_order_cannot_replace_pack_and_can_cancel_without_schapfl(self):
        packed, _ = prepare_admin_order_patch(self.order, new_status=STATUS_PAKETIERT, pack_data=self.pack)
        order = {**self.order, **packed}
        with self.assertRaisesRegex(ValueError, "Packdaten"):
            prepare_admin_order_patch(order, new_status=STATUS_FAKTURIERT, pack_data=self.pack, schapfl_erfasst_bestaetigt=True)
        cancelled, _ = prepare_admin_order_patch(order, new_status=STATUS_STORNIERT, storno_grund="Kunde wünscht Stornierung")
        self.assertEqual(cancelled["dl_status"], STATUS_STORNIERT)
        self.assertNotIn("dl_pack_json", cancelled)

    def test_combined_invoice_ready_preserves_proof_and_requires_confirmation(self):
        packed, _ = prepare_admin_order_patch(self.order, new_status=STATUS_PAKETIERT, pack_data=self.pack)
        order = {**self.order, **packed}
        with self.assertRaisesRegex(ValueError, "Schapfl"):
            prepare_admin_order_patch(order, new_status=STATUS_FAKTURIERT, abholbereit_nach_fakturierung=True)
        saved, result = prepare_admin_order_patch(
            order, new_status=STATUS_FAKTURIERT, schapfl_erfasst_bestaetigt=True,
            abholbereit_nach_fakturierung=True,
        )
        proof = json.loads(saved["dl_pack_json"])
        self.assertEqual(saved["dl_status"], STATUS_ABHOLBEREIT)
        self.assertEqual(result["status"], STATUS_ABHOLBEREIT)
        self.assertEqual(proof["fakturiert_um"], proof["abholbereit_um"])
        self.assertEqual(proof["items"], json.loads(packed["dl_pack_json"])["items"])
        self.assertTrue(proof["schapfl_erfasst_bestaetigt"])
        self.assertNotIn("dl_positionen_json", saved)

    def test_incomplete_reason_can_be_saved_as_draft_but_not_finalized(self):
        for item in self.pack["items"]:
            item.pop("liefergrund", None)
        saved, _ = prepare_admin_order_patch(self.order, pack_data=self.pack)
        self.assertEqual(json.loads(saved["dl_pack_json"])["items"], self.pack["items"])
        with self.assertRaisesRegex(ValueError, "Liefergrund"):
            prepare_admin_order_patch(self.order, new_status=STATUS_PAKETIERT, pack_data=self.pack)

    def test_all_unavailable_order_is_stored_as_cancelled_with_zero_total(self):
        pack = {
            "items": [
                {
                    "artikelnummer": "A-1",
                    "strichcode": "1001",
                    "gepackt": False,
                    "nicht_lieferbar": True,
                    "gepackt_menge": 2,
                    "gepackt_menge_einheit": "Stk",
                    "liefergrund": "Nicht verfügbar",
                },
                {
                    "artikelnummer": "A-2",
                    "strichcode": "1002",
                    "gepackt": False,
                    "nicht_lieferbar": True,
                    "gepackt_menge": 1000,
                    "gepackt_menge_einheit": "g",
                    "liefergrund": "Nicht verfügbar",
                },
            ],
        }

        patch, result = prepare_admin_order_patch(
            self.order,
            new_status=STATUS_PAKETIERT,
            pack_data=pack,
        )

        self.assertEqual(patch["dl_status"], STATUS_STORNIERT)
        self.assertEqual(json.loads(patch["dl_positionen_json"]), [])
        self.assertEqual(patch["dl_gesamtsumme"], 0)
        self.assertTrue(json.loads(patch["dl_pack_json"])["storno_alle_positionen_fehlten"])
        self.assertTrue(result["automatic_empty_storno"])

    def test_post_invoice_storno_records_required_schapfl_confirmation(self):
        self.pack.update({
            "schapfl_erfasst_bestaetigt": True,
            "schapfl_erfasst_bestaetigt_um": "2026-12-24T18:30:00+00:00",
        })
        order = dict(self.order, dl_status=STATUS_FAKTURIERT, dl_pack_json=json.dumps(self.pack))
        with self.assertRaisesRegex(ValueError, "Schapfl"):
            prepare_admin_order_patch(
                order,
                new_status=STATUS_STORNIERT,
                storno_grund="Kunde storniert",
            )
        with self.assertRaisesRegex(ValueError, "Packdaten"):
            prepare_admin_order_patch(
                order,
                new_status=STATUS_STORNIERT,
                pack_data={"items": []},
                storno_grund="Schapfl-Lieferschein aufgehoben",
                schapfl_storno_bestaetigt=True,
            )

        patch, _ = prepare_admin_order_patch(
            order,
            new_status=STATUS_STORNIERT,
            storno_grund="Schapfl-Lieferschein aufgehoben",
            schapfl_storno_bestaetigt=True,
        )

        updated_pack = json.loads(patch["dl_pack_json"])
        self.assertTrue(updated_pack["schapfl_storno_bestaetigt"])
        self.assertEqual(updated_pack["items"], self.pack["items"])
        self.assertEqual(updated_pack["schapfl_erfasst_bestaetigt_um"], self.pack["schapfl_erfasst_bestaetigt_um"])
        self.assertEqual(updated_pack["schapfl_storno_grund"], "Schapfl-Lieferschein aufgehoben")
        self.assertEqual(patch["dl_storno_grund"], "Schapfl-Lieferschein aufgehoben")


class CustomerBarcodeTests(unittest.TestCase):
    def request(self):
        return func.HttpRequest(
            method="GET", url="https://local.invalid/api/shop-admin",
            params={"id": "order-id"}, body=b"",
        )

    def test_customer_barcode_preserves_leading_zeroes_and_escapes_stored_email(self):
        order = {**order_record(), "dl_kunde_email": "o'hara@example.invalid"}
        with patch.object(shop_admin_api.requests, "get", side_effect=[
            ApiResponse(200, order),
            ApiResponse(200, {"value": [{"dl_schapfl_kundennummer": "00012345"}]}),
        ]) as get:
            response = shop_admin_api._get_order(self.request(), "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_body())["order"]["schapfl_kundennummer"], "00012345")
        self.assertEqual(get.call_args.args[0], "https://dataverse.invalid/api/data/v9.2/dl_shopkundes")
        self.assertEqual(get.call_args.kwargs["params"]["$filter"], "dl_email eq 'o''hara@example.invalid'")

    def test_missing_ambiguous_or_unavailable_customer_is_not_invented(self):
        order = {**order_record(), "dl_kunde_email": "fixture@example.invalid"}
        for customer, expected in [
            (ApiResponse(200, {"value": []}), 200),
            (ApiResponse(200, {"value": [{}, {}]}), 409),
            (ApiResponse(503), 503),
            (shop_admin_api.requests.Timeout("private fixture response"), 503),
        ]:
            with self.subTest(expected=expected), patch.object(
                shop_admin_api.requests, "get", side_effect=[ApiResponse(200, order), customer],
            ):
                response = shop_admin_api._get_order(self.request(), "https://dataverse.invalid", {})
            self.assertEqual(response.status_code, expected)
            body = json.loads(response.get_body())
            if expected == 200:
                self.assertIsNone(body["order"]["schapfl_kundennummer"])
            else:
                self.assertFalse(body["success"])


class StatusApiTests(unittest.TestCase):
    pack = {
        "items": [{
            "artikelnummer": "A-1",
            "strichcode": "1001",
            "gepackt": True,
            "nicht_lieferbar": False,
            "gepackt_menge": 1,
            "gepackt_menge_einheit": "Stk",
            "liefergrund": "Nur ein Stück verfügbar",
        }],
    }

    def setUp(self):
        boundary = patch("shared.shop_outbox.dispatch_status_notification", return_value=None)
        network = patch("requests.request", side_effect=AssertionError("Unexpected live outbox request"))
        self.dispatch = boundary.start()
        network.start()
        self.addCleanup(boundary.stop)
        self.addCleanup(network.stop)

    def request(self, body):
        return func.HttpRequest(
            method="PATCH",
            url="https://local.invalid/api/shop-order",
            body=json.dumps(body).encode(),
        )

    def test_shop_order_api_saves_final_positions_and_total_with_packed_status(self):
        with patch.object(shop_order_api.requests, "get", return_value=ApiResponse(200, order_record())), \
                patch("shared.shop_outbox.store_order_patch", return_value=ApiResponse(204)) as patch_order:
            response = shop_order_api._handle_patch(
                self.request({"id": "order-id", "status": STATUS_PAKETIERT, "pack_json": self.pack}),
                "token",
                "https://dataverse.invalid",
                {},
            )

        self.assertEqual(response.status_code, 200)
        patch_payload = patch_order.call_args.kwargs["json"]
        self.assertEqual(patch_payload["dl_status"], STATUS_PAKETIERT)
        self.assertEqual(json.loads(patch_payload["dl_positionen_json"])[0]["menge"], 1)
        self.assertEqual(patch_payload["dl_gesamtsumme"], 3)
        self.assertEqual(patch_order.call_args.kwargs["headers"]["If-Match"], 'W/"25"')

    def test_shop_admin_api_rejects_skipped_transition(self):
        request = self.request({"id": "order-id", "status": STATUS_ABHOLBEREIT})
        with patch.object(shop_admin_api.requests, "get", return_value=ApiResponse(200, order_record())), \
                patch.object(shop_admin_api.requests, "patch") as patch_order:
            response = shop_admin_api._patch_order(request, "https://dataverse.invalid", {})

        self.assertEqual(response.status_code, 400)
        patch_order.assert_not_called()

    def test_both_status_apis_invoice_saved_packed_data_without_recalculating(self):
        packed_order = order_record(STATUS_PAKETIERT)
        saved_pack = {
            **self.pack, "finalisiert": True,
            "paketiert_um": "2026-12-24T18:00:00+00:00",
        }
        packed_order["dl_pack_json"] = json.dumps(saved_pack)
        for module in (shop_order_api, shop_admin_api):
            with self.subTest(api=module.__name__), \
                    patch.object(module.requests, "get", return_value=ApiResponse(200, packed_order)), \
                    patch("shared.shop_outbox.store_order_patch", return_value=ApiResponse(204)) as save:
                body = {"id": "order-id", "status": STATUS_FAKTURIERT, "schapfl_erfasst_bestaetigt": True}
                response = (
                    module._handle_patch(self.request(body), "token", "https://dataverse.invalid", {})
                    if module is shop_order_api else module._patch_order(self.request(body), "https://dataverse.invalid", {})
                )
                self.assertEqual(response.status_code, 200, response.get_body())
                payload = save.call_args.kwargs["json"]
                self.assertEqual(payload["dl_status"], STATUS_FAKTURIERT)
                self.assertNotIn("dl_positionen_json", payload)
                self.assertNotIn("dl_gesamtsumme", payload)
                pack = json.loads(payload["dl_pack_json"])
                self.assertEqual(pack["items"], saved_pack["items"])
                self.assertEqual(pack["paketiert_um"], saved_pack["paketiert_um"])
                self.assertTrue(pack["schapfl_erfasst_bestaetigt"])
                datetime.fromisoformat(pack["schapfl_erfasst_bestaetigt_um"])

    def test_both_status_apis_require_explicit_schapfl_entry_confirmation_before_writing(self):
        packed_order = order_record(STATUS_PAKETIERT)
        packed_order["dl_pack_json"] = json.dumps({**self.pack, "finalisiert": True, "schapfl_erfasst_bestaetigt": True})
        for module in (shop_order_api, shop_admin_api):
            for confirmation in (None, False, 1, "true"):
                with self.subTest(api=module.__name__, confirmation=confirmation), \
                        patch.object(module.requests, "get", return_value=ApiResponse(200, packed_order)), \
                        patch.object(module.requests, "patch", return_value=ApiResponse(204)) as patch_order:
                    body = {
                        "id": "order-id", "status": STATUS_FAKTURIERT,
                    }
                    if confirmation is not None:
                        body["schapfl_erfasst_bestaetigt"] = confirmation
                    response = (
                        module._handle_patch(self.request(body), "token", "https://dataverse.invalid", {})
                        if module is shop_order_api else module._patch_order(self.request(body), "https://dataverse.invalid", {})
                    )
                    self.assertEqual(response.status_code, 400)
                    self.assertIn("Schapfl", json.loads(response.get_body())["error"])
                    patch_order.assert_not_called()
        self.dispatch.assert_not_called()

    def test_both_status_apis_reject_concurrent_changes(self):
        body = {"id": "order-id", "status": STATUS_PAKETIERT, "pack_json": self.pack}
        for module in (shop_order_api, shop_admin_api):
            with self.subTest(api=module.__name__), \
                    patch.object(module.requests, "get", return_value=ApiResponse(200, order_record())), \
                    patch("shared.shop_outbox.store_order_patch", return_value=ApiResponse(412)) as patch_order:
                if module is shop_order_api:
                    response = module._handle_patch(self.request(body), "token", "https://dataverse.invalid", {})
                else:
                    response = module._patch_order(self.request(body), "https://dataverse.invalid", {})
                self.assertEqual(response.status_code, 409)
                self.assertIn("parallel geändert", json.loads(response.get_body())["error"])
                self.assertEqual(patch_order.call_args.kwargs["headers"]["If-Match"], 'W/"25"')
        self.dispatch.assert_not_called()

    def test_both_status_apis_dispatch_after_commit_and_return_outcome(self):
        summary = {
            "status": "partial_failure", "persisted": True, "outbox_id": "outbox-id",
            "error": "E-Mail-Anfrage abgelehnt.", "channels": {"email": "failed", "push": "accepted"},
        }
        for module in (shop_order_api, shop_admin_api):
            events = []
            def commit(*args, **kwargs):
                events.append("status_committed")
                return ApiResponse(204)
            def notify(*args):
                self.assertEqual(events, ["status_committed"])
                events.append("notification")
                self.assertEqual(args[4], order_record())
                self.assertEqual(args[5]["dl_status"], STATUS_PAKETIERT)
                return summary
            self.dispatch.side_effect = notify
            with self.subTest(api=module.__name__), \
                    patch.object(module.requests, "get", return_value=ApiResponse(200, order_record())), \
                    patch("shared.shop_outbox.store_order_patch", side_effect=commit):
                request = self.request({"id": "order-id", "status": STATUS_PAKETIERT, "pack_json": self.pack})
                result = (
                    module._handle_patch(request, "token", "https://dataverse.invalid", {})
                    if module is shop_order_api else module._patch_order(request, "https://dataverse.invalid", {})
                )
                self.assertEqual(result.status_code, 200)
                self.assertTrue(json.loads(result.get_body())["success"])
                self.assertEqual(json.loads(result.get_body())["notification"], summary)
                self.assertEqual(events, ["status_committed", "notification"])

    def test_failed_status_save_never_dispatches_in_either_api(self):
        for module in (shop_order_api, shop_admin_api):
            for status in (412, 503):
                with self.subTest(api=module.__name__, status=status), \
                        patch.object(module.requests, "get", return_value=ApiResponse(200, order_record())), \
                        patch("shared.shop_outbox.store_order_patch", return_value=ApiResponse(status)):
                    request = self.request({"id": "order-id", "status": STATUS_PAKETIERT, "pack_json": self.pack})
                    result = (
                        module._handle_patch(request, "token", "https://dataverse.invalid", {})
                        if module is shop_order_api else module._patch_order(request, "https://dataverse.invalid", {})
                    )
                    self.assertFalse(json.loads(result.get_body())["success"])
        self.dispatch.assert_not_called()

    def test_unavailable_notification_does_not_undo_committed_status(self):
        self.dispatch.return_value = {"status": "unavailable", "persisted": None, "error": "Status saved; reload."}
        for module in (shop_order_api, shop_admin_api):
            with self.subTest(api=module.__name__), \
                    patch.object(module.requests, "get", return_value=ApiResponse(200, order_record())), \
                    patch("shared.shop_outbox.store_order_patch", return_value=ApiResponse(204)):
                request = self.request({"id": "order-id", "status": STATUS_PAKETIERT, "pack_json": self.pack})
                result = (
                    module._handle_patch(request, "token", "https://dataverse.invalid", {})
                    if module is shop_order_api else module._patch_order(request, "https://dataverse.invalid", {})
                )
                body = json.loads(result.get_body())
                self.assertEqual(result.status_code, 200)
                self.assertTrue(body["success"])
                self.assertEqual(body["notification"]["status"], "unavailable")

    def test_both_status_apis_require_an_order_version_before_writing(self):
        order = order_record()
        del order["@odata.etag"]
        body = {"id": "order-id", "status": STATUS_PAKETIERT, "pack_json": self.pack}
        for module in (shop_order_api, shop_admin_api):
            with self.subTest(api=module.__name__), \
                    patch.object(module.requests, "get", return_value=ApiResponse(200, order)), \
                    patch.object(module.requests, "patch") as patch_order:
                if module is shop_order_api:
                    response = module._handle_patch(self.request(body), "token", "https://dataverse.invalid", {})
                else:
                    response = module._patch_order(self.request(body), "https://dataverse.invalid", {})
                self.assertEqual(response.status_code, 503)
                patch_order.assert_not_called()

    def test_pickup_scan_rejects_unready_orders_including_packed(self):
        request = func.HttpRequest(
            method="GET",
            url="https://local.invalid/api/shop-admin?action=scan&nr=TEST-1",
            params={"nr": "TEST-1"},
            body=b"",
        )
        response_body = {
            "value": [{
                "dl_shopbestellungid": "order-id",
                "dl_bestellnummer": "TEST-1",
                "dl_status": STATUS_IN_BEARBEITUNG,
            }]
        }
        for status in (STATUS_IN_BEARBEITUNG, STATUS_PAKETIERT, STATUS_FAKTURIERT):
            response_body["value"][0]["dl_status"] = status
            with self.subTest(status=status), \
                    patch.object(shop_admin_api.requests, "get", return_value=ApiResponse(200, response_body)), \
                    patch.object(shop_admin_api.requests, "patch") as patch_order:
                response = shop_admin_api._scan_pickup(request, "https://dataverse.invalid", {})
            self.assertEqual(response.status_code, 400)
            patch_order.assert_not_called()


if __name__ == "__main__":
    unittest.main()
