import azure.functions as func
import json
import logging
import os
import msal
import requests
from datetime import datetime, timedelta

import sys

# ``shared`` liegt eine Ebene hoeher. Der Pfad wird hier gesetzt, damit der
# Zeitzonen-Helfer erreichbar ist (siehe shared/zeit.py).
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from shared.zeit import heute_lokal  # noqa: E402
from shared.dataverse import fetch_all_records  # noqa: E402
from shared.shop_pricing import normalize_warengruppe  # noqa: E402
from shared.shop_order_workflow import (  # noqa: E402
    STATUS_ABGEHOLT,
    STATUS_ABHOLBEREIT,
    STATUS_LABELS,
    prepare_admin_order_patch,
    validate_status_transition,
)


DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"
ENTITY_SET = "dl_shopbestellungs"
KUNDEN_ENTITY_SET = "dl_shopkundes"

def get_token():
    from shared.dataverse import get_tenant_id, get_client_id
    tenant_id = get_tenant_id()
    client_id = get_client_id()
    client_secret = os.environ.get("DV_CLIENT_SECRET", "")
    target_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
    if not client_secret:
        return None
    try:
        app = msal.ConfidentialClientApplication(
            client_id,
            authority=f"https://login.microsoftonline.com/{tenant_id}",
            client_credential=client_secret,
        )
        result = app.acquire_token_for_client(scopes=[f"{target_url}/.default"])
        return result.get("access_token")
    except Exception:
        return None


def get_cors_headers():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "*",
        "Content-Type": "application/json; charset=utf-8",
    }


def _base_url():
    return os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)


def _headers(token):
    return {
        "Authorization": f"Bearer {token}",
        "OData-MaxVersion": "4.0",
        "OData-Version": "4.0",
        "Accept": "application/json",
        "Content-Type": "application/json; charset=utf-8",
    }


def _safe_json(value, default):
    try:
        if not value:
            return default
        return json.loads(value)
    except Exception:
        return default


def _bakery_catalog(base_url, headers):
    try:
        records = fetch_all_records(
            f"{base_url}/api/data/v9.2/cr5d4_tables", headers,
            {"$select": "cr5d4_artikelnummeredeka,cr5d4_strichcode,cr5d4_warengruppebez"},
        )
        articles = [{
            "artikelnummer": str(record.get("cr5d4_artikelnummeredeka") or ""),
            "strichcode": str(record.get("cr5d4_strichcode") or ""),
            "warengruppe": normalize_warengruppe(record.get("cr5d4_warengruppebez") or ""),
        } for record in records]
        return func.HttpResponse(
            json.dumps({"success": True, "articles": articles}, ensure_ascii=False),
            status_code=200, headers=get_cors_headers(),
        )
    except (requests.RequestException, RuntimeError, ValueError):
        logging.exception("Aufbacklisten-Katalog konnte nicht geladen werden")
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Die Artikelzuordnung konnte nicht geladen werden. Bitte erneut versuchen."}),
            status_code=503, headers=get_cors_headers(),
        )


def _order_from_dv(item, include_pack=True):
    positionen = _safe_json(item.get("dl_positionen_json"), [])
    pack_data = _safe_json(item.get("dl_pack_json"), {}) if include_pack else {}
    status = item.get("dl_status", 0)
    return {
        "id": item.get("dl_shopbestellungid", ""),
        "bestellnummer": item.get("dl_bestellnummer", ""),
        "kunde_email": item.get("dl_kunde_email", ""),
        "kunde_name": item.get("dl_kunde_name", ""),
        "bestelldatum": item.get("dl_bestelldatum", ""),
        "abholdatum": item.get("dl_abholdatum", ""),
        "abhol_zeitslot": _safe_json(item.get("dl_abhol_zeitslot", ""), {"period": "vm", "label": "Vormittag", "von": "", "bis": ""}),
        "status": status,
        "status_text": STATUS_LABELS.get(status, "Unbekannt"),
        "gesamtsumme": item.get("dl_gesamtsumme", 0),
        "anmerkungen": item.get("dl_anmerkungen", ""),
        "positionen": positionen,
        "pack_data": pack_data,
        "positionen_count": len(positionen) if isinstance(positionen, list) else 0,
    }


