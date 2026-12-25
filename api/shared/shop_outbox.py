"""Durable order notification outbox; no background or implicit retries.

An accepted provider request is not proof of delivery. A lost provider response
or an interrupted sending attempt remains unknown until staff deliberately
retries it. Dataverse optimistic concurrency is required by the setup schema.
"""

import copy
import json
import logging
import time
import uuid
from decimal import Decimal
from email import policy
from email.parser import BytesParser

import requests


ENTITY_SET = "dl_shopoutboxes"
LEASE_SECONDS = 600


class OutboxError(RuntimeError):
    def __init__(self, message, status=503, code="outbox_unavailable"):
        super().__init__(message)
        self.status = status
        self.code = code


def notification_preferences(customer):
    """Read the additive account setting without changing mandatory messages."""
    try:
        process = json.loads(customer.get("dl_shopkonto_prozess_json") or "{}")
        if not isinstance(process, dict):
            raise ValueError()
        preferences = process.get("notification_preferences", {"email": True, "push": True})
        if (
            not isinstance(preferences, dict)
            or set(preferences) != {"email", "push"}
            or any(type(value) is not bool for value in preferences.values())
            or not any(preferences.values())
        ):
            raise ValueError()
        return dict(preferences)
    except (ValueError, TypeError, AttributeError) as exc:
        raise OutboxError("Gespeicherte Benachrichtigungseinstellungen sind ungültig; kein Versand.") from exc


def load_notification_preferences(base_url, headers, email):
    try:
        response = requests.get(
            base_url.rstrip("/") + "/api/data/v9.2/dl_shopkundes",
            headers=headers, timeout=30, params={
                "$filter": "dl_email eq '" + str(email).strip().lower().replace("'", "''") + "'",
                "$select": "dl_shopkonto_prozess_json", "$top": 2,
            },
        )
    except requests.RequestException as exc:
        raise OutboxError("Benachrichtigungseinstellungen konnten nicht geladen werden; kein Versand.") from exc
    if response.status_code != 200:
        raise OutboxError("Benachrichtigungseinstellungen konnten nicht geladen werden; kein Versand.")
    try:
        rows = response.json().get("value")
    except (ValueError, TypeError, AttributeError) as exc:
        raise OutboxError("Benachrichtigungseinstellungen konnten nicht gelesen werden; kein Versand.") from exc
    if not isinstance(rows, list) or len(rows) > 1:
        raise OutboxError("Benachrichtigungseinstellungen sind nicht eindeutig; kein Versand.")
    return notification_preferences(rows[0] if rows else {})


def _json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def _guid(value):
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError) as exc:
        raise OutboxError("Ungültige Outbox-/Bestell-ID.", 400, "invalid_id") from exc


def _quantities(positions):
    if isinstance(positions, str):
        positions = json.loads(positions)
    if not isinstance(positions, list):
        raise ValueError("Invalid saved positions")
    quantities = {}
    for position in positions:
        key = str(position.get("artikelnummer") or position.get("strichcode") or "")
        quantity = Decimal(str(position["menge"]))
        if not key or not quantity.is_finite() or quantity <= 0:
            raise ValueError("Invalid saved quantity")
        quantities[key] = quantities.get(key, Decimal(0)) + quantity
    return quantities


def reduced_position_names(previous, final):
    """Describe actual reductions using saved quantities, never pack UI flags."""
    original = _quantities(previous)
    remaining = _quantities(final)
    if isinstance(previous, str):
        previous = json.loads(previous)
    names = {
        str(item.get("artikelnummer") or item.get("strichcode")):
        str(item.get("bezeichnung") or item.get("artikelnummer") or item.get("strichcode"))
        for item in previous
    }
    return [
        names[key] + (" (Teilmenge)" if remaining.get(key, 0) > 0 else "")
        for key, quantity in original.items() if quantity > remaining.get(key, Decimal(0))
    ]

