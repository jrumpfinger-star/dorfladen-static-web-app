import importlib.util
import json
import sys
import unittest
import requests
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

import azure.functions as func


ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "api"
sys.path.insert(0, str(API))

SPEC = importlib.util.spec_from_file_location("shop_order_validation", API / "shop-order" / "__init__.py")
shop_order = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = shop_order
SPEC.loader.exec_module(shop_order)
ARTICLES_SPEC = importlib.util.spec_from_file_location("shop_articles_validation", API / "shop-articles" / "__init__.py")
shop_articles = importlib.util.module_from_spec(ARTICLES_SPEC)
ARTICLES_SPEC.loader.exec_module(shop_articles)
ADMIN_SPEC = importlib.util.spec_from_file_location("shop_admin_catalog", API / "shop-admin" / "__init__.py")
shop_admin = importlib.util.module_from_spec(ADMIN_SPEC)
ADMIN_SPEC.loader.exec_module(shop_admin)


class DataverseResponse:
    status_code = 200
    text = ""

    def __init__(self, value):
        self.value = value

    def json(self):
        return {"value": self.value}


class EntityResponse:
    status_code = 200
    text = ""

    def __init__(self, value):
        self.value = value

    def json(self):
        return self.value


class ShopOrderValidationTests(unittest.TestCase):
    def test_customer_receives_delivery_reasons_without_internal_pack_metadata(self):
        order = {
            "dl_status": 6, "dl_bestellnummer": "TEST-1", "dl_gesamtsumme": 3,
            "dl_positionen_json": json.dumps([{"artikelnummer": "1", "bezeichnung": "Brot", "menge": 1, "einheit": "Stk"}]),
            "dl_pack_json": json.dumps({"finalisiert": True, "gepackt_von": "internal-fixture", "items": [
                {"artikelnummer": "1", "bezeichnung": "Brot", "bestellt_menge": 2,
                 "einheit": "Stk", "gepackt_menge": 1, "liefergrund": "Nur ein Brot verfügbar"},
            ]}),
        }
        req = func.HttpRequest(method="GET", url="https://example.invalid/api/shop-order", params={"mode": "customer"}, body=b"")
        with patch.object(shop_order, "_verify_jwt", return_value={"email": "fixture@example.invalid"}), \
                patch.object(shop_order, "_load_current_customer", return_value=({}, None)), \
                patch.object(shop_order.requests, "get", return_value=DataverseResponse([order])):
            response = shop_order._handle_get(req, "fixture", "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        result = json.loads(response.get_body())["orders"][0]
        self.assertEqual(result["lieferabweichungen"], ["Brot: bestellt 2 Stk → geliefert 1 Stk; Grund: Nur ein Brot verfügbar"])
        self.assertIsNone(result["pack_data"])
        self.assertNotIn("internal-fixture", str(result))

    def test_corrupted_customer_pack_details_are_reported_instead_of_hidden(self):
        req = func.HttpRequest(method="GET", url="https://example.invalid/api/shop-order", params={"mode": "customer"}, body=b"")
        with patch.object(shop_order, "_verify_jwt", return_value={"email": "fixture@example.invalid"}), \
                patch.object(shop_order, "_load_current_customer", return_value=({}, None)), \
                patch.object(shop_order.requests, "get", return_value=DataverseResponse([{"dl_pack_json": "broken"}])):
            response = shop_order._handle_get(req, "fixture", "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 500)
        self.assertFalse(json.loads(response.get_body())["success"])

    def test_bakery_catalog_classifies_old_positions_without_writes(self):
        with patch.object(shop_admin, "fetch_all_records", return_value=[{
            "cr5d4_artikelnummeredeka": "0004711", "cr5d4_strichcode": "00080001", "cr5d4_warengruppebez": "Backwaren",
        }]), patch.object(shop_admin.requests, "post") as write:
            response = shop_admin._bakery_catalog("https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_body())["articles"], [{
            "artikelnummer": "0004711", "strichcode": "00080001", "warengruppe": "Backwaren",
        }])
        write.assert_not_called()
        with patch.object(shop_admin, "fetch_all_records", side_effect=RuntimeError("fixture")):
            response = shop_admin._bakery_catalog("https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 503)
        self.assertFalse(json.loads(response.get_body())["success"])

    def test_customer_access_uses_real_account_guard(self):
        customer = {"dl_email": "fixture@example.invalid", "dl_aktiv": True, "dl_konto_status": "aktiv"}
        user = {"sub": "00000000-0000-0000-0000-000000000001", "email": customer["dl_email"]}
        with patch.object(shop_order, "get_customer_records", return_value=EntityResponse(customer)):
            account, error = shop_order._load_current_customer(user, "https://dataverse.invalid", {})
        self.assertEqual(account, customer)
        self.assertIsNone(error)
        for change, expected in [({"dl_email": "other@example.invalid"}, 401), ({"dl_aktiv": False}, 403)]:
            with self.subTest(change=change), patch.object(shop_order, "get_customer_records", return_value=EntityResponse({**customer, **change})):
                account, error = shop_order._load_current_customer(user, "https://dataverse.invalid", {})
            self.assertIsNone(account)
            self.assertEqual(error.status_code, expected)

    checkout_payload = {
        "dl_bestellnummer": "TEST-1", "dl_kunde_email": "fixture@example.invalid",
        "dl_positionen_json": "[]", "dl_gesamtsumme": 0, "dl_status": 0,
    }
    settings = {
        "shop_mindestbestellwert": Decimal("10"),
        "shop_vorlauf_h": Decimal("2"),
        "shop_abhol_offset_h": Decimal("1"),
    }

    def transaction_response(self, statuses):
        response = requests.Response()
        response.status_code = 200
        response.headers["Content-Type"] = "multipart/mixed; boundary=response"
        parts = [
            f"--response\r\nContent-Type: application/http\r\n\r\nHTTP/1.1 {status} Result\r\n\r\n{{}}\r\n"
            for status in statuses
        ]
        response._content = ("".join(parts) + "--response--\r\n").encode()
        return response

    def test_checkout_and_account_version_check_share_one_atomic_changeset(self):
        customer = {"dl_shopkundeid": "00000000-0000-0000-0000-000000000001", "@odata.etag": 'W/"42"'}
        with patch.object(shop_order.requests, "post", return_value=self.transaction_response([204, 201, 204])) as post:
            response, error = shop_order._store_checkout_transaction(
                customer, self.checkout_payload, "https://dataverse.invalid", {}
            )
        self.assertIsNone(error)
        self.assertEqual(response.status_code, 200)
        post.assert_called_once()
        self.assertTrue(post.call_args.args[0].endswith("/$batch"))
        body = post.call_args.kwargs["data"].decode()
        self.assertIn('If-Match: W/"42"', body)
        self.assertIn("PATCH https://dataverse.invalid/api/data/v9.2/dl_shopkundes", body)
        self.assertIn("POST https://dataverse.invalid/api/data/v9.2/dl_shopbestellungs", body)
        self.assertIn('"dl_bestellnummer":"TEST-1"', body)
        self.assertIn("dl_shopoutboxes(", body)
        self.assertIn("If-None-Match: *", body)

    def test_concurrent_withdrawal_aborts_checkout_changeset(self):
        customer = {"dl_shopkundeid": "00000000-0000-0000-0000-000000000001", "@odata.etag": 'W/"42"'}
        with patch.object(shop_order.requests, "post", return_value=self.transaction_response([412])) as post:
            response, error = shop_order._store_checkout_transaction(customer, self.checkout_payload, "https://dataverse.invalid", {})
        self.assertIsNone(response)
        self.assertEqual(error.status_code, 409)
        post.assert_called_once()

    def test_outbox_failure_does_not_confirm_checkout(self):
        customer = {"dl_shopkundeid": "00000000-0000-0000-0000-000000000001", "@odata.etag": 'W/"42"'}
        for statuses in ([204, 201], [500], [204, 201, 500]):
            with self.subTest(statuses=statuses), patch.object(
                shop_order.requests, "post", return_value=self.transaction_response(statuses),
            ) as post:
                result, error = shop_order._store_checkout_transaction(
                    customer, self.checkout_payload, "https://dataverse.invalid", {},
                )
            self.assertIsNone(result)
            self.assertEqual(error.status_code, 503)
            post.assert_called_once()

    def test_missing_account_version_never_writes_order(self):
        with patch.object(shop_order.requests, "post") as post:
            response, error = shop_order._store_checkout_transaction({}, {}, "https://dataverse.invalid", {})
        self.assertIsNone(response)
        self.assertEqual(error.status_code, 503)
        post.assert_not_called()

    def test_unapproved_customer_is_blocked_before_catalog_lookup(self):
        customer = {
            "dl_email": "kunde@example.com",
            "dl_aktiv": True,
            "dl_konto_status": "aktiv",
            "dl_email_verifiziert": True,
            "dl_shopkonto_status": "beantragt",
            "dl_mandatsstatus": "beantragt",
            "dl_schapfl_kundennummer": "",
        }
        request = type("Request", (), {
            "get_json": lambda self: {"positionen": [{"strichcode": "4001234567890", "menge": 1}]},
            "headers": {},
        })()
        with patch.object(shop_order, "_verify_jwt", return_value={
            "sub": "00000000-0000-0000-0000-000000000001",
            "email": "kunde@example.com",
        }), patch.object(shop_order.requests, "get", return_value=EntityResponse(customer)) as get:
            response = shop_order._handle_post(request, "token", "https://dataverse.invalid", {})

        self.assertEqual(response.status_code, 403)
        self.assertEqual(get.call_count, 1)

    def test_ineligible_current_account_never_reaches_checkout(self):
        baseline = {
            "dl_shopkundeid": "00000000-0000-0000-0000-000000000001",
            "dl_email": "kunde@example.invalid", "dl_aktiv": True,
            "dl_konto_status": "aktiv", "dl_email_verifiziert": True,
            "dl_shopkonto_status": "freigegeben", "dl_mandatsstatus": "aktiv",
            "dl_schapfl_kundennummer": "00012345",
        }
        cases = [
            {"dl_email_verifiziert": False}, {"dl_aktiv": False},
            {"dl_konto_status": "loeschung_beantragt"}, {"dl_konto_status": "geloescht"},
            {"dl_shopkonto_status": "abgelehnt"}, {"dl_shopkonto_status": "beantragt"},
            {"dl_mandatsstatus": "widerrufen"}, {"dl_schapfl_kundennummer": ""},
        ]
        request = func.HttpRequest(method="POST", url="https://local.invalid/api/shop-order", body=b"{}")
        for state in cases:
            with self.subTest(state=state), patch.object(shop_order, "_verify_jwt", return_value={
                "sub": baseline["dl_shopkundeid"], "email": baseline["dl_email"],
            }), patch.object(shop_order.requests, "get", return_value=EntityResponse({**baseline, **state})), \
                    patch.object(shop_order.requests, "post") as save:
                response = shop_order._handle_post(request, "fixture", "https://dataverse.invalid", {})
            self.assertEqual(response.status_code, 403)
            save.assert_not_called()

    def test_pickup_times_are_server_owned_and_cutoff_is_enforced(self):
        now = datetime(2026, 1, 5, 4, 0, tzinfo=timezone.utc)
        hours = [{"dl_vormittag_von": "06:30", "dl_vormittag_bis": "14:00"}]
        with patch.object(shop_order, "jetzt_lokal", return_value=now), \
                patch.object(shop_order.requests, "get", return_value=DataverseResponse(hours)):
            _, slot = shop_order._resolve_pickup_slot({
                "datum": "2026-01-05", "period": "vm",
                "label": "forged", "abhol_von": "00:00", "abhol_bis": "23:59",
            }, self.settings, "https://dataverse.invalid", {})
            self.assertEqual((slot["label"], slot["abhol_von"], slot["abhol_bis"]), ("Vormittag", "07:30", "14:00"))
            with patch.object(shop_order, "jetzt_lokal", return_value=now.replace(hour=4, minute=30)):
                with self.assertRaisesRegex(ValueError, "Bestellschluss"):
                    shop_order._resolve_pickup_slot({"datum": "2026-01-05", "period": "vm"}, self.settings, "https://dataverse.invalid", {})
            with self.assertRaisesRegex(ValueError, "nicht verfügbar"):
                shop_order._resolve_pickup_slot({"datum": "2026-01-05", "period": "nm"}, self.settings, "https://dataverse.invalid", {})

    def test_past_holiday_and_closed_pickup_dates_are_rejected(self):
        with patch.object(shop_order, "jetzt_lokal", return_value=datetime(2026, 1, 5, tzinfo=timezone.utc)), \
                patch.object(shop_order.requests, "get", return_value=DataverseResponse([{"dl_geschlossen": True}])):
            for date in ("2026-01-04", "2026-01-06", "2026-01-13", "2026-01-07"):
                with self.subTest(date=date), self.assertRaises(ValueError):
                    shop_order._resolve_pickup_slot({"datum": date, "period": "vm"}, self.settings, "https://dataverse.invalid", {})

    def test_pickup_uses_shop_hours_when_post_office_has_the_same_weekday(self):
        shop = {"dl_name": "Dorfladen", "dl_vormittag_von": "06:30", "dl_vormittag_bis": "14:00"}
        post = {"dl_name": "Postfiliale", "dl_vormittag_von": "09:00", "dl_vormittag_bis": "14:00"}

        def get(url, **kwargs):
            filtered = "dl_name eq 'Dorfladen'" in kwargs["params"]["$filter"]
            return DataverseResponse([shop] if filtered else [shop, post])

        with patch.object(shop_order, "jetzt_lokal", return_value=datetime(2026, 1, 5, 4, tzinfo=timezone.utc)), \
                patch.object(shop_order.requests, "get", side_effect=get):
            _, slot = shop_order._resolve_pickup_slot(
                {"datum": "2026-01-05", "period": "vm"},
                self.settings, "https://dataverse.invalid", {},
            )
        self.assertEqual((slot["abhol_von"], slot["abhol_bis"]), ("07:30", "14:00"))

    def test_failed_or_invalid_settings_never_silently_reduce_order_constraints(self):
        for response in (
            Mock(status_code=503),
            DataverseResponse([{"dl_schluessel": "shop_mindestbestellwert", "dl_wert": "NaN"}]),
            DataverseResponse([{"dl_schluessel": "shop_vorlauf_h", "dl_wert": "-1"}]),
        ):
            with self.subTest(response=response), patch.object(shop_order.requests, "get", return_value=response):
                with self.assertRaises(RuntimeError):
                    shop_order._load_checkout_settings("https://dataverse.invalid", {})

    def test_complete_checkout_uses_current_profile_prices_and_canonical_slot(self):
        customer_id = "00000000-0000-0000-0000-000000000001"
        def get(url, **kwargs):
            if "dl_shopkundes" in url:
                return EntityResponse({
                    "dl_shopkundeid": customer_id, "@odata.etag": 'W/"42"',
                    "dl_email": "kunde@example.invalid", "dl_aktiv": True,
                    "dl_konto_status": "aktiv", "dl_email_verifiziert": True,
                    "dl_shopkonto_status": "freigegeben", "dl_mandatsstatus": "aktiv",
                    "dl_schapfl_kundennummer": "00012345", "dl_vorname": "Anna",
                })
            if "dl_seiteninhalts" in url:
                return DataverseResponse([])
            if "dl_oeffnungszeits" in url:
                return DataverseResponse([{"dl_vormittag_von": "06:30", "dl_vormittag_bis": "14:00"}])
            if "dl_shopfreigabes" in url:
                return DataverseResponse([{"dl_strichcode": "80001", "dl_aktiv": True, "dl_verfuegbare_tage": "1"}])
            if "cr5d4_tables" in url:
                return DataverseResponse([{
                    "cr5d4_strichcode": "80001", "cr5d4_artikelbezeichnung": "Bauernbrot",
                    "cr5d4_artikelnummeredeka": "ED-1", "cr5d4_vk_dorf": 6,
                }])
            if "dl_angebotes" in url:
                if kwargs["params"]["$filter"] != "dl_status eq 101001" or "dl_preis" not in kwargs["params"]["$select"].split(","):
                    return Mock(status_code=400, text="Could not find a property named 'dl_angebotspreis'.")
                return DataverseResponse([])
            self.fail("Unexpected endpoint: " + url)
        notify = Mock(wraps=importlib.import_module("shop-notify"))
        notify.dispatch_saved_order.return_value = {
            "notification": {"status": "accepted", "persisted": True, "error": ""},
        }
        request = func.HttpRequest(
            method="POST", url="https://local.invalid/api/shop-order",
            body=json.dumps({
                "positionen": [{"strichcode": "80001", "menge": 2, "einzelpreis": 0.01}],
                "abholslot": {"datum": "2026-01-05", "period": "vm", "abhol_von": "00:00"},
            }).encode(),
        )
        with patch.object(shop_order, "_verify_jwt", return_value={"sub": customer_id, "email": "kunde@example.invalid"}), \
                patch.object(shop_order, "jetzt_lokal", return_value=datetime(2026, 1, 5, 4, tzinfo=timezone.utc)), \
                patch.object(shop_order.requests, "get", side_effect=get), \
                patch.object(shop_order.requests, "post", return_value=self.transaction_response([204, 201, 204])) as post, \
                patch.dict(sys.modules, {"shop-notify": notify}):
            response = shop_order._handle_post(request, "fixture", "https://dataverse.invalid", {})
        self.assertEqual(response.status_code, 201, response.get_body())
        self.assertEqual(json.loads(response.get_body())["gesamtsumme"], 12)
        batch = post.call_args_list[0].kwargs["data"].decode()
        self.assertIn('If-Match: W/"42"', batch)
        self.assertIn('07:30', batch)
        self.assertNotIn('00:00', batch)
        notify.dispatch_saved_order.assert_called_once()
        self.assertEqual(notify.dispatch_saved_order.call_args.args[3], "confirmation")
        self.assertEqual(json.loads(response.get_body())["notification"]["status"], "accepted")
        notify.send_email.assert_not_called()
        post.assert_called_once()

    def test_catalog_price_and_identity_replace_client_values(self):
        barcode = "4001234567890"

        def fake_get(url, **kwargs):
            if "dl_shopfreigabes" in url:
                return DataverseResponse([{
                    "dl_strichcode": barcode,
                    "dl_aktiv": True,
                    "dl_gueltig_bis": "2099-12-31",
                    "dl_verfuegbare_tage": "1",
                }])
            if "cr5d4_tables" in url:
                return DataverseResponse([{
                    "cr5d4_tableid": "table-1",
                    "cr5d4_artikelnummeredeka": "ED-100",
                    "cr5d4_artikelbezeichnung": "Wurst aus Stamm",
                    "cr5d4_strichcode": barcode,
                    "cr5d4_vk_dorf": 20,
                    "cr5d4_warengruppebez": "Fleisch & Wurst",
                    "cr5d4_mengentyp": "kg",
                    "cr5d4_mengeneinheit": 0,
                    "cr5d4_gpfaktor": 1,
                    "cr5d4_mengenerfassung": "3",
                    "cr5d4_bestelleinheit": "kg",
                }])
            if "dl_angebotes" in url:
                return DataverseResponse([{
                    "dl_artikelnummer": barcode,
                    "dl_preis": 1.5,
                }])
            self.fail("Unexpected Dataverse endpoint: " + url)

        client_positions = [{
            "strichcode": barcode,
            "artikelnummer": "forged",
            "bezeichnung": "Manipulierter Artikel",
            "menge": 0.5,
            "einheit": "Stück",
            "einzelpreis": 0.01,
            "gewichtsware": False,
            "warengruppe": "Backwaren",
        }]
        with patch.object(shop_order.requests, "get", side_effect=fake_get):
            catalog = shop_order._load_checkout_catalog(
                client_positions, "https://dataverse.invalid", {}, datetime(2026, 1, 5)
            )

        clean, total = shop_order._clean_order_positions(client_positions, catalog)
        self.assertEqual(clean[0]["artikelnummer"], "ED-100")
        self.assertEqual(clean[0]["bezeichnung"], "Wurst aus Stamm")
        self.assertEqual(clean[0]["warengruppe"], "Fleisch & Wurst")
        self.assertEqual(clean[0]["einheit"], "kg")
        self.assertEqual(clean[0]["einzelpreis"], 15.0)
        self.assertEqual(clean[0]["positionspreis"], 7.5)
        self.assertEqual(total, 7.5)

    def test_catalog_and_checkout_share_real_offer_schema_barcode_and_validity(self):
        barcode = "4001234567890"
        article = {
            "cr5d4_strichcode": barcode, "cr5d4_artikelnummeredeka": "ED-100",
            "cr5d4_artikelbezeichnung": "Bauernbrot", "cr5d4_vk_dorf": 4.1,
        }
        offers = [
            {"dl_artikelnummer": barcode, "dl_preis": 3.5, "dl_statt_preis": 4.1,
             "dl_gueltig_von": "2026-01-05", "dl_gueltig_bis": "2026-01-05"},
            {"dl_artikelnummer": barcode, "dl_preis": 1,
             "dl_gueltig_von": "2026-01-06"},
            {"dl_artikelnummer": barcode, "dl_preis": 2,
             "dl_gueltig_bis": "2026-01-04"},
        ]

        def get(url, **kwargs):
            if "dl_shopfreigabes" in url:
                return DataverseResponse([{"dl_strichcode": barcode, "dl_aktiv": True}])
            if "cr5d4_tables" in url:
                return DataverseResponse([article])
            if "dl_angebotes" in url:
                params = kwargs.get("params") or {key: values[0] for key, values in parse_qs(urlparse(url).query).items()}
                if params.get("$filter") != "dl_status eq 101001" or "dl_preis" not in params.get("$select", "").split(","):
                    return Mock(status_code=400, text="Could not find a property named 'dl_angebotspreis'.")
                return DataverseResponse(offers)
            self.fail("Unexpected endpoint: " + url)

        positions = [{"strichcode": barcode, "menge": 3}]
        with patch.object(shop_order.requests, "get", side_effect=get), \
                patch.object(shop_order, "jetzt_lokal", return_value=datetime(2026, 1, 5)), \
                patch.object(shop_articles, "heute_iso", return_value="2026-01-05"), \
                patch.object(shop_articles, "get_token", return_value="offline-fixture"), \
                patch.object(shop_articles, "_cache", {"data": None, "ts": 0}):
            catalog = shop_order._load_checkout_catalog(positions, "https://dataverse.invalid", {})
            clean, total = shop_order._clean_order_positions(positions, catalog)
            response = shop_articles.main(func.HttpRequest(method="GET", url="https://local.invalid/api/shop-articles", body=b""))

        self.assertEqual(response.status_code, 200, response.get_body())
        displayed = json.loads(response.get_body())["articles"][0]
        self.assertEqual(displayed["artikelnummer"], "ED-100")
        self.assertTrue(displayed["angebot"])
        self.assertEqual(displayed["angebot_preis"], 3.5)
        self.assertEqual(clean[0]["einzelpreis"], displayed["angebot_preis"])
        self.assertEqual(total, Decimal("10.50"))

    def test_catalog_does_not_hide_unavailable_or_invalid_offer_prices(self):
        for response in (
            Mock(status_code=503, text="Backend unavailable"),
            DataverseResponse([{"dl_artikelnummer": "80001", "dl_preis": "NaN"}]),
            DataverseResponse([{"dl_artikelnummer": "80001", "dl_preis": None}]),
        ):
            with self.subTest(response=response), patch.object(shop_articles.requests, "get", return_value=response):
                with self.assertRaises(RuntimeError):
                    shop_articles._load_angebote("https://dataverse.invalid", {})

    def test_invalid_quantity_is_rejected(self):
        positionen = [{"strichcode": "4001234567890", "menge": 0}]
        catalog = {
            "4001234567890": {
                "artikelnummer": "ED-100",
                "bezeichnung": "Wurst",
                "einheit": "Stück",
                "gewichtsware": False,
                "einzelpreis": 2.0,
            }
        }
        with self.assertRaises(ValueError):
            shop_order._clean_order_positions(positionen, catalog)

    def test_release_must_remain_valid_on_pickup_day(self):
        with patch.object(shop_order, "jetzt_lokal", return_value=datetime(2026, 1, 5)), \
                patch.object(shop_order, "_fetch_all_dataverse", return_value=[{
                    "dl_strichcode": "80001", "dl_aktiv": True, "dl_gueltig_bis": "2026-01-05",
                }]) as fetch:
            with self.assertRaisesRegex(ValueError, "nicht mehr.*freigegeben"):
                shop_order._load_checkout_catalog(
                    [{"strichcode": "80001", "menge": 1}], "https://dataverse.invalid", {}, datetime(2026, 1, 7)
                )
        fetch.assert_called_once()

    def test_duplicate_barcode_is_rejected(self):
        positionen = [
            {"strichcode": "4001234567890", "menge": 1},
            {"strichcode": "4001234567890", "menge": 1},
        ]
        catalog = {
            "4001234567890": {
                "artikelnummer": "ED-100",
                "bezeichnung": "Wurst",
                "einheit": "Stück",
                "gewichtsware": False,
                "einzelpreis": 2.0,
            }
        }
        with self.assertRaises(ValueError):
            shop_order._clean_order_positions(positionen, catalog)

    def test_shared_catalog_price_rounding_remains_consistent(self):
        self.assertEqual(
            shop_order.calc_menge_vk(19.99, "kg", 0, 1, "3", "Fleisch & Wurst"),
            (2.0, "100 g"),
        )


if __name__ == "__main__":
    unittest.main()