def _select_fields():
    return "dl_shopbestellungid,dl_bestellnummer,dl_kunde_email,dl_kunde_name,dl_bestelldatum,dl_abholdatum,dl_abhol_zeitslot,dl_status,dl_gesamtsumme,dl_anmerkungen,dl_positionen_json,dl_pack_json,createdon"


def _list_orders(req, base_url, headers):
    status = req.params.get("status")
    query = (req.params.get("q") or "").strip().replace("'", "''")
    limit = req.params.get("limit", "200")
    try:
        limit_int = max(1, min(int(limit), 500))
    except Exception:
        limit_int = 200

    filters = []
    if status not in (None, "", "all"):
        try:
            filters.append(f"dl_status eq {int(status)}")
        except Exception:
            pass
    if query:
        filters.append(
            "(contains(dl_bestellnummer,'{0}') or contains(dl_kunde_name,'{0}') or contains(dl_kunde_email,'{0}'))".format(query)
        )
    filter_part = ("&$filter=" + " and ".join(filters)) if filters else ""
    url = f"{base_url}/api/data/v9.2/{ENTITY_SET}?$select={_select_fields()}{filter_part}&$orderby=createdon desc&$top={limit_int}"
    r = requests.get(url, headers=headers, timeout=60)
    if r.status_code != 200:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}", "detail": r.text[:800]}, ensure_ascii=False),
            status_code=r.status_code,
            headers=get_cors_headers(),
        )
    orders = [_order_from_dv(item) for item in r.json().get("value", [])]
    summary = {"count": len(orders), "summe": round(sum(float(o.get("gesamtsumme") or 0) for o in orders), 2), "status": {}}
    for order in orders:
        key = str(order.get("status", 0))
        summary["status"][key] = summary["status"].get(key, 0) + 1
    return func.HttpResponse(
        json.dumps({"success": True, "orders": orders, "summary": summary, "status_labels": STATUS_LABELS}, ensure_ascii=False),
        status_code=200,
        headers=get_cors_headers(),
    )


def _get_order(req, base_url, headers):
    order_id = (req.params.get("id") or "").strip()
    if not order_id:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "id erforderlich"}, ensure_ascii=False),
            status_code=400,
            headers=get_cors_headers(),
        )
    url = f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})?$select={_select_fields()}"
    r = requests.get(url, headers=headers, timeout=30)
    if r.status_code != 200:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}", "detail": r.text[:800]}, ensure_ascii=False),
            status_code=r.status_code,
            headers=get_cors_headers(),
        )
    order = _order_from_dv(r.json())
    email = str(order.get("kunde_email") or "").replace("'", "''")
    order["schapfl_kundennummer"] = None
    if email:
        try:
            customer = requests.get(
                f"{base_url}/api/data/v9.2/{KUNDEN_ENTITY_SET}",
                headers=headers,
                params={"$select": "dl_schapfl_kundennummer", "$filter": f"dl_email eq '{email}'", "$top": 2},
                timeout=30,
            )
        except requests.RequestException:
            logging.error("[shop-admin] Schapfl customer lookup transport unavailable")
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Die zugeordnete Kundenkarte konnte nicht geprüft werden. Bitte erneut versuchen."}),
                status_code=503, headers=get_cors_headers(),
            )
        if customer.status_code != 200:
            logging.error("[shop-admin] Schapfl customer lookup failed: %s", customer.status_code)
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Die zugeordnete Kundenkarte konnte nicht geprüft werden. Bitte erneut versuchen."}),
                status_code=503, headers=get_cors_headers(),
            )
        customers = customer.json().get("value")
        if not isinstance(customers, list) or len(customers) > 1:
            logging.error("[shop-admin] Invalid or ambiguous Schapfl customer lookup")
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Die Kundenzuordnung ist nicht eindeutig. Bitte die Kontodaten prüfen lassen."}),
                status_code=409, headers=get_cors_headers(),
            )
        if customers:
            order["schapfl_kundennummer"] = customers[0].get("dl_schapfl_kundennummer")
    return func.HttpResponse(
        json.dumps({"success": True, "order": order}, ensure_ascii=False),
        status_code=200,
        headers=get_cors_headers(),
    )


