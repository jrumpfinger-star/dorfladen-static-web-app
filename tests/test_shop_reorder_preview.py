import copy
import importlib.util
import json
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch

import azure.functions as func
import requests


API = Path(__file__).resolve().parents[1] / "api"
sys.path.insert(0, str(API))
SPEC = importlib.util.spec_from_file_location("shop_reorder_preview", API / "shop-order" / "__init__.py")
shop_order = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = shop_order
SPEC.loader.exec_module(shop_order)


class ShopReorderPreviewTests(unittest.TestCase):
    def setUp(self):
        self.customer = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "@odata.etag": 'W/"42"',
            "dl_email": "kunde@example.invalid", "dl_aktiv": True,
            "dl_konto_status": "aktiv", "dl_email_verifiziert": True,
            "dl_shopkonto_status": "freigegeben", "dl_mandatsstatus": "aktiv",
            "dl_schapfl_kundennummer": "00012345",
        }
        self.records = {
            "dl_shopkundes": self.customer,
            "dl_seiteninhalts": {"value": []},
            "dl_oeffnungszeits": {"value": [
                {"dl_vormittag_von": "06:30", "dl_vormittag_bis": "14:00"},
            ]},
            "dl_shopfreigabes": {"value": [
                {"dl_strichcode": "80001", "dl_aktiv": True, "dl_verfuegbare_tage": "1"},
                {"dl_strichcode": "80002", "dl_aktiv": True, "dl_verfuegbare_tage": "2"},
                {"dl_strichcode": "80003", "dl_aktiv": True, "dl_gueltig_bis": "2026-01-04"},
                {"dl_strichcode": "80004", "dl_aktiv": True},
            ]},
            "cr5d4_tables": {"value": [
                {"cr5d4_strichcode": "80001", "cr5d4_artikelbezeichnung": "Bauernbrot",
                 "cr5d4_artikelnummeredeka": "ED-1", "cr5d4_vk_dorf": 6},
                {"cr5d4_strichcode": "80002", "cr5d4_artikelbezeichnung": "Dienstagsbrot",
                 "cr5d4_artikelnummeredeka": "ED-2", "cr5d4_vk_dorf": 4},
            ]},
            "dl_angebotes": {"value": []},
        }
        self.now = self.start_patch(
            patch.object(shop_order, "jetzt_lokal", return_value=datetime(2026, 1, 5, 4, tzinfo=timezone.utc))
        )
        self.jwt = self.start_patch(patch.object(shop_order, "_verify_jwt", return_value={
            "sub": self.customer["dl_shopkundeid"], "email": self.customer["dl_email"],
        }))
        self.start_patch(patch.object(shop_order, "get_token", return_value="offline-fixture"))
        self.get = self.start_patch(patch.object(shop_order.requests, "get", side_effect=self.get_record))
        self.writes = [
            self.start_patch(patch.object(shop_order.requests, method))
            for method in ("post", "patch", "delete")
        ]
        self.notify = Mock()
        self.start_patch(patch.dict(sys.modules, {"shop-notify": self.notify}))
        self.start_patch(patch.object(shop_order.logging, "exception"))
        self.start_patch(patch.object(shop_order.logging, "error"))

    def start_patch(self, patcher):
        result = patcher.start()
        self.addCleanup(patcher.stop)
        return result

    def get_record(self, url, **kwargs):
        for entity, data in self.records.items():
            if entity in url:
                return Mock(status_code=200, json=Mock(return_value=copy.deepcopy(data)), text="")
        self.fail("Unexpected backend request: " + url)

    def request(self, positions=None, slot=None, action="reorder-preview"):
        body = {
            "positionen": positions if positions is not None else [{"strichcode": "80001", "menge": 2}],
            "abholslot": slot if slot is not None else {"datum": "2026-01-05", "period": "vm"},
        }
        request = func.HttpRequest(
            method="POST", url="https://local.invalid/api/shop-order",
            params={"action": action}, body=json.dumps(body).encode(),
        )
        before = copy.deepcopy(self.records)
        raw_body = request.get_body()
        response = shop_order.main(request)
        self.assertEqual(self.records, before)
        self.assertEqual(request.get_body(), raw_body)
        for write in self.writes:
            write.assert_not_called()
        self.notify.assert_not_called()
        self.assertEqual(self.notify.mock_calls, [])
        return response, json.loads(response.get_body())

    def test_catalog_eligible_item_is_released_for_the_day_and_prices_are_current(self):
        response, result = self.request([{
            "strichcode": "80001", "menge": 2, "einzelpreis": 0.01,
            "verfuegbare_menge": 1, "bezeichnung": "Manipuliert",
        }])
        self.assertEqual(response.status_code, 200, result)
        self.assertTrue(result["success"])
        self.assertNotIn("mengenverfuegbarkeit_geprueft", result)
        self.assertNotIn("Mengen", result["hinweis"])
        self.assertEqual(result["pruefumfang"], "katalog_und_abholtag")
        self.assertEqual(result["angefragter_katalogwert"], 12)
        self.assertEqual(result["abholslot"]["abhol_von"], "07:30")
        self.assertEqual(result["positionen"], [{
            "strichcode": "80001", "angeforderte_menge": 2,
            "katalog_bestellbar": True, "freigeschaltet_am_abholtag": True, "grund": None,
            "artikelnummer": "ED-1", "bezeichnung": "Bauernbrot",
            "einheit": "Stück", "einzelpreis": 6, "angefragter_positionspreis": 12,
        }])

    def test_mixed_catalog_day_expiry_and_missing_article_results_preserve_every_request(self):
        response, result = self.request([
            {"strichcode": barcode, "menge": 2}
            for barcode in ("80001", "80002", "80003", "80004", "80005")
        ])
        self.assertEqual(response.status_code, 200, result)
        self.assertEqual(result["angefragter_katalogwert"], 12)
        self.assertEqual(len(result["positionen"]), 5)
        self.assertEqual(result["positionen"][0]["angeforderte_menge"], 2)
        for position in result["positionen"][1:]:
            self.assertFalse(position["katalog_bestellbar"])
            self.assertEqual(position["angeforderte_menge"], 2)
            self.assertFalse(position["freigeschaltet_am_abholtag"])
            self.assertTrue(position["grund"])
            self.assertNotIn("angefragter_positionspreis", position)
        self.assertIn("Abholtag", result["positionen"][1]["grund"])
        self.assertIn("Artikelstamm", result["positionen"][3]["grund"])

    def test_all_catalog_unavailable_is_reported_without_creating_an_empty_order(self):
        response, result = self.request([{"strichcode": "80005", "menge": 1}])
        self.assertEqual(response.status_code, 200, result)
        self.assertEqual(result["angefragter_katalogwert"], 0)
        self.assertFalse(result["positionen"][0]["freigeschaltet_am_abholtag"])

    def test_selected_new_pickup_day_not_previous_order_day_controls_catalog_result(self):
        response, result = self.request(
            [{"strichcode": "80002", "menge": 1}],
            {"datum": "2026-01-07", "period": "vm"},
        )
        self.assertEqual(response.status_code, 200, result)
        self.assertFalse(result["positionen"][0]["katalog_bestellbar"])
        self.records["dl_shopfreigabes"]["value"][1]["dl_verfuegbare_tage"] = "3"
        response, result = self.request(
            [{"strichcode": "80002", "menge": 1}],
            {"datum": "2026-01-07", "period": "vm"},
        )
        self.assertEqual(response.status_code, 200, result)
        self.assertTrue(result["positionen"][0]["katalog_bestellbar"])
        self.assertTrue(result["positionen"][0]["freigeschaltet_am_abholtag"])

    def test_invalid_missing_past_holiday_and_out_of_range_dates_are_rejected(self):
        for date in ("", "2026-1-5", "2026-02-30", "2026-01-04", "2026-01-06", "2026-01-13"):
            with self.subTest(date=date):
                response, result = self.request(slot={"datum": date, "period": "vm"})
                self.assertEqual(response.status_code, 400, result)
                self.assertFalse(result["success"])
                self.assertNotIn("positionen", result)

    def test_closed_missing_slot_and_cutoff_still_block_preview(self):
        for hours in ([], [{"dl_geschlossen": True}], [{"dl_nachmittag_von": "14:00", "dl_nachmittag_bis": "18:00"}]):
            with self.subTest(hours=hours):
                self.records["dl_oeffnungszeits"] = {"value": hours}
                response, result = self.request()
                self.assertEqual(response.status_code, 400, result)
        self.records["dl_oeffnungszeits"] = {"value": [
            {"dl_vormittag_von": "06:30", "dl_vormittag_bis": "14:00"},
        ]}
        self.now.return_value = datetime(2026, 1, 5, 4, 30, tzinfo=timezone.utc)
        response, result = self.request()
        self.assertEqual(response.status_code, 400)
        self.assertIn("Bestellschluss", result["error"])

    def test_network_and_backend_failures_never_return_partial_success_or_write(self):
        normal_get = self.get_record
        for entity in self.records:
            for failure in ("network", "backend"):
                with self.subTest(entity=entity, failure=failure):
                    def get(url, **kwargs):
                        if entity in url:
                            if failure == "network":
                                raise requests.ConnectionError("private backend details")
                            return Mock(status_code=503, text="private backend details")
                        return normal_get(url, **kwargs)
                    self.get.side_effect = get
                    response, result = self.request([
                        {"strichcode": "80001", "menge": 2},
                        {"strichcode": "80002", "menge": 1},
                    ])
                    self.assertEqual(response.status_code, 503, result)
                    self.assertFalse(result["success"])
                    self.assertNotIn("positionen", result)
                    self.assertNotIn("private backend details", result["error"])

    def test_invalid_catalog_responses_are_failures_not_false_unavailability(self):
        for data in ({}, {"value": None}, {"value": [None]}, []):
            with self.subTest(data=data):
                self.records["dl_shopfreigabes"] = data
                response, result = self.request()
                self.assertEqual(response.status_code, 503, result)
    def test_invalid_backend_json_returns_only_a_friendly_error_for_every_lookup(self):
        for entity in self.records:
            with self.subTest(entity=entity):
                def get(url, **kwargs):
                    if entity in url:
                        return Mock(status_code=200, json=Mock(side_effect=ValueError("private backend details")), text="")
                    return self.get_record(url, **kwargs)
                self.get.side_effect = get
                response, result = self.request()
                self.assertEqual(response.status_code, 503, result)
                self.assertNotIn("private backend details", result["error"])
                self.assertNotIn("positionen", result)

    def test_auth_and_current_mandate_and_approval_gates_are_preserved(self):
        self.jwt.return_value = None
        response, _ = self.request()
        self.assertEqual(response.status_code, 401)
        self.get.assert_not_called()
        self.jwt.return_value = {"sub": self.customer["dl_shopkundeid"], "email": self.customer["dl_email"]}
        for changes in (
            {"dl_mandatsstatus": "widerrufen"}, {"dl_shopkonto_status": "beantragt"},
            {"dl_aktiv": False}, {"dl_schapfl_kundennummer": ""},
        ):
            with self.subTest(changes=changes):
                baseline = self.customer.copy()
                self.customer.update(changes)
                response, _ = self.request()
                self.assertEqual(response.status_code, 403)
                self.customer.clear()
                self.customer.update(baseline)

    def test_bad_quantities_and_duplicates_are_rejected_even_for_unavailable_items(self):
        for positions in (
            [{"strichcode": "80005", "menge": "NaN"}],
            [{"strichcode": "80005", "menge": 0}],
            [{"strichcode": "80005", "menge": 100}],
            [{"strichcode": 80005, "menge": 1}],
            [{"strichcode": "80001", "menge": 1.5}],
            [{"strichcode": "80005", "menge": 1}, {"strichcode": "80005", "menge": 2}],
        ):
            with self.subTest(positions=positions):
                response, result = self.request(positions)
                self.assertEqual(response.status_code, 400, result)

    def test_unknown_preview_action_cannot_fall_through_to_checkout(self):
        response, result = self.request(action="reorder-previe")
        self.assertEqual(response.status_code, 400, result)

    def test_checkout_revalidates_release_and_weekday_after_an_eligible_preview(self):
        response, result = self.request()
        self.assertEqual(response.status_code, 200, result)
        for changes in ({"dl_gueltig_bis": "2026-01-04"}, {"dl_verfuegbare_tage": "2"}):
            with self.subTest(changes=changes):
                release = self.records["dl_shopfreigabes"]["value"][0]
                baseline = release.copy()
                release.update(changes)
                request = func.HttpRequest(
                    method="POST", url="https://local.invalid/api/shop-order",
                    body=json.dumps({
                        "positionen": [{"strichcode": "80001", "menge": 2}],
                        "abholslot": {"datum": "2026-01-05", "period": "vm"},
                    }).encode(),
                )
                response = shop_order.main(request)
                self.assertEqual(response.status_code, 400, response.get_body())
                for write in self.writes:
                    write.assert_not_called()
                release.clear()
                release.update(baseline)


if __name__ == "__main__":
    unittest.main()
