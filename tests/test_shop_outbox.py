"""Offline TC-BF-10/11 coverage; every network and provider boundary is mocked."""

import copy
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import azure.functions as func
import requests


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from shared.shop_outbox import DataverseOutbox, OutboxError, dispatch_status_notification


def load_api(name, folder):
    spec = importlib.util.spec_from_file_location(name, ROOT / "api" / folder / "__init__.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


notify = load_api("shop_outbox_notify_test", "shop-notify")
setup = load_api("shop_outbox_setup_test", "shop-setup")
order_api = load_api("shop_outbox_order_test", "shop-order")
ORDER_ID = "00000000-0000-0000-0000-000000000001"


def response(status, data=None):
    result = Mock(status_code=status, text="")
    result.json.return_value = copy.deepcopy(data)
    return result


class MemoryDataverse:
    """Implements the actual conditional HTTP contract, not an outbox mock."""

    def __init__(self):
        self.rows = {}
        self.events = []
        self.fail_next_write = False
        self.fail_create = False
        self.conflict_next_write = False
        self.missing = False

    def request(self, method, url, headers, timeout, **kwargs):
        self.events.append((method, url, copy.deepcopy(kwargs)))
        if self.missing:
            return response(404)
        if method == "GET" and not url.endswith(")"):
            return response(200, {"value": list(self.rows.values())})
        record_id = url.rsplit("(", 1)[-1].rstrip(")")
        row = self.rows.get(record_id)
        if method == "GET":
            return response(200, row) if row else response(404)
        assert method == "PATCH", method
        if headers.get("If-None-Match") == "*":
            if self.fail_create:
                return response(500)
            if row:
                return response(412)
            row = {**copy.deepcopy(kwargs["json"]), "dl_shopoutboxid": record_id, "@odata.etag": 'W/"1"'}
            self.rows[record_id] = row
            return response(204)
        assert headers.get("If-Match"), "State mutation requires ETag"
        if self.conflict_next_write:
            self.conflict_next_write = False
            return response(412)
        if headers["If-Match"] != row["@odata.etag"]:
            return response(412)
        if self.fail_next_write:
            self.fail_next_write = False
            return response(500)
        row.update(copy.deepcopy(kwargs["json"]))
        row["@odata.etag"] = 'W/"' + str(int(row["@odata.etag"][3:-1]) + 1) + '"'
        return response(200, row)


class ShopOutboxTests(unittest.TestCase):
    def setUp(self):
        self.dv = MemoryDataverse()
        self.order = {
            "dl_shopbestellungid": ORDER_ID, "dl_bestellnummer": "DL-TEST-1",
            "dl_kunde_email": "kunde@example.test", "dl_kunde_name": "Test",
            "dl_status": 1, "dl_gesamtsumme": 3,
            "dl_positionen_json": json.dumps([{
                "artikelnummer": "1", "bezeichnung": "Brot", "menge": 1,
                "einheit": "Stk", "einzelpreis": 3, "positionspreis": 3,
            }]),
            "dl_pack_json": json.dumps({"finalisiert": True, "items": [
                {"artikelnummer": "2", "bezeichnung": "Käse", "nicht_lieferbar": True},
            ]}),
        }
        self.order_get = Mock(side_effect=lambda *a, **k: response(200, {"value": [self.order]}))
        patches = [
            patch("shared.shop_outbox.requests.request", side_effect=self.dv.request),
            patch.object(notify.requests, "get", self.order_get),
            patch.object(notify, "get_token", return_value="offline-test"),
            patch("shared.auth.admin_auth_required", return_value=None),
            patch.object(notify, "get_contact_info", return_value={
                "name": "Testladen", "adresse": "Dorfplatz", "telefon": "08000",
                "email": "laden@example.test",
            }),
            patch.object(notify, "send_email", return_value=(True, "sent")),
            patch("shared.push.send_push_notification", return_value={
                "success": True, "sent": 1, "failed": 0, "removed": 0, "total": 1,
            }),
            patch("shared.urls.get_public_origin", return_value="https://example.test"),
        ]
        self.mocks = [p.start() for p in patches]
        for p in patches:
            self.addCleanup(p.stop)
        self.email = self.mocks[5]
        self.push = self.mocks[6]

    def call(self, body):
        req = func.HttpRequest(
            method="POST", url="https://example.test/api/shop-notify",
            headers={}, params={}, route_params={}, body=json.dumps(body).encode(),
        )
        result = notify.main(req)
        return result.status_code, json.loads(result.get_body() or b"{}")

    def send(self, **kwargs):
        return self.call({"bestellnummer": "DL-TEST-1", "type": "missing_items", **kwargs})

    def status(self):
        return self.call({"action": "status", "bestellnummer": "DL-TEST-1"})

    def retry(self, item, **kwargs):
        return self.call({
            "action": "retry", "outbox_id": item["id"], "version": item["version"], **kwargs,
        })

    def test_persists_saved_snapshot_before_any_provider_and_ignores_browser_values(self):
        def email(*args):
            row = next(iter(self.dv.rows.values()))
            state = json.loads(row["dl_delivery_json"])
            self.assertEqual(state["channels"]["email"]["status"], "sending")
            return True, "sent"
        self.email.side_effect = email
        code, result = self.send(kunde_email="forged@example.test", positionen=[], gesamtsumme=999)
        self.assertEqual(code, 200)
        self.assertTrue(result["outbox"]["complete"])
        self.assertEqual(self.email.call_args.args[0], "kunde@example.test")
        self.assertIn("Brot", self.email.call_args.args[4])
        self.assertIn("3,00 €", self.email.call_args.args[4])
        self.assertNotIn("999", self.email.call_args.args[4])
        self.assertNotIn("snapshot", result["outbox"])
        self.assertNotIn("kunde_email", result["outbox"])

    def test_partial_quantities_come_from_saved_pack(self):
        self.order["dl_pack_json"] = json.dumps({"finalisiert": True, "items": [
            {"artikelnummer": "1", "bezeichnung": "Brot", "teilmenge": True},
        ]})
        code, _ = self.send()
        self.assertEqual(code, 200)
        self.assertIn("Brot (Teilmenge)", self.email.call_args.args[3])

    def test_partial_quantity_does_not_depend_on_browser_hint_flag(self):
        self.order["dl_pack_json"] = json.dumps({"finalisiert": True, "items": [
            {"artikelnummer": "1", "bezeichnung": "Gewichtsware", "teilmenge": False,
             "bestellt_menge": 1, "gepackt_menge": 500, "gepackt_menge_einheit": "g"},
        ]})
        self.assertEqual(self.send()[0], 200)
        self.assertIn("Gewichtsware (Teilmenge)", self.email.call_args.args[3])

    def test_zero_saved_total_is_displayed_explicitly(self):
        self.order["dl_gesamtsumme"] = 0
        self.assertEqual(self.send()[0], 200)
        self.assertIn("0,00 €", self.email.call_args.args[4])

    def test_failed_or_unfinalized_save_cannot_notify(self):
        for raw in ('{}', '{"finalisiert": false, "items": []}'):
            self.order["dl_pack_json"] = raw
            code, result = self.send()
            self.assertEqual(code, 409)
            self.assertEqual(result["code"], "order_not_saved")
        self.assertFalse(self.dv.rows)
        self.email.assert_not_called()
        self.push.assert_not_called()

    def test_failed_saved_order_read_cannot_notify(self):
        self.order_get.side_effect = None
        for status, data in ((500, {}), (200, {"value": []}), (200, {"value": [self.order, self.order]})):
            self.order_get.return_value = response(status, data)
            self.assertGreaterEqual(self.send()[0], 400)
        self.email.assert_not_called()
        self.assertFalse(self.dv.rows)

    def test_missing_setup_and_create_failure_are_explicit(self):
        self.dv.missing = True
        code, result = self.send()
        self.assertEqual(code, 503)
        self.assertIn("Setup", result["error"])
        self.dv.missing = False
        self.dv.fail_create = True
        self.assertEqual(self.send()[0], 503)
        self.email.assert_not_called()
        self.push.assert_not_called()

    def test_repeated_send_and_status_reload_never_replay(self):
        first = self.send()[1]["outbox"]
        second = self.send()[1]["outbox"]
        reloaded = self.status()[1]["outbox"][0]
        self.assertEqual(first["id"], second["id"])
        self.assertEqual(first, reloaded)
        self.assertEqual(len(self.dv.rows), 1)
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.push.call_count, 1)

    def test_known_email_rejection_retries_only_email_with_current_version(self):
        self.email.return_value = False, "Graph API error 400: rejected"
        initial = self.send()[1]["outbox"]
        self.assertEqual(initial["channels"]["email"]["status"], "failed")
        self.assertEqual(self.send()[0], 200)
        self.assertEqual(self.email.call_count, 1)
        self.email.return_value = True, "sent"
        code, retried = self.retry(initial)
        self.assertEqual(code, 200)
        self.assertTrue(retried["outbox"]["complete"])
        self.assertEqual(self.email.call_count, 2)
        self.assertEqual(self.push.call_count, 1)
        history = retried["outbox"]["channels"]["email"]["history"]
        self.assertEqual([entry["status"] for entry in history], ["failed", "accepted"])

    def test_ambiguous_provider_exception_remains_unknown_across_reload(self):
        self.email.side_effect = requests.Timeout("opaque private provider details")
        initial = self.send()[1]["outbox"]
        self.assertEqual(initial["channels"]["email"]["status"], "unknown")
        self.assertTrue(initial["requires_unknown_confirmation"])
        self.send()
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.status()[1]["outbox"][0], initial)
        code, result = self.retry(initial)
        self.assertEqual(code, 409)
        self.assertEqual(result["code"], "unknown_confirmation_required")
        self.email.side_effect = None
        self.assertEqual(self.retry(initial, confirm_unknown=True)[0], 200)
        self.assertEqual(self.email.call_count, 2)

    def test_partial_push_failure_is_not_a_fake_success(self):
        self.push.return_value = {"success": True, "sent": 1, "failed": 1, "total": 2}
        initial = self.send()[1]["outbox"]
        self.assertFalse(initial["complete"])
        self.assertEqual(initial["channels"]["push"]["status"], "unknown")
        self.assertEqual(initial["channels"]["push"]["counts"]["sent"], 1)
        self.assertEqual(self.retry(initial)[0], 409)
        self.assertEqual(self.email.call_count, 1)

    def test_no_subscribers_is_explicit_skipped_not_delivered(self):
        self.push.return_value = {"success": True, "sent": 0, "failed": 0, "removed": 0, "total": 0}
        item = self.send()[1]["outbox"]
        self.assertEqual(item["channels"]["push"]["status"], "skipped")

    def test_retry_uses_persisted_original_snapshot_without_order_patch(self):
        self.email.return_value = False, "Graph API error 400"
        initial = self.send()[1]["outbox"]
        self.order["dl_gesamtsumme"] = 999
        self.order["dl_positionen_json"] = "[]"
        self.order_get.reset_mock()
        self.email.return_value = True, "sent"
        self.assertEqual(self.retry(initial)[0], 200)
        self.order_get.assert_not_called()
        self.assertIn("Brot", self.email.call_args.args[4])
        self.assertIn("3,00 €", self.email.call_args.args[4])
        self.assertTrue(all("dl_shopoutboxes" in event[1] for event in self.dv.events))

    def test_changed_saved_order_creates_distinct_message(self):
        first = self.send()[1]["outbox"]
        self.order["dl_gesamtsumme"] = 2
        second = self.send()[1]["outbox"]
        self.assertNotEqual(first["id"], second["id"])
        self.assertEqual(len(self.status()[1]["outbox"]), 2)

    def test_concurrent_claim_is_rejected_before_provider(self):
        self.dv.conflict_next_write = True
        code, result = self.send()
        self.assertEqual(code, 409)
        self.assertEqual(result["code"], "outbox_conflict")
        self.email.assert_not_called()
        self.push.assert_not_called()

    def test_two_workers_with_same_etag_cannot_both_dispatch(self):
        store = DataverseOutbox("https://example.test", {})
        snapshot = notify._saved_snapshot(self.order, "missing_items")
        first = store.ensure(ORDER_ID, "missing_items", snapshot)
        stale = copy.deepcopy(first)
        provider = Mock(return_value={"status": "accepted", "error": ""})
        providers = {"email": provider, "push": provider}
        store.dispatch(first, providers)
        with self.assertRaises(OutboxError) as conflict:
            store.dispatch(stale, providers)
        self.assertEqual(conflict.exception.status, 409)
        self.assertEqual(provider.call_count, 2)

    def test_unconfirmed_claim_write_cannot_send(self):
        self.dv.fail_next_write = True
        self.assertEqual(self.send()[0], 503)
        self.email.assert_not_called()
        self.push.assert_not_called()

    def test_duplicate_request_while_provider_active_cannot_send(self):
        def during_provider(*args):
            code, result = self.send()
            self.assertEqual(code, 409)
            self.assertEqual(result["code"], "outbox_busy")
            return True, "sent"
        self.email.side_effect = during_provider
        self.assertEqual(self.send()[0], 200)
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.push.call_count, 1)

    def test_stale_retry_version_does_not_send(self):
        self.email.return_value = False, "Graph API error 400"
        initial = self.send()[1]["outbox"]
        self.assertEqual(self.retry(initial, version='W/"0"')[0], 409)
        self.assertEqual(self.email.call_count, 1)

    def test_unconfirmed_result_save_exposes_unknown_after_lease_and_never_blind_replays(self):
        def email(*args):
            self.dv.fail_next_write = True
            return True, "sent"
        self.email.side_effect = email
        self.assertEqual(self.send()[0], 503)
        self.push.assert_not_called()
        with patch("shared.shop_outbox.time.time", return_value=10**12):
            item = self.status()[1]["outbox"][0]
            self.assertEqual(item["channels"]["email"]["status"], "unknown")
            self.assertEqual(self.send()[0], 200)
            self.assertEqual(self.email.call_count, 1)
            self.assertEqual(self.retry(item)[0], 409)

    def test_cancellation_requires_persisted_cancelled_status(self):
        self.assertEqual(self.send(type="cancelled")[0], 409)
        self.order.update({"dl_status": 4, "dl_positionen_json": "[]", "dl_gesamtsumme": 0,
                           "dl_storno_grund": "Keine Positionen verfügbar"})
        self.assertEqual(self.send(type="cancelled")[0], 200)
        self.assertIn("Keine Positionen verfügbar", self.email.call_args.args[3])

    def test_invalid_request_and_snapshot_never_send(self):
        for body in ([], {"action": "invented"}, {"action": "retry", "outbox_id": "not-guid"}):
            self.assertEqual(self.call(body)[0], 400)
        for value in ("not json", "null", "{}"):
            self.order["dl_positionen_json"] = value
            self.assertGreaterEqual(self.send()[0], 400)
        self.email.assert_not_called()

    def test_strict_staff_auth_before_any_dataverse_access(self):
        with patch("shared.auth.admin_auth_required", return_value=func.HttpResponse(status_code=401)):
            self.assertEqual(self.send()[0], 401)
        self.order_get.assert_not_called()
        self.assertFalse(self.dv.events)

    def test_new_instances_share_persisted_status(self):
        initial = self.send()[1]["outbox"]
        fresh = DataverseOutbox("https://example.test", {})
        loaded = fresh.get(initial["id"])
        self.assertEqual(fresh.public(loaded), initial)

    def test_staff_get_lists_persisted_status_and_is_not_cacheable(self):
        initial = self.send()[1]["outbox"]
        req = func.HttpRequest(
            method="GET", url="https://example.test/api/shop-notify",
            headers={}, params={"bestellnummer": "DL-TEST-1"}, route_params={}, body=b"",
        )
        result = notify.main(req)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(json.loads(result.get_body())["outbox"], [initial])
        self.assertEqual(result.headers["Cache-Control"], "no-store")
        self.assertEqual(self.email.call_count, 1)
        with patch("shared.auth.admin_auth_required", return_value=func.HttpResponse(status_code=401)):
            self.assertEqual(notify.main(req).status_code, 401)

    def test_retry_accepts_id_alias_but_requires_version(self):
        self.email.return_value = False, "Graph API error 400"
        initial = self.send()[1]["outbox"]
        self.assertEqual(self.call({"action": "retry", "id": initial["id"]})[0], 409)
        code, result = self.call({"action": "retry", "id": initial["id"], "version": initial["version"]})
        self.assertEqual(code, 200)
        self.assertEqual(result["outbox"]["channels"]["email"]["attempts"], 2)

    def test_internal_service_needs_no_staff_auth_and_never_replays_confirmation(self):
        self.order["dl_status"] = 0
        with patch("shared.auth.admin_auth_required", side_effect=AssertionError("No internal HTTP request")):
            first = notify.dispatch_saved_order(
                "https://example.test", {}, "DL-TEST-1", "confirmation", origin="https://example.test",
            )
            second = notify.dispatch_saved_order("https://example.test", {}, "DL-TEST-1", "confirmation")
        self.assertEqual(first["notification"]["status"], "accepted")
        self.assertTrue(first["notification"]["persisted"])
        self.assertEqual(first["notification"]["outbox_id"], second["notification"]["outbox_id"])
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.push.call_count, 1)
        self.assertIn("Lastschrift", self.email.call_args.args[3])

    def checkout(self, transaction_error=None, on_commit=None):
        self.order["dl_status"] = 0
        req = func.HttpRequest(
            method="POST", url="https://example.test/api/shop-order",
            headers={}, params={}, body=json.dumps({"positionen": [{"strichcode": "1", "menge": 1}]}).encode(),
        )
        def commit(*args):
            self.email.assert_not_called()
            self.push.assert_not_called()
            self.assertFalse(self.dv.rows)
            if on_commit:
                on_commit()
            return (None, transaction_error) if transaction_error is not None else (response(200), None)
        with patch.object(order_api, "_verify_jwt", return_value={"sub": ORDER_ID, "email": "kunde@example.test"}), \
                patch.object(order_api, "_load_checkout_customer", return_value=({"dl_shopkundeid": ORDER_ID}, None)), \
                patch.object(order_api, "_load_checkout_settings", return_value={"shop_mindestbestellwert": 0}), \
                patch.object(order_api, "_resolve_pickup_slot", return_value=(None, {
                    "datum": "2026-12-29", "period": "vm", "label": "Vormittag",
                    "abhol_von": "08:00", "abhol_bis": "12:00",
                })), \
                patch.object(order_api, "_load_checkout_catalog", return_value={}), \
                patch.object(order_api, "_clean_order_positions", return_value=(
                    json.loads(self.order["dl_positionen_json"]), self.order["dl_gesamtsumme"],
                )), \
                patch.object(order_api, "_generate_bestellnummer", return_value="DL-TEST-1"), \
                patch.object(order_api, "_store_checkout_transaction", side_effect=commit), \
                patch.dict(sys.modules, {"shop-notify": notify}), \
                patch.object(notify.requests, "post", side_effect=AssertionError("No public HTTP dispatch")):
            result = order_api._handle_post(req, "offline-test", "https://example.test", {})
        return result.status_code, json.loads(result.get_body())

    def test_checkout_dispatches_only_after_committed_order_and_returns_safe_status(self):
        code, result = self.checkout()
        self.assertEqual(code, 201)
        self.assertTrue(result["success"])
        self.assertEqual(result["notification"]["status"], "accepted")
        self.assertEqual(result["notification"]["channels"], {"email": "accepted", "push": "accepted"})
        self.assertNotIn("outbox", result)
        self.assertNotIn("history", result["notification"])
        notify.dispatch_saved_order("https://example.test", {}, "DL-TEST-1", "confirmation")
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.push.call_count, 1)

    def test_checkout_queue_failure_keeps_saved_order_success_with_explicit_warning(self):
        self.dv.missing = True
        with self.assertLogs(level="WARNING") as logs:
            code, result = self.checkout()
        self.assertEqual(code, 201)
        self.assertTrue(result["success"])
        self.assertEqual(result["notification"]["status"], "unavailable")
        self.assertIsNone(result["notification"]["persisted"])
        self.assertTrue(result["notification"]["error"])
        self.assertIn("notification outcome unavailable", " ".join(logs.output))
        self.email.assert_not_called()
        self.push.assert_not_called()

    def test_checkout_partial_failure_is_persisted_and_does_not_repeat_providers(self):
        self.email.return_value = False, "Graph API error 400: private provider details"
        with self.assertLogs(level="WARNING"):
            code, result = self.checkout()
        self.assertEqual(code, 201)
        summary = result["notification"]
        self.assertEqual(summary["status"], "partial_failure")
        self.assertTrue(summary["persisted"])
        self.assertEqual(summary["channels"], {"email": "failed", "push": "accepted"})
        self.assertNotIn("private provider", json.dumps(result))
        outcome = notify.dispatch_saved_order("https://example.test", {}, "DL-TEST-1", "confirmation")
        self.assertEqual(outcome["notification"], summary)
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.push.call_count, 1)

    def test_checkout_unknown_provider_outcome_is_not_claimed_delivered(self):
        self.email.side_effect = requests.Timeout("private exception text")
        with self.assertLogs(level="WARNING"):
            code, result = self.checkout()
        self.assertEqual(code, 201)
        summary = result["notification"]
        self.assertEqual(summary["status"], "unknown")
        self.assertEqual(summary["channels"]["email"], "unknown")
        self.assertNotIn("private exception", json.dumps(result))

    def test_unconfirmed_order_transaction_never_creates_outbox_or_calls_provider(self):
        code, _ = self.checkout(transaction_error=func.HttpResponse('{"success":false}', status_code=503))
        self.assertEqual(code, 503)
        self.assertFalse(self.dv.rows)
        self.email.assert_not_called()
        self.push.assert_not_called()

    def committed_notification(self, previous, committed):
        self.order_get.side_effect = lambda *a, **k: response(
            200, self.order if k.get("params", {}).get("$select") == "dl_bestellnummer"
            else {"value": [self.order]},
        )
        req = func.HttpRequest(method="PATCH", url="https://example.test/api/shop-admin", body=b"{}")
        with patch.dict(sys.modules, {"shop-notify": notify}):
            return dispatch_status_notification(req, "https://example.test", {}, ORDER_ID, previous, committed)

    def test_committed_ready_uses_server_derived_type(self):
        self.order["dl_status"] = 2
        summary = self.committed_notification({"dl_status": 5}, {"dl_status": 2})
        self.assertEqual(summary["status"], "accepted")
        self.assertEqual(next(iter(self.dv.rows.values()))["dl_message_type"], "ready")

    def test_committed_empty_cancellation_notifies_from_saved_zero_snapshot(self):
        self.order.update({
            "dl_status": 4, "dl_positionen_json": "[]", "dl_gesamtsumme": 0,
            "dl_storno_grund": "Keine Positionen nach der Packprüfung verfügbar",
        })
        summary = self.committed_notification(
            {"dl_status": 1}, {"dl_status": 4, "dl_positionen_json": "[]", "dl_gesamtsumme": 0},
        )
        self.assertEqual(summary["status"], "accepted")
        self.assertEqual(next(iter(self.dv.rows.values()))["dl_message_type"], "cancelled")
        self.assertIn("Keine Positionen", self.email.call_args.args[3])

    def test_committed_reduction_uses_prior_quantities_not_ui_hints_and_browser_cannot_replay(self):
        self.order.update({"dl_status": 5, "dl_pack_json": json.dumps({"finalisiert": True, "items": []})})
        original = json.loads(self.order["dl_positionen_json"])
        original[0]["menge"] = 2
        previous = {"dl_status": 1, "dl_positionen_json": json.dumps(original)}
        committed = {"dl_status": 5, "dl_positionen_json": self.order["dl_positionen_json"]}
        summary = self.committed_notification(previous, committed)
        self.assertEqual(summary["status"], "accepted")
        self.assertIn("Brot (Teilmenge)", self.email.call_args.args[3])
        self.order["dl_pack_json"] = json.dumps({"finalisiert": True, "items": [
            {"artikelnummer": "1", "bezeichnung": "Anderes UI-Label", "teilmenge": True},
        ]})
        result = self.send()[1]
        self.assertEqual(result["notification"]["outbox_id"], summary["outbox_id"])
        self.assertEqual(self.email.call_count, 1)
        self.assertEqual(self.push.call_count, 1)

    def test_invoice_without_actual_reduction_does_not_queue_despite_ui_missing_flag(self):
        positions = self.order["dl_positionen_json"]
        result = self.committed_notification(
            {"dl_status": 1, "dl_positionen_json": positions},
            {"dl_status": 5, "dl_positionen_json": positions},
        )
        self.assertIsNone(result)
        self.order_get.assert_not_called()
        self.assertFalse(self.dv.rows)
        self.email.assert_not_called()

    def test_excluded_saved_article_also_triggers_missing_notification(self):
        self.order["dl_status"] = 5
        original = json.loads(self.order["dl_positionen_json"])
        original.append({"artikelnummer": "2", "bezeichnung": "Käse", "menge": 1})
        summary = self.committed_notification(
            {"dl_status": 1, "dl_positionen_json": json.dumps(original)},
            {"dl_status": 5, "dl_positionen_json": self.order["dl_positionen_json"]},
        )
        self.assertEqual(summary["status"], "accepted")
        self.assertIn("Käse", self.email.call_args.args[3])

    def test_committed_status_queue_failure_is_sanitized_and_non_throwing(self):
        self.order["dl_status"] = 2
        self.dv.missing = True
        with self.assertLogs(level="WARNING"):
            result = self.committed_notification({"dl_status": 5}, {"dl_status": 2})
        self.assertEqual(result["status"], "unavailable")
        self.assertIsNone(result["persisted"])
        self.assertNotIn("schema", result["error"].lower())
        self.email.assert_not_called()