def _dashboard(req, base_url, headers):
    today = heute_lokal().isoformat()
    future = (heute_lokal() + timedelta(days=14)).isoformat()
    # Include: all open/in-progress orders (any date) + future orders (any status)
    url = f"{base_url}/api/data/v9.2/{ENTITY_SET}?$select={_select_fields()}&$filter=(dl_status lt 3 or dl_status eq 5 or dl_status eq 6) or (dl_abholdatum ge '{today}' and dl_abholdatum le '{future}')&$orderby=dl_abholdatum asc,createdon desc&$top=300"
    r = requests.get(url, headers=headers, timeout=60)
    if r.status_code != 200:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}", "detail": r.text[:800]}, ensure_ascii=False),
            status_code=r.status_code,
            headers=get_cors_headers(),
        )
    orders = [_order_from_dv(item) for item in r.json().get("value", [])]
    by_date = {}
    open_count = 0
    ready_count = 0
    revenue = 0
    for order in orders:
        date_key = order.get("abholdatum") or "ohne Datum"
        by_date.setdefault(date_key, {"count": 0, "summe": 0, "status": {}})
        by_date[date_key]["count"] += 1
        by_date[date_key]["summe"] = round(by_date[date_key]["summe"] + float(order.get("gesamtsumme") or 0), 2)
        status_key = str(order.get("status", 0))
        by_date[date_key]["status"][status_key] = by_date[date_key]["status"].get(status_key, 0) + 1
        revenue += float(order.get("gesamtsumme") or 0)
        if order.get("status") in (0, 1, 6, 5):
            open_count += 1
        if order.get("status") == 2:
            ready_count += 1
    return func.HttpResponse(
        json.dumps({
            "success": True,
            "orders": orders,
            "summary": {
                "count": len(orders),
                "open": open_count,
                "ready": ready_count,
                "summe": round(revenue, 2),
                "by_date": by_date,
            },
            "status_labels": STATUS_LABELS,
        }, ensure_ascii=False),
        status_code=200,
        headers=get_cors_headers(),
    )