def changed_position_details(previous, final, packed_items):
    original, remaining = _quantities(previous), _quantities(final)
    if isinstance(previous, str):
        previous = json.loads(previous)
    details = []
    for key, quantity in original.items():
        actual = remaining.get(key, Decimal(0))
        if actual == quantity:
            continue
        source = next(item for item in previous if str(
            item.get("artikelnummer") or item.get("strichcode") or ""
        ) == key)
        name = str(source.get("bezeichnung") or key)
        unit = "kg" if source.get("gewichtsware") else str(source.get("einheit") or "Stk")
        ordered_label = format(quantity.normalize(), "f").replace(".", ",")
        actual_label = format(actual.normalize(), "f").replace(".", ",")
        reasons = list(dict.fromkeys(
            item["liefergrund"].strip() for item in packed_items
            if str(item.get("artikelnummer") or item.get("strichcode") or "") == key
            and isinstance(item.get("liefergrund"), str) and item["liefergrund"].strip()
        ))
        detail = f"{name}: bestellt {ordered_label} {unit} → geliefert {actual_label} {unit}"
        if reasons:
            detail += "; Grund: " + "; ".join(reasons)
        details.append(detail)
    return details

def saved_delivery_changes(pack, positions):
    if pack is None:
        return []
    if not isinstance(pack, dict):
        raise ValueError("Gespeicherte Packdaten sind ungültig.")
    if not pack.get("finalisiert"):
        return []
    items = pack.get("items")
    if not isinstance(items, list) or any(not isinstance(item, dict) for item in items):
        raise ValueError("Gespeicherte Packpositionen sind ungültig.")
    if all(item.get("bestellt_menge", item.get("menge")) is not None for item in items):
        original = [
            {**item, "menge": item.get("bestellt_menge", item.get("menge"))}
            for item in items
        ]
        return changed_position_details(original, positions, items)
    return [
        str(item.get("bezeichnung") or item.get("artikelnummer") or "Artikel")
        + (" (Nicht lieferbar)" if item.get("nicht_lieferbar") else " (Teilmenge)")
        + " – ursprüngliche Menge nicht hinterlegt"
        + ("; Grund: " + item["liefergrund"] if isinstance(item.get("liefergrund"), str) and item["liefergrund"].strip() else "")
        for item in items if item.get("nicht_lieferbar") or item.get("teilmenge")
    ]


def status_notification_type(before, committed_patch):
    if not before or "dl_status" not in committed_patch:
        return None
    previous, target = before.get("dl_status"), committed_patch["dl_status"]
    if previous == target:
        return None
    if previous == 0 and target == 1:
        return "accepted"
    if target == 2:
        return "ready"
    if target == 4:
        return "cancelled"
    if previous == 1 and target == 6 and _quantities(
        before["dl_positionen_json"]
    ) != _quantities(committed_patch["dl_positionen_json"]):
        return "missing_items"
    return None


def write_changeset(base_url, headers, operations):
    """Commit every operation together; an unclear response is never retried."""
    root = base_url.rstrip("/") + "/api/data/v9.2/"
    batch, change = "batch_" + uuid.uuid4().hex, "changeset_" + uuid.uuid4().hex
    lines = [f"--{batch}", f"Content-Type: multipart/mixed; boundary={change}", ""]
    for index, (method, resource, payload, conditional) in enumerate(operations, 1):
        lines.extend([
            f"--{change}", "Content-Type: application/http",
            "Content-Transfer-Encoding: binary", f"Content-ID: {index}", "",
            f"{method} {root}{resource} HTTP/1.1", "Content-Type: application/json",
            *(f"{name}: {value}" for name, value in conditional.items()),
            "", _json(payload), "",
        ])
    lines.extend([f"--{change}--", f"--{batch}--", ""])
    try:
        response = requests.post(
            root + "$batch",
            headers={
                **{name: value for name, value in headers.items()
                   if name.lower() not in ("if-match", "if-none-match")},
                "Content-Type": f"multipart/mixed; boundary={batch}",
            },
            data="\r\n".join(lines).encode("utf-8"), timeout=60,
        )
    except requests.RequestException as exc:
        raise OutboxError(
            "Speicherergebnis unklar. Bitte Bestellung und Versandstatus vor einem erneuten Versuch prüfen.",
        ) from exc
    if response.status_code not in (200, 202):
        raise OutboxError("Die gemeinsame Bestell-/Outbox-Speicherung ist nicht bestätigt.")
    try:
        content_type = response.headers.get("Content-Type", "")
        message = BytesParser(policy=policy.default).parsebytes(
            f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("ascii")
            + response.content
        )
        statuses = [
            int(part.get_payload(decode=True).splitlines()[0].split()[1])
            for part in message.walk() if part.get_content_type() == "application/http"
        ]
    except (ValueError, IndexError, TypeError, UnicodeError) as exc:
        raise OutboxError("Speicherbestätigung unlesbar. Bitte Bestellung und Versandstatus prüfen.") from exc
    if 412 in statuses:
        raise OutboxError("Bestellung oder Konto wurde parallel geändert. Bitte neu laden.", 409, "order_conflict")
    if len(statuses) != len(operations) or any(status not in (200, 201, 204) for status in statuses):
        raise OutboxError("Bestellung und Versandvorgang sind nicht gemeinsam bestätigt. Bitte neu laden.")
    return response


