"""Shared validation for Shop order packing and status transitions."""

import json
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


STATUS_NEU = 0
STATUS_IN_BEARBEITUNG = 1
STATUS_ABHOLBEREIT = 2
STATUS_ABGEHOLT = 3
STATUS_STORNIERT = 4
STATUS_FAKTURIERT = 5
STATUS_PAKETIERT = 6

STATUS_LABELS = {
    STATUS_NEU: "Neu",
    STATUS_IN_BEARBEITUNG: "In Bearbeitung",
    STATUS_ABHOLBEREIT: "Abholbereit",
    STATUS_ABGEHOLT: "Abgeholt",
    STATUS_STORNIERT: "Storniert",
    STATUS_FAKTURIERT: "Fakturiert",
    STATUS_PAKETIERT: "Paketiert",
}

_CENT = Decimal("0.01")


def _status_number(value):
    if isinstance(value, bool):
        raise ValueError("Ungültiger Bestellstatus.")
    try:
        numeric = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("Ungültiger Bestellstatus.")
    if not numeric.is_finite() or numeric != numeric.to_integral_value():
        raise ValueError("Ungültiger Bestellstatus.")
    return int(numeric)


def _decimal(value, error):
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError(error)
    if not result.is_finite():
        raise ValueError(error)
    return result


def _decode_pack(pack_data):
    if isinstance(pack_data, str):
        try:
            pack_data = json.loads(pack_data)
        except ValueError as exc:
            raise ValueError("Die gespeicherten Packdaten sind ungültig.") from exc
    if not isinstance(pack_data, dict) or not isinstance(pack_data.get("items"), list):
        raise ValueError("Packdaten mit Positionsliste sind erforderlich.")
    return dict(pack_data)