def _patch_order(req, base_url, headers):
    try:
        body = req.get_json()
    except Exception:
        body = {}
    order_id = (body.get("id") or "").strip()
    if not order_id:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "id erforderlich"}, ensure_ascii=False),
            status_code=400,
            headers=get_cors_headers(),
        )
    has_status = "status" in body
    has_pack = "pack_json" in body
    patch_payload = {}
    workflow_result = {}
    workflow_order = None
    if has_status or has_pack:
        detail_url = (
            f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})"
            "?$select=dl_shopbestellungid,dl_status,dl_positionen_json,"
            "dl_gesamtsumme,dl_pack_json,dl_storno_grund,dl_bestellnummer,"
            "dl_kunde_email,dl_kunde_name,dl_abholdatum,dl_abhol_zeitslot,dl_anmerkungen"
        )
        r = requests.get(detail_url, headers=headers, timeout=30)
        if r.status_code != 200:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bestellung nicht gefunden oder nicht lesbar"}, ensure_ascii=False),
                status_code=404,
                headers=get_cors_headers(),
            )
        try:
            workflow_order = r.json()
        except ValueError:
            return func.HttpResponse(
                json.dumps({"success": False, "error": "Bestelldaten sind ungültig"}, ensure_ascii=False),
                status_code=502,
                headers=get_cors_headers(),
            )
        try:
            patch_payload, workflow_result = prepare_admin_order_patch(
                workflow_order,
                new_status=body.get("status") if has_status else None,
                pack_data=body.get("pack_json") if has_pack else None,
                storno_grund=body.get("storno_grund", ""),
                schapfl_erfasst_bestaetigt=body.get("schapfl_erfasst_bestaetigt") is True,
                schapfl_storno_bestaetigt=body.get("schapfl_storno_bestaetigt") is True,
                abholbereit_nach_fakturierung=body.get("abholbereit_nach_fakturierung", False),
            )
        except ValueError as exc:
            return func.HttpResponse(
                json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False),
                status_code=400,
                headers=get_cors_headers(),
            )
    if "anmerkungen" in body:
        patch_payload["dl_anmerkungen"] = str(body.get("anmerkungen") or "")
    if "storno_grund" in body and not workflow_result.get("automatic_empty_storno"):
        patch_payload["dl_storno_grund"] = str(body.get("storno_grund") or "").strip()
    if not patch_payload:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Keine Änderung übergeben"}, ensure_ascii=False),
            status_code=400,
            headers=get_cors_headers(),
        )
    etag = workflow_order.get("@odata.etag") if workflow_order else None
    if workflow_order and not etag:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Bestellversion fehlt; Änderung wurde nicht gespeichert"}, ensure_ascii=False),
            status_code=503,
            headers=get_cors_headers(),
        )
    patch_headers = {**headers, "If-Match": etag or "*"}
    from shared.shop_outbox import OutboxError, store_order_patch
    try:
        r = store_order_patch(
            f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})",
            headers=patch_headers, json=patch_payload, before=workflow_order,
        )
    except OutboxError as exc:
        logging.warning("[shop-admin] Atomic status write not confirmed code=%s", exc.code)
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False),
            status_code=exc.status, headers=get_cors_headers(),
        )
    if r.status_code == 412:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Die Bestellung wurde parallel geändert. Bitte neu laden."}, ensure_ascii=False),
            status_code=409,
            headers=get_cors_headers(),
        )
    if r.status_code not in (200, 202, 204):
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}", "detail": r.text[:800]}, ensure_ascii=False),
            status_code=r.status_code,
            headers=get_cors_headers(),
        )
    from shared.shop_outbox import dispatch_status_notification
    notification = dispatch_status_notification(
        req, base_url, headers, order_id, workflow_order, patch_payload,
    )
    response_body = {
        "success": True,
        "updated": patch_payload,
        "status_text": STATUS_LABELS.get(patch_payload.get("dl_status"), ""),
        "automatic_empty_storno": workflow_result.get("automatic_empty_storno", False),
    }
    if notification is not None:
        response_body["notification"] = notification
    if "dl_positionen_json" in patch_payload:
        response_body["positionen"] = json.loads(patch_payload["dl_positionen_json"])
    if "dl_gesamtsumme" in patch_payload:
        response_body["gesamtsumme"] = patch_payload["dl_gesamtsumme"]
    return func.HttpResponse(
        json.dumps(response_body, ensure_ascii=False),
        status_code=200,
        headers=get_cors_headers(),
    )