def store_order_patch(url, *, headers, json, before):
    notify_type = status_notification_type(before, json)
    if notify_type is None:
        return requests.patch(url, headers=headers, json=json, timeout=30)
    from importlib import import_module
    snapshot = import_module("shop-notify")._saved_snapshot(
        {**before, **json}, notify_type,
        previous_positions=before["dl_positionen_json"] if notify_type == "missing_items" else None,
    )
    root, resource = url.rsplit("/api/data/v9.2/", 1)
    snapshot["notification_preferences"] = load_notification_preferences(
        root, headers, snapshot["kunde_email"],
    )
    order_id = resource.rsplit("(", 1)[1].rstrip(")")
    record_id, payload = DataverseOutbox.prepare(order_id, notify_type, snapshot)
    return write_changeset(root, headers, [
        ("PATCH", resource, json, {"If-Match": headers["If-Match"]}),
        ("PATCH", ENTITY_SET + "(" + record_id + ")", payload, {"If-None-Match": "*"}),
    ])


def dispatch_status_notification(req, base_url, headers, order_id, before, committed_patch):
    """Notify only after a confirmed staff status write; never undo that write.

    The status write has already committed the pending outbox in its changeset.
    Legacy notifications may still be explicitly reconstructed by staff.
    """
    notify_type = status_notification_type(before, committed_patch)
    if notify_type is None:
        return None
    try:
        if notify_type == "missing_items":
            if _quantities(before["dl_positionen_json"]) == _quantities(committed_patch["dl_positionen_json"]):
                return None
        response = requests.get(
            base_url.rstrip("/") + "/api/data/v9.2/dl_shopbestellungs(" + _guid(order_id) + ")",
            headers=headers, params={"$select": "dl_bestellnummer"}, timeout=30,
        )
        if response.status_code != 200:
            raise OutboxError("Saved order notification lookup unavailable")
        from importlib import import_module
        from shared.urls import get_public_origin
        context = (
            {"previous_positions": before["dl_positionen_json"]}
            if notify_type == "missing_items" else {}
        )
        outcome = import_module("shop-notify").dispatch_saved_order(
            base_url, headers, response.json()["dl_bestellnummer"], notify_type,
            origin=get_public_origin(req), **context,
        )
        notification = outcome["notification"]
        logging.log(
            logging.INFO if notification["status"] in ("accepted", "skipped") else logging.WARNING,
            "[shop-outbox] Committed status notification type=%s status=%s",
            notify_type, notification["status"],
        )
        return notification
    except Exception:
        logging.warning("[shop-outbox] Status committed; notification outcome unavailable type=%s", notify_type)
        return {
            "status": "unavailable", "persisted": None,
            "error": "Bestellstatus gespeichert. Der Benachrichtigungsstatus ist nicht bestätigt; bitte erneut laden und vom Personal prüfen lassen.",
        }