def finalize_packed_positions(order_positions, pack_data):
    """Rebuild final order positions and amount from trusted order prices."""
    if isinstance(order_positions, str):
        try:
            order_positions = json.loads(order_positions)
        except ValueError as exc:
            raise ValueError("Die gespeicherten Bestellpositionen sind ungültig.") from exc
    if not isinstance(order_positions, list) or not order_positions:
        raise ValueError("Es gibt keine Bestellpositionen zum Fakturieren.")

    pack = _decode_pack(pack_data)
    packed_items = pack["items"]
    if len(packed_items) != len(order_positions):
        raise ValueError("Packdaten stimmen nicht mit den Bestellpositionen überein.")

    final_positions = []
    normalized_items = []
    total = Decimal("0.00")
    for index, (order_item, packed_item) in enumerate(zip(order_positions, packed_items)):
        if not isinstance(order_item, dict) or not isinstance(packed_item, dict):
            raise ValueError("Eine Packposition ist ungültig.")

        order_key = str(
            order_item.get("artikelnummer") or order_item.get("strichcode") or ""
        ).strip()
        packed_key = str(
            packed_item.get("artikelnummer") or packed_item.get("strichcode") or ""
        ).strip()
        if not order_key or order_key != packed_key:
            raise ValueError(f"Packposition {index + 1} passt nicht zum bestellten Artikel.")

        packed = packed_item.get("gepackt")
        unavailable = packed_item.get("nicht_lieferbar")
        if not isinstance(packed, bool) or not isinstance(unavailable, bool) or packed == unavailable:
            raise ValueError(f"Packposition {index + 1} braucht einen eindeutigen Lieferstatus.")
        ordered_quantity = _decimal(order_item.get("menge"), "Bestellmenge ist ungültig.")
        unit_price = _decimal(order_item.get("einzelpreis"), "Artikelpreis ist ungültig.")
        if ordered_quantity <= 0 or unit_price < 0:
            raise ValueError("Bestellmenge oder Artikelpreis ist ungültig.")

        is_weight = bool(order_item.get("gewichtsware")) or str(
            order_item.get("einheit") or ""
        ).strip().lower() == "kg"
        packed_quantity = _decimal(
            packed_item.get("gepackt_menge"), "Gepackte Menge ist ungültig."
        ) if packed else Decimal(0)
        if packed and packed_quantity <= 0:
            raise ValueError(f"Gepackte Menge für Position {index + 1} muss größer als null sein.")

        if is_weight:
            if packed and str(packed_item.get("gepackt_menge_einheit") or "").strip().lower() != "g":
                raise ValueError(f"Gewichtsposition {index + 1} muss in Gramm angegeben sein.")
            actual_quantity = packed_quantity / Decimal("1000")
        else:
            if packed_quantity != packed_quantity.to_integral_value():
                raise ValueError(f"Stückzahl für Position {index + 1} muss ganzzahlig sein.")
            if packed_quantity > ordered_quantity or ordered_quantity != ordered_quantity.to_integral_value():
                raise ValueError(f"Gepackte Stückzahl für Position {index + 1} ist ungültig.")
            actual_quantity = packed_quantity

        reason = packed_item.get("liefergrund", "")
        if not isinstance(reason, str) or len(reason) > 500:
            raise ValueError(f"Liefergrund für Position {index + 1} ist ungültig (maximal 500 Zeichen).")
        reason = reason.strip()
        reason_required = (
            not packed
            or (not is_weight and actual_quantity < ordered_quantity)
            or (is_weight and abs(actual_quantity - ordered_quantity) * 10 >= ordered_quantity)
        )
        if reason_required and not reason:
            raise ValueError(f"Liefergrund für Position {index + 1} ist erforderlich.")
        normalized_item = dict(packed_item)
        normalized_item.update({
            "bezeichnung": order_item.get("bezeichnung") or order_key,
            "bestellt_menge": float(ordered_quantity),
            "einheit": "kg" if is_weight else order_item.get("einheit") or "Stk",
            "gewichtsware": is_weight,
            "gepackt_menge": float(packed_quantity),
            "gepackt_menge_einheit": "g" if is_weight else "Stk",
            "teilmenge": packed and actual_quantity < ordered_quantity,
            "liefergrund": reason,
        })
        normalized_items.append(normalized_item)
        if not packed:
            continue

        try:
            line_total = (unit_price * actual_quantity).quantize(_CENT, rounding=ROUND_HALF_UP)
        except InvalidOperation as exc:
            raise ValueError(f"Menge oder Betrag für Position {index + 1} ist zu groß.") from exc
        final_item = dict(order_item)
        final_item.update({
            "menge": float(actual_quantity),
            "positionspreis": float(line_total),
            "gepackt": True,
            "gepackt_menge": float(packed_quantity),
        })
        final_positions.append(final_item)
        total += line_total

    pack["items"] = normalized_items
    pack["finalisiert"] = True
    try:
        final_total = total.quantize(_CENT, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise ValueError("Der Gesamtbetrag ist zu groß.") from exc
    return final_positions, final_total, pack


def validate_status_transition(
    current_status,
    new_status,
    *,
    pack_data=None,
    schapfl_erfasst_bestaetigt=False,
    schapfl_storno_bestaetigt=False,
    storno_grund="",
    no_positions_after_pack=False,
):
    """Raise ValueError unless a Shop status change follows the agreed flow."""
    current = _status_number(current_status)
    target = _status_number(new_status)

    if current == target == STATUS_IN_BEARBEITUNG:
        return
    if (current, target) in (
        (STATUS_NEU, STATUS_IN_BEARBEITUNG),
        (STATUS_IN_BEARBEITUNG, STATUS_NEU),
        (STATUS_ABHOLBEREIT, STATUS_FAKTURIERT),
        (STATUS_FAKTURIERT, STATUS_ABHOLBEREIT),
        (STATUS_ABHOLBEREIT, STATUS_ABGEHOLT),
    ):
        return

    if current == STATUS_IN_BEARBEITUNG and target == STATUS_PAKETIERT:
        if pack_data is None:
            raise ValueError("Vollständige Packdaten sind vor dem Paketieren erforderlich.")
        if no_positions_after_pack:
            raise ValueError("Eine Bestellung ohne lieferbare Positionen kann nicht paketiert werden.")
        return

    if current == STATUS_PAKETIERT and target == STATUS_FAKTURIERT:
        if not isinstance(pack_data, dict) or pack_data.get("finalisiert") is not True:
            raise ValueError("Finale Packdaten müssen vor der Fakturierung gespeichert sein.")
        if schapfl_erfasst_bestaetigt is not True:
            raise ValueError("Vor der Fakturierung muss die Erfassung des Lieferscheins in Schapfl ausdrücklich bestätigt werden.")
        return

    if target == STATUS_STORNIERT and current in (
        STATUS_NEU,
        STATUS_IN_BEARBEITUNG,
        STATUS_PAKETIERT,
    ):
        return

    if target == STATUS_STORNIERT and current in (
        STATUS_FAKTURIERT,
        STATUS_ABHOLBEREIT,
    ):
        if not schapfl_storno_bestaetigt or not str(storno_grund or "").strip():
            raise ValueError(
                "Vor dem Storno muss die Schapfl-Korrektur bestätigt und begründet werden."
            )
        return

    raise ValueError(
        f"Statuswechsel von „{STATUS_LABELS.get(current, 'Unbekannt')}“ zu "
        f"„{STATUS_LABELS.get(target, 'Unbekannt')}“ ist nicht zulässig."
    )


def prepare_admin_order_patch(
    order,
    *,
    new_status=None,
    pack_data=None,
    storno_grund="",
    schapfl_erfasst_bestaetigt=False,
    schapfl_storno_bestaetigt=False,
    abholbereit_nach_fakturierung=False,
):
    """Build an atomic Dataverse patch for an authenticated staff update."""
    current_status = _status_number(order.get("dl_status", STATUS_NEU))
    if not isinstance(abholbereit_nach_fakturierung, bool):
        raise ValueError("Die kombinierte Abholbereitschaft muss ausdrücklich bestätigt werden.")
    if new_status is None and pack_data is None:
        raise ValueError("Keine Bestellstatus- oder Packänderung übergeben.")

    patch = {}
    automatic_empty_storno = False
    decoded_pack = _decode_pack(pack_data) if pack_data is not None else None
    positions = order.get("dl_positionen_json", [])
    if decoded_pack is not None and current_status not in (STATUS_NEU, STATUS_IN_BEARBEITUNG):
        raise ValueError("Packdaten können nach dem Paketieren nicht geändert werden.")

    if new_status is None:
        patch["dl_pack_json"] = json.dumps(decoded_pack, ensure_ascii=False)
        return patch, {"status": current_status}

    target_status = _status_number(new_status)
    if abholbereit_nach_fakturierung and target_status != STATUS_FAKTURIERT:
        raise ValueError("Die kombinierte Abholbereitschaft ist nur mit der Fakturierung möglich.")
    if abholbereit_nach_fakturierung and current_status == STATUS_ABHOLBEREIT:
        saved_pack = _decode_pack(order.get("dl_pack_json"))
        if schapfl_erfasst_bestaetigt is not True or saved_pack.get("schapfl_erfasst_bestaetigt") is not True:
            raise ValueError("Der gespeicherte Schapfl-Nachweis fehlt.")
        return {"dl_status": STATUS_ABHOLBEREIT}, {"status": STATUS_ABHOLBEREIT}

    if target_status == STATUS_PAKETIERT and current_status == STATUS_IN_BEARBEITUNG:
        source_pack = decoded_pack if decoded_pack is not None else order.get("dl_pack_json")
        final_positions, total, normalized_pack = finalize_packed_positions(positions, source_pack)
        if not final_positions:
            return prepare_admin_order_patch(
                order, new_status=STATUS_STORNIERT, pack_data=source_pack,
                storno_grund="Keine Positionen nach der Packprüfung verfügbar",
            )
        validate_status_transition(
            current_status,
            target_status,
            pack_data=normalized_pack,
        )
        for key in ("fakturiert_um", "schapfl_erfasst_bestaetigt", "schapfl_erfasst_bestaetigt_um"):
            normalized_pack.pop(key, None)
        normalized_pack["paketiert_um"] = datetime.now(timezone.utc).isoformat()
        patch.update({
            "dl_status": target_status,
            "dl_pack_json": json.dumps(normalized_pack, ensure_ascii=False),
            "dl_positionen_json": json.dumps(final_positions, ensure_ascii=False),
            "dl_gesamtsumme": float(total),
        })
    elif target_status == STATUS_FAKTURIERT and current_status == STATUS_PAKETIERT:
        saved_pack = _decode_pack(order.get("dl_pack_json"))
        validate_status_transition(
            current_status, target_status, pack_data=saved_pack,
            schapfl_erfasst_bestaetigt=schapfl_erfasst_bestaetigt,
        )
        saved_positions = json.loads(positions) if isinstance(positions, str) else positions
        if not isinstance(saved_positions, list) or not saved_positions:
            raise ValueError("Eine Bestellung ohne lieferbare Positionen kann nicht fakturiert werden.")
        confirmed_at = datetime.now(timezone.utc).isoformat()
        saved_pack.update({
            "fakturiert_um": confirmed_at,
            "schapfl_erfasst_bestaetigt": True,
            "schapfl_erfasst_bestaetigt_um": confirmed_at,
        })
        if abholbereit_nach_fakturierung:
            validate_status_transition(STATUS_FAKTURIERT, STATUS_ABHOLBEREIT)
            target_status = STATUS_ABHOLBEREIT
            saved_pack["abholbereit_um"] = confirmed_at
        patch.update({
            "dl_status": target_status,
            "dl_pack_json": json.dumps(saved_pack, ensure_ascii=False),
        })
    elif target_status == STATUS_STORNIERT:
        validate_status_transition(
            current_status,
            target_status,
            schapfl_storno_bestaetigt=schapfl_storno_bestaetigt,
            storno_grund=storno_grund,
        )
        patch["dl_status"] = target_status
        if decoded_pack is not None:
            patch["dl_pack_json"] = json.dumps(decoded_pack, ensure_ascii=False)
        if current_status in (STATUS_FAKTURIERT, STATUS_ABHOLBEREIT):
            existing_pack = _decode_pack(order.get("dl_pack_json"))
            existing_pack["schapfl_storno_bestaetigt"] = True
            existing_pack["schapfl_storno_bestaetigt_um"] = datetime.now(timezone.utc).isoformat()
            existing_pack["schapfl_storno_grund"] = str(storno_grund).strip()
            patch["dl_pack_json"] = json.dumps(existing_pack, ensure_ascii=False)
            patch["dl_storno_grund"] = str(storno_grund).strip()
        elif decoded_pack is not None and current_status == STATUS_IN_BEARBEITUNG:
            final_positions, total, normalized_pack = finalize_packed_positions(positions, decoded_pack)
            if not final_positions:
                automatic_empty_storno = True
                normalized_pack["storno_alle_positionen_fehlten"] = True
                patch["dl_pack_json"] = json.dumps(normalized_pack, ensure_ascii=False)
                patch["dl_positionen_json"] = "[]"
                patch["dl_gesamtsumme"] = float(total)
                patch["dl_storno_grund"] = "Keine Positionen nach der Packprüfung verfügbar"
            else:
                if not str(storno_grund or "").strip():
                    raise ValueError("Für eine Stornierung ist ein Grund erforderlich.")
                patch["dl_pack_json"] = json.dumps(decoded_pack, ensure_ascii=False)
        elif storno_grund:
            patch["dl_storno_grund"] = str(storno_grund).strip()
        else:
            raise ValueError("Für eine Stornierung ist ein Grund erforderlich.")
    else:
        validate_status_transition(current_status, target_status)
        patch["dl_status"] = target_status
        if decoded_pack is not None:
            if current_status not in (STATUS_NEU, STATUS_IN_BEARBEITUNG):
                raise ValueError("Packdaten können nach der Fakturierung nicht geändert werden.")
            patch["dl_pack_json"] = json.dumps(decoded_pack, ensure_ascii=False)

    patch.setdefault("dl_status", target_status)
    return patch, {
        "status": target_status,
        "automatic_empty_storno": automatic_empty_storno,
    }