class OutboxProvisioningTests(unittest.TestCase):
    def test_existing_ready_schema_is_idempotent(self):
        with patch.object(setup.requests, "get", return_value=response(200, {
            "EntitySetName": "dl_shopoutboxes", "IsOptimisticConcurrencyEnabled": True,
        })), patch.object(setup.requests, "put") as update, \
                patch.object(setup, "_add_string_attr", return_value=True), \
                patch.object(setup, "_add_memo_attr", return_value=True), \
                patch.object(setup, "_create_entity") as create:
            self.assertEqual(setup._provision_shop_outbox("https://example.test", {})["status"], "ready")
            update.assert_not_called()
            create.assert_not_called()

    def test_metadata_failure_does_not_attempt_schema_creation(self):
        with patch.object(setup.requests, "get", return_value=response(403)), \
                patch.object(setup, "_create_entity") as create:
            self.assertEqual(setup._provision_shop_outbox("https://example.test", {})["status"], "error")
            create.assert_not_called()

    def test_new_schema_enables_concurrency_and_reports_attribute_failure(self):
        with patch.object(setup.requests, "get", side_effect=[
            response(404), response(200, {
                "LogicalName": "dl_shopoutbox", "EntitySetName": "dl_shopoutboxs",
                "IsOptimisticConcurrencyEnabled": False,
            }),
        ]), \
                patch.object(setup.requests, "put", return_value=response(204)) as metadata, \
                patch.object(setup, "_create_entity", return_value={"status": "created"}), \
                patch.object(setup, "_add_string_attr", return_value=True), \
                patch.object(setup, "_add_memo_attr", return_value=False):
            self.assertEqual(setup._provision_shop_outbox("https://example.test", {})["status"], "error")
            self.assertTrue(metadata.call_args.kwargs["json"]["IsOptimisticConcurrencyEnabled"])


if __name__ == "__main__":
    unittest.main()