class DataverseOutbox:
    def __init__(self, base_url, headers):
        self.url = base_url.rstrip("/") + "/api/data/v9.2/" + ENTITY_SET
        self.headers = dict(headers)

    def _request(self, method, suffix="", **kwargs):
        headers = {**self.headers, **kwargs.pop("headers", {})}
        try:
            response = requests.request(method, self.url + suffix, headers=headers, timeout=30, **kwargs)
        except requests.RequestException as exc:
            raise OutboxError("Outbox-Speicherung nicht bestätigt; Versandstatus erneut laden.") from exc
        if response.status_code in (400, 404):
            raise OutboxError("Outbox-Schema fehlt oder ist inkompatibel. Shop-Setup erforderlich.")
        return response

    def _decode(self, data):
        try:
            record = {
                "id": _guid(data["dl_shopoutboxid"]),
                "order_id": _guid(data["dl_orderid"]),
                "type": data["dl_message_type"],
                "snapshot": json.loads(data["dl_payload_json"]),
                "state": json.loads(data["dl_delivery_json"]),
                "version": data["@odata.etag"],
            }
            if (
                not record["version"]
                or not isinstance(record["snapshot"], dict)
                or set(record["state"]["channels"]) != {"email", "push"}
                or any(not isinstance(channel["history"], list)
                       for channel in record["state"]["channels"].values())
            ):
                raise ValueError()
            return record
        except (KeyError, ValueError, TypeError) as exc:
            raise OutboxError("Gespeicherte Outbox ist ungültig; kein Versand.") from exc

    def get(self, record_id):
        response = self._request("GET", "(" + _guid(record_id) + ")")
        if response.status_code != 200:
            raise OutboxError("Outbox konnte nicht geladen werden.")
        return self._decode(response.json())

    @staticmethod
    def prepare(order_id, message_type, snapshot):
        order_id = _guid(order_id)
        identity_snapshot = dict(snapshot)
        # Channel changes must never turn an existing intent into another event.
        identity_snapshot.pop("notification_preferences", None)
        if message_type == "missing_items":
            # Descriptive labels may come from the trusted pre-save snapshot
            # or legacy pack data. They are not a second notification event.
            identity_snapshot.pop("missing_items", None)
            identity_snapshot.pop("delivery_changes", None)
        identity = _json([order_id, message_type, identity_snapshot])
        record_id = str(uuid.uuid5(uuid.NAMESPACE_URL, "dorfladen:shop-outbox:" + identity))
        preferences = notification_preferences({
            "dl_shopkonto_prozess_json": _json({
                "notification_preferences": snapshot.get("notification_preferences", {"email": True, "push": True}),
            }),
        })
        state = {"channels": {
            channel: {
                "status": "pending" if preferences[channel] else "skipped",
                "attempts": 0, "error": "", "history": [],
                **({"reason": "not_selected"} if not preferences[channel] else {}),
            }
            for channel in ("email", "push")
        }}
        payload = {
            "dl_name": record_id,
            "dl_orderid": order_id,
            "dl_message_type": message_type,
            "dl_payload_json": _json(snapshot),
            "dl_delivery_json": _json(state),
        }
        return record_id, payload

    def ensure(self, order_id, message_type, snapshot):
        record_id, payload = self.prepare(order_id, message_type, snapshot)
        response = self._request(
            "PATCH", "(" + record_id + ")", json=payload,
            headers={"If-None-Match": "*"},
        )
        if response.status_code not in (200, 201, 204, 412):
            raise OutboxError("Outbox konnte nicht angelegt werden; kein Versand.")
        return self.get(record_id)

    def list_for_order(self, order_id):
        response = self._request("GET", params={
            "$filter": "dl_orderid eq '" + _guid(order_id) + "'",
            "$orderby": "createdon desc",
        })
        records = []
        for _ in range(20):
            if response.status_code != 200:
                raise OutboxError("Outbox-Status konnte nicht geladen werden.")
            data = response.json()
            if not isinstance(data.get("value"), list):
                raise OutboxError("Ungültige Outbox-Liste.")
            records.extend(self._decode(row) for row in data["value"])
            next_link = data.get("@odata.nextLink")
            if not next_link:
                return records
            # Never forward credentials to a provider-supplied foreign host.
            if not next_link.startswith(self.url + "?"):
                raise OutboxError("Ungültige Outbox-Folgeseite.")
            response = self._request("GET", next_link[len(self.url):])
        raise OutboxError("Zu viele Outbox-Folgeseiten.")

    def _save(self, record, state):
        serialized = _json(state)
        if len(serialized) > 900000:
            raise OutboxError("Outbox-Verlauf ist voll; kein weiterer Versand.")
        response = self._request(
            "PATCH", "(" + record["id"] + ")",
            json={"dl_delivery_json": serialized},
            headers={"If-Match": record["version"], "Prefer": "return=representation"},
        )
        if response.status_code == 412:
            raise OutboxError("Versandstatus wurde gleichzeitig geändert. Bitte neu laden.", 409, "outbox_conflict")
        if response.status_code != 200:
            # Require the new ETag returned with the actual write, not a later GET
            # that could accidentally adopt a different worker's claim.
            raise OutboxError("Outbox-Schreibbestätigung mit ETag fehlt; kein weiterer Versand.")
        return self._decode(response.json())

    def public(self, record):
        state = copy.deepcopy(record["state"])
        active = state.get("lease_until", 0) > time.time()
        for channel in state["channels"].values():
            if channel["status"] == "sending" and not active:
                channel["status"] = "unknown"
                channel["error"] = "Versandversuch unterbrochen; Provider-Ausgang unbekannt."
        channels = state["channels"]
        statuses = [value["status"] for value in channels.values()]
        return {
            "id": record["id"], "order_id": record["order_id"], "type": record["type"],
            "version": record["version"], "channels": channels, "busy": active,
            "retryable": not active and any(status in ("pending", "failed", "unknown") for status in statuses),
            "requires_unknown_confirmation": "unknown" in statuses,
            "complete": all(status in ("accepted", "skipped") for status in statuses),
        }

    def dispatch(self, record, providers, *, retry=False, version=None, confirm_unknown=False):
        state = copy.deepcopy(record["state"])
        public = self.public(record)
        if public["busy"]:
            raise OutboxError("Ein Versandversuch läuft bereits.", 409, "outbox_busy")
        attempted = any(c["attempts"] for c in state["channels"].values())
        if not retry and attempted:
            return record
        if retry:
            if version != record["version"]:
                raise OutboxError("Veralteter Versandstatus. Bitte neu laden.", 409, "outbox_conflict")
            if public["requires_unknown_confirmation"] and confirm_unknown is not True:
                raise OutboxError(
                    "Provider-Ausgang unbekannt. Möglichen Doppelversand ausdrücklich bestätigen.",
                    409, "unknown_confirmation_required",
                )
        selected = [
            name for name, channel in public["channels"].items()
            if channel["status"] in ("pending", "failed", "unknown")
        ]
        if not selected:
            return record
        lease = str(uuid.uuid4())
        state.update({"lease": lease, "lease_until": time.time() + LEASE_SECONDS})
        record = self._save(record, state)
        try:
            for name in selected:
                state = copy.deepcopy(record["state"])
                if state.get("lease") != lease or state["lease_until"] <= time.time():
                    raise OutboxError("Versandsperre abgelaufen. Status neu laden.", 409, "outbox_conflict")
                channel = state["channels"][name]
                if channel["status"] == "sending":
                    channel["status"] = "unknown"
                if channel["status"] == "unknown":
                    channel["history"].append({
                        "status": "unknown", "error": "Vorheriger Provider-Ausgang unbekannt.",
                        "at": time.time(),
                    })
                state["lease_until"] = time.time() + LEASE_SECONDS
                channel.update({"status": "sending", "error": "", "attempts": channel["attempts"] + 1})
                record = self._save(record, state)
                try:
                    outcome = providers[name](record["snapshot"])
                    if outcome.get("status") not in ("accepted", "failed", "unknown", "skipped"):
                        raise ValueError("Invalid provider result")
                except Exception:
                    outcome = {"status": "unknown", "error": "Provider-Ausgang unbekannt."}
                state = copy.deepcopy(record["state"])
                channel = state["channels"][name]
                channel.update(outcome)
                channel["history"].append({**outcome, "at": time.time()})
                record = self._save(record, state)
            state = copy.deepcopy(record["state"])
            state.pop("lease", None)
            state.pop("lease_until", None)
            return self._save(record, state)
        except OutboxError:
            # Never release a claim after an unconfirmed write; it may already
            # be persisted. Expiry exposes the interrupted attempt as unknown.
            raise