def _scan_pickup(req, base_url, headers):
    """Lookup order by bestellnummer and set status to 3 (Abgeholt)."""
    nr = (req.params.get("nr") or "").strip()
    if not nr:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Bestellnummer (nr) erforderlich"}, ensure_ascii=False),
            status_code=400,
            headers=get_cors_headers(),
        )
    # Find order by bestellnummer
    escaped_nr = nr.replace("'", "''")
    url = f"{base_url}/api/data/v9.2/{ENTITY_SET}?$select=dl_shopbestellungid,dl_bestellnummer,dl_kunde_name,dl_status,dl_gesamtsumme&$filter=dl_bestellnummer eq '{escaped_nr}'&$top=1"
    r = requests.get(url, headers=headers, timeout=30)
    if r.status_code != 200:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}"}, ensure_ascii=False),
            status_code=r.status_code,
            headers=get_cors_headers(),
        )
    items = r.json().get("value", [])
    if not items:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Bestellung {nr} nicht gefunden"}, ensure_ascii=False),
            status_code=404,
            headers=get_cors_headers(),
        )
    order = items[0]
    order_id = order.get("dl_shopbestellungid", "")
    current_status = order.get("dl_status", 0)
    if current_status == STATUS_ABGEHOLT:
        return func.HttpResponse(
            json.dumps({"success": True, "already": True, "message": f"Bestellung {nr} war bereits als Abgeholt markiert",
                        "bestellnummer": nr, "kunde_name": order.get("dl_kunde_name", ""), "status": STATUS_ABGEHOLT,
                        "status_text": STATUS_LABELS.get(STATUS_ABGEHOLT, ""), "gesamtsumme": order.get("dl_gesamtsumme", 0)}, ensure_ascii=False),
            status_code=200,
            headers=get_cors_headers(),
        )
    if current_status != STATUS_ABHOLBEREIT:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Bestellung {nr} hat Status '{STATUS_LABELS.get(current_status, 'Unbekannt')}' – kann nicht als Abgeholt markiert werden",
                        "bestellnummer": nr, "status": current_status, "status_text": STATUS_LABELS.get(current_status, "")}, ensure_ascii=False),
            status_code=400,
            headers=get_cors_headers(),
        )
    try:
        validate_status_transition(current_status, STATUS_ABGEHOLT)
    except ValueError as exc:
        return func.HttpResponse(
            json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False),
            status_code=400,
            headers=get_cors_headers(),
        )
    etag = order.get("@odata.etag")
    if not etag:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Bestellversion fehlt; Abholstatus wurde nicht geändert"}, ensure_ascii=False),
            status_code=503,
            headers=get_cors_headers(),
        )
    patch_headers = {**headers, "If-Match": etag}
    rp = requests.patch(f"{base_url}/api/data/v9.2/{ENTITY_SET}({order_id})", headers=patch_headers,
                        json={"dl_status": STATUS_ABGEHOLT}, timeout=30)
    if rp.status_code == 412:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Die Bestellung wurde parallel geändert. Bitte neu laden."}, ensure_ascii=False),
            status_code=409,
            headers=get_cors_headers(),
        )
    if rp.status_code not in (200, 204):
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse Update fehlgeschlagen ({rp.status_code})"}, ensure_ascii=False),
            status_code=rp.status_code,
            headers=get_cors_headers(),
        )
    return func.HttpResponse(
        json.dumps({"success": True, "message": f"Bestellung {nr} als Abgeholt markiert",
                    "bestellnummer": nr, "kunde_name": order.get("dl_kunde_name", ""), "status": STATUS_ABGEHOLT,
                    "status_text": STATUS_LABELS.get(STATUS_ABGEHOLT, ""), "gesamtsumme": order.get("dl_gesamtsumme", 0)}, ensure_ascii=False),
        status_code=200,
        headers=get_cors_headers(),
    )


KUNDEN_SELECT = "dl_shopkundeid,dl_email,dl_vorname,dl_nachname,dl_telefon,dl_strasse,dl_plz,dl_ort,dl_aktiv,dl_email_verifiziert,createdon,dl_iban_encrypted,dl_kontoinhaber,dl_mandatsreferenz,dl_mandatsdatum,dl_mandatsstatus,dl_sepa_mandat_json"


def _list_kunden(req, base_url, headers):
    q = (req.params.get("q") or "").strip().replace("'", "''")
    filters = []
    if q:
        filters.append(f"(contains(dl_vorname,'{q}') or contains(dl_nachname,'{q}') or contains(dl_email,'{q}'))")
    filter_part = ("&$filter=" + " and ".join(filters)) if filters else ""
    url = f"{base_url}/api/data/v9.2/{KUNDEN_ENTITY_SET}?$select={KUNDEN_SELECT}{filter_part}&$orderby=createdon desc&$top=500"
    r = requests.get(url, headers=headers, timeout=60)
    if r.status_code != 200:
        return func.HttpResponse(
            json.dumps({"success": False, "error": f"Dataverse {r.status_code}"}, ensure_ascii=False),
            status_code=r.status_code, headers=get_cors_headers(),
        )
    kunden = []
    for k in r.json().get("value", []):
        enc_iban = k.get("dl_iban_encrypted", "") or ""
        mandate = {}
        try:
            mandate = json.loads(k.get("dl_sepa_mandat_json") or "{}")
        except (TypeError, ValueError):
            mandate = {}
        iban_masked = mandate.get("iban_masked") or (
            "vorhanden (nicht angezeigt)" if enc_iban else ""
        )
        kunden.append({
            "id": k.get("dl_shopkundeid", ""),
            "etag": k.get("@odata.etag", ""),
            "email": k.get("dl_email", ""),
            "vorname": k.get("dl_vorname", ""),
            "nachname": k.get("dl_nachname", ""),
            "telefon": k.get("dl_telefon", ""),
            "strasse": k.get("dl_strasse", ""),
            "plz": k.get("dl_plz", ""),
            "ort": k.get("dl_ort", ""),
            "aktiv": k.get("dl_aktiv", True),
            "email_verifiziert": k.get("dl_email_verifiziert", False),
            "erstellt": k.get("createdon", ""),
            "iban_masked": iban_masked,
            "kontoinhaber": k.get("dl_kontoinhaber", ""),
            "mandatsreferenz": k.get("dl_mandatsreferenz", ""),
            "mandatsdatum": k.get("dl_mandatsdatum", ""),
            "mandatsstatus": k.get("dl_mandatsstatus", ""),
        })
    return func.HttpResponse(
        json.dumps({"success": True, "kunden": kunden}, ensure_ascii=False),
        status_code=200, headers=get_cors_headers(),
    )


def _patch_kunde(req, base_url, headers):
    try:
        body = req.get_json()
    except Exception:
        body = {}
    if not isinstance(body, dict) or not body.get("id"):
        return func.HttpResponse(
            json.dumps({"success": False, "error": "id erforderlich"}, ensure_ascii=False),
            status_code=400, headers=get_cors_headers(),
        )
    from importlib import import_module
    workflow = import_module("shop-account")
    profile = {
        key: body[key]
        for key in ("vorname", "nachname", "telefon", "strasse", "plz", "ort", "aktiv")
        if key in body
    }
    return workflow._staff_decision(
        {"id": body["id"], "etag": body.get("etag"), "decision": "profile", "profil": profile},
        base_url, headers,
    )


def _delete_kunde(req, base_url, headers):
    return func.HttpResponse(
        json.dumps({
            "success": False,
            "error": "Direktes Löschen ist gesperrt. Bitte den geprüften Onlinekonten-Löschprozess verwenden.",
        }, ensure_ascii=False),
        status_code=409, headers=get_cors_headers(),
    )


def main(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "OPTIONS":
        return func.HttpResponse(status_code=200, headers=get_cors_headers())

    from shared.auth import admin_auth_required
    _auth = admin_auth_required(req)
    if _auth is not None:
        return _auth

    token = get_token()
    if not token:
        return func.HttpResponse(
            json.dumps({"success": False, "error": "Server-Auth-Fehler"}, ensure_ascii=False),
            status_code=500,
            headers=get_cors_headers(),
        )

    base_url = _base_url()
    headers = _headers(token)

    if req.method == "DELETE":
        return _delete_kunde(req, base_url, headers)

    if req.method == "PATCH":
        try:
            body = req.get_json()
        except Exception:
            body = {}
        if body.get("_entity") == "kunde":
            return _patch_kunde(req, base_url, headers)
        return _patch_order(req, base_url, headers)

    action = (req.params.get("action") or "dashboard").strip().lower()
    if action == "dashboard":
        return _dashboard(req, base_url, headers)
    if action == "orders":
        return _list_orders(req, base_url, headers)
    if action == "order":
        return _get_order(req, base_url, headers)
    if action == "bakery-catalog":
        return _bakery_catalog(base_url, headers)
    if action == "scan":
        return _scan_pickup(req, base_url, headers)
    if action == "kunden":
        return _list_kunden(req, base_url, headers)
    if action == "status-labels":
        return func.HttpResponse(
            json.dumps({"success": True, "status_labels": STATUS_LABELS}, ensure_ascii=False),
            status_code=200,
            headers=get_cors_headers(),
        )
    return func.HttpResponse(
        json.dumps({"success": False, "error": "Unbekannte Aktion"}, ensure_ascii=False),
        status_code=400,
        headers=get_cors_headers(),
    )
