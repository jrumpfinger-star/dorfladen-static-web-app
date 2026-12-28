"""
Shop Setup API – Creates Dataverse entities for the Bestellsystem.
Entities: dl_shopkunde, dl_shopbestellung, dl_shopposition
Run ONCE to initialize the schema. Idempotent (checks before creating).
"""
import azure.functions as func
import json
import logging
import os
import msal
import requests


DEFAULT_URL_SETTING = "DV_DEFAULT_URL"
DEFAULT_URL_FALLBACK = "https://orgab4e2f00.crm16.dynamics.com"


def get_token():
    from shared.dataverse import get_tenant_id, get_client_id
    tenant_id = get_tenant_id()
    client_id = get_client_id()
    client_secret = os.environ.get("DV_CLIENT_SECRET", "")
    target_url = os.environ.get(DEFAULT_URL_SETTING, DEFAULT_URL_FALLBACK)
    if not client_secret:
        return None
    try:
        a = msal.ConfidentialClientApplication(
            client_id,
            authority=f"https://login.microsoftonline.com/{tenant_id}",
            client_credential=client_secret,
        )
        r = a.acquire_token_for_client(scopes=[f"{target_url}/.default"])
        return r.get("access_token")
    except:
        return None


def get_cors_headers():
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "*",
        "Content-Type": "application/json; charset=utf-8"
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
        "MSCRM.SolutionUniqueName": "DorfladenOberornau"
    }


def _entity_exists(base_url, headers, logical_name):
    """Check if entity already exists."""
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{logical_name}')?$select=LogicalName"
    r = requests.get(url, headers=headers, timeout=30)
    return r.status_code == 200


def _create_entity(
    base_url, headers, schema_name, display_name, display_plural, description,
    primary_attr_name, primary_attr_display, *, entity_set_name=None,
    optimistic_concurrency=False, audit_enabled=False,
):
    """Create a new Dataverse entity via Metadata API."""
    logical = schema_name.lower()
    if _entity_exists(base_url, headers, logical):
        return {"entity": logical, "status": "already_exists"}

    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.EntityMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "DisplayCollectionName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_plural, "LanguageCode": 1031}]},
        "Description": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": description, "LanguageCode": 1031}]},
        "HasNotes": False,
        "HasActivities": False,
        "OwnershipType": "UserOwned",
        "IsActivity": False,
        **({"EntitySetName": entity_set_name} if entity_set_name else {}),
        **({"IsOptimisticConcurrencyEnabled": True} if optimistic_concurrency else {}),
        **({"IsAuditEnabled": {"Value": True}} if audit_enabled else {}),
        "PrimaryNameAttribute": primary_attr_name.lower(),
        "Attributes": [
            {
                "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata",
                "SchemaName": primary_attr_name,
                "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": primary_attr_display, "LanguageCode": 1031}]},
                "MaxLength": 200,
                "RequiredLevel": {"Value": "ApplicationRequired"},
                "AttributeType": "String",
                "AttributeTypeName": {"Value": "StringType"},
                "IsPrimaryName": True
            }
        ]
    }

    url = f"{base_url}/api/data/v9.2/EntityDefinitions"
    r = requests.post(url, headers=headers, json=payload, timeout=60)
    if r.status_code in (200, 201, 204):
        return {"entity": logical, "status": "created"}
    else:
        return {"entity": logical, "status": "error", "code": r.status_code, "detail": r.text[:500]}


def _attribute_exists(base_url, headers, entity_logical, schema_name):
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    response = requests.get(
        url,
        headers=headers,
        params={
            "$select": "LogicalName",
            "$filter": f"LogicalName eq '{schema_name.lower()}'",
        },
        timeout=30,
    )
    if response.status_code != 200:
        raise RuntimeError(
            f"Could not inspect Dataverse attribute {entity_logical}.{schema_name} "
            f"({response.status_code})"
        )
    return any(
        (attribute.get("LogicalName") or "").lower() == schema_name.lower()
        for attribute in response.json().get("value", [])
    )


def _add_string_attr(base_url, headers, entity_logical, schema_name, display_name, max_length=200, required=False):
    """Add a string attribute to an existing entity."""
    if _attribute_exists(base_url, headers, entity_logical, schema_name):
        return True
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "MaxLength": max_length,
        "RequiredLevel": {"Value": "ApplicationRequired" if required else "None"},
        "AttributeType": "String",
        "AttributeTypeName": {"Value": "StringType"}
    }
    r = requests.post(url, headers=headers, json=payload, timeout=30)
    return r.status_code in (200, 201, 204)


def _add_boolean_attr(base_url, headers, entity_logical, schema_name, display_name, default_val=False):
    """Add a boolean attribute to an existing entity."""
    if _attribute_exists(base_url, headers, entity_logical, schema_name):
        return True
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.BooleanAttributeMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "RequiredLevel": {"Value": "None"},
        "AttributeType": "Boolean",
        "AttributeTypeName": {"Value": "BooleanType"},
        "OptionSet": {
            "@odata.type": "Microsoft.Dynamics.CRM.BooleanOptionSetMetadata",
            "TrueOption": {"Value": 1, "Label": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": "Ja", "LanguageCode": 1031}]}},
            "FalseOption": {"Value": 0, "Label": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": "Nein", "LanguageCode": 1031}]}}
        },
        "DefaultValue": default_val
    }
    r = requests.post(url, headers=headers, json=payload, timeout=30)
    return r.status_code in (200, 201, 204)


def _add_decimal_attr(base_url, headers, entity_logical, schema_name, display_name, precision=2, min_val=0, max_val=999999):
    """Add a decimal attribute to an existing entity."""
    if _attribute_exists(base_url, headers, entity_logical, schema_name):
        return True
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.DecimalAttributeMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "RequiredLevel": {"Value": "None"},
        "AttributeType": "Decimal",
        "AttributeTypeName": {"Value": "DecimalType"},
        "Precision": precision,
        "MinValue": min_val,
        "MaxValue": max_val
    }
    r = requests.post(url, headers=headers, json=payload, timeout=30)
    return r.status_code in (200, 201, 204)


def _add_integer_attr(base_url, headers, entity_logical, schema_name, display_name, min_val=0, max_val=999999):
    """Add an integer attribute to an existing entity."""
    if _attribute_exists(base_url, headers, entity_logical, schema_name):
        return True
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.IntegerAttributeMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "RequiredLevel": {"Value": "None"},
        "AttributeType": "Integer",
        "AttributeTypeName": {"Value": "IntegerType"},
        "MinValue": min_val,
        "MaxValue": max_val
    }
    r = requests.post(url, headers=headers, json=payload, timeout=30)
    return r.status_code in (200, 201, 204)


def _add_datetime_attr(base_url, headers, entity_logical, schema_name, display_name, date_only=True):
    """Add a datetime attribute to an existing entity."""
    if _attribute_exists(base_url, headers, entity_logical, schema_name):
        return True
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.DateTimeAttributeMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "RequiredLevel": {"Value": "None"},
        "AttributeType": "DateTime",
        "AttributeTypeName": {"Value": "DateTimeType"},
        "Format": "DateOnly" if date_only else "DateAndTime",
        "DateTimeBehavior": {"Value": "DateOnly" if date_only else "UserLocal"}
    }
    r = requests.post(url, headers=headers, json=payload, timeout=30)
    return r.status_code in (200, 201, 204)


def _add_memo_attr(base_url, headers, entity_logical, schema_name, display_name, max_length=10000):
    """Add a memo (multiline text) attribute."""
    if _attribute_exists(base_url, headers, entity_logical, schema_name):
        return True
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity_logical}')/Attributes"
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.MemoAttributeMetadata",
        "SchemaName": schema_name,
        "DisplayName": {"@odata.type": "Microsoft.Dynamics.CRM.Label", "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", "Label": display_name, "LanguageCode": 1031}]},
        "RequiredLevel": {"Value": "None"},
        "AttributeType": "Memo",
        "AttributeTypeName": {"Value": "MemoType"},
        "MaxLength": max_length
    }
    r = requests.post(url, headers=headers, json=payload, timeout=30)
    return r.status_code in (200, 201, 204)


def _ensure_unique_number_key(base_url, headers):
    entity = "dl_shopkundennummer"
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity}')"
    response = requests.get(
        url,
        headers=headers,
        params={"$select": "LogicalName", "$expand": "Keys($select=LogicalName,KeyAttributes,EntityKeyIndexStatus)"},
        timeout=30,
    )
    if response.status_code != 200:
        return False
    for key in response.json().get("Keys", []):
        if [str(attr).lower() for attr in key.get("KeyAttributes", [])] == ["dl_nummer"]:
            return key.get("EntityKeyIndexStatus") in (2, "Active")

    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.EntityKeyMetadata",
        "SchemaName": "dl_SchapflNummerAK",
        "KeyAttributes": ["dl_nummer"],
        "DisplayName": {
            "@odata.type": "Microsoft.Dynamics.CRM.Label",
            "LocalizedLabels": [{
                "@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel",
                "Label": "Eindeutige Schapfl-Kundennummer",
                "LanguageCode": 1031,
            }],
        },
    }
    created = requests.post(f"{url}/Keys", headers=headers, json=payload, timeout=60)
    if created.status_code in (200, 201, 204):
        logging.info("[shop-setup] Unique number key created; activation must be confirmed separately")
    return False


def _provision_shop_outbox(base_url, headers):
    """Prepare durable notification storage only when setup is explicitly run."""
    logical = "dl_shopoutbox"
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{logical}')"
    response = requests.get(
        url, headers=headers,
        params={"$select": "LogicalName,EntitySetName,IsOptimisticConcurrencyEnabled"},
        timeout=30,
    )
    if response.status_code not in (200, 404):
        return {"entity": logical, "status": "error", "error": "Outbox metadata inspection failed"}
    if response.status_code == 404:
        result = _create_entity(
            base_url, headers, logical, "Shop-Benachrichtigung", "Shop-Benachrichtigungen",
            "Persistente Versandversuche pro Bestellung und Nachricht",
            "dl_name", "Nachrichtenschlüssel",
        )
        if result["status"] not in ("created", "already_exists"):
            return result
        metadata = {}
    else:
        metadata = response.json()
    if metadata.get("EntitySetName") != "dl_shopoutboxes" or not metadata.get("IsOptimisticConcurrencyEnabled"):
        try:
            response = requests.get(url, headers=headers, timeout=30)
            if response.status_code != 200:
                return {"entity": logical, "status": "error", "error": "Outbox metadata could not be preserved"}
            definition = response.json()
            if not isinstance(definition, dict) or definition.get("LogicalName") != logical:
                return {"entity": logical, "status": "error", "error": "Outbox metadata could not be preserved"}
            definition = {
                key: value for key, value in definition.items()
                if not key.startswith("@odata.") or key == "@odata.type"
            }
            definition.update({"EntitySetName": "dl_shopoutboxes", "IsOptimisticConcurrencyEnabled": True})
            response = requests.put(
                url, headers={**headers, "MSCRM.MergeLabels": "true"},
                json=definition, timeout=30,
            )
        except (requests.RequestException, ValueError):
            logging.error("[shop-setup] Outbox metadata update unavailable")
            return {"entity": logical, "status": "error", "error": "Outbox metadata update unavailable"}
        if response.status_code not in (200, 204):
            return {"entity": logical, "status": "error", "error": "Outbox concurrency configuration failed"}
    checks = [
        _add_string_attr(base_url, headers, logical, "dl_orderid", "Bestell-ID", 36, True),
        _add_string_attr(base_url, headers, logical, "dl_message_type", "Nachrichtentyp", 40, True),
        _add_memo_attr(base_url, headers, logical, "dl_payload_json", "Gespeicherte Bestelldaten", 1000000),
        _add_memo_attr(base_url, headers, logical, "dl_delivery_json", "Versandstatus und Versuche", 1000000),
    ]
    return {
        "entity": logical, "status": "ready" if all(checks) else "error",
        "schema_version": 1, "concurrency": "ETag / If-Match",
    }


def _ensure_mandate_evidence_key(base_url, headers):
    entity = "dl_shopmandatnachweis"
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{entity}')"
    response = requests.get(
        url, headers=headers,
        params={"$select": "LogicalName", "$expand": "Keys($select=KeyAttributes,EntityKeyIndexStatus)"},
        timeout=30,
    )
    if response.status_code != 200:
        return False
    for key in response.json().get("Keys", []):
        if [str(attr).lower() for attr in key.get("KeyAttributes", [])] == ["dl_evidenceid"]:
            return key.get("EntityKeyIndexStatus") in (2, "Active")
    payload = {
        "@odata.type": "Microsoft.Dynamics.CRM.EntityKeyMetadata",
        "SchemaName": "dl_ShopMandateEvidenceAK",
        "KeyAttributes": ["dl_evidenceid"],
        "DisplayName": {
            "@odata.type": "Microsoft.Dynamics.CRM.Label",
            "LocalizedLabels": [{
                "@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel",
                "Label": "Eindeutiger Mandatsvorgang",
                "LanguageCode": 1031,
            }],
        },
    }
    created = requests.post(f"{url}/Keys", headers=headers, json=payload, timeout=60)
    if created.status_code in (200, 201, 204):
        logging.info("[shop-setup] Mandate evidence key created; activation must be confirmed separately")
    return False


def _ensure_mandate_evidence_metadata(base_url, headers):
    logical = "dl_shopmandatnachweis"
    url = f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='{logical}')"
    try:
        response = requests.get(
            url, headers=headers,
            params={"$select": "LogicalName,EntitySetName,IsOptimisticConcurrencyEnabled,IsAuditEnabled"},
            timeout=30,
        )
        metadata = response.json() if response.status_code == 200 else {}
        if not isinstance(metadata, dict) or metadata.get("LogicalName") != logical:
            return False
        if metadata.get("EntitySetName") != "dl_shopmandatnachweises":
            return False
        audit = metadata.get("IsAuditEnabled")
        audit_enabled = audit is True or (isinstance(audit, dict) and audit.get("Value") is True)
        if (
            metadata.get("IsOptimisticConcurrencyEnabled") is not True
            or not audit_enabled
        ):
            response = requests.get(url, headers=headers, timeout=30)
            definition = response.json() if response.status_code == 200 else {}
            if not isinstance(definition, dict) or definition.get("LogicalName") != logical:
                return False
            definition = {
                key: value for key, value in definition.items()
                if not key.startswith("@odata.") or key == "@odata.type"
            }
            definition.update({
                "IsOptimisticConcurrencyEnabled": True,
                "IsAuditEnabled": {"Value": True},
            })
            response = requests.put(
                url, headers={**headers, "MSCRM.MergeLabels": "true"},
                json=definition, timeout=30,
            )
        return response.status_code in (200, 204)
    except (requests.RequestException, ValueError, TypeError):
        logging.error("[shop-setup] Mandate evidence metadata could not be verified")
        return False


def _provision_mandate_evidence(base_url, headers):
    from shared.shop_mandate_dataverse import DataverseMandateEvidenceStore

    logical = "dl_shopmandatnachweis"
    result = _create_entity(
        base_url, headers, logical, "Mandatsnachweis", "Mandatsnachweise",
        "Verschlüsselter, versionsgeprüfter Nachweis eines erteilten Lastschriftmandats",
        "dl_name", "Vorgangsschlüssel", entity_set_name="dl_shopmandatnachweises",
        optimistic_concurrency=True, audit_enabled=True,
    )
    if result["status"] not in ("created", "already_exists"):
        return result
    metadata_ready = _ensure_mandate_evidence_metadata(base_url, headers)
    attributes = (
        _add_string_attr(base_url, headers, logical, "dl_evidenceid", "Vorgangsschlüssel", 36, True),
        _add_string_attr(base_url, headers, logical, "dl_customerid", "Kunden-ID", 36, True),
        _add_string_attr(base_url, headers, logical, "dl_payloadsha256", "Inhaltsfingerabdruck", 64, True),
        _add_memo_attr(base_url, headers, logical, "dl_payloadencrypted", "Verschlüsselter Mandatsnachweis", 1000000),
    )
    key_active = _ensure_mandate_evidence_key(base_url, headers)
    readiness = DataverseMandateEvidenceStore(base_url, headers).readiness()
    return {
        "entity": logical,
        "status": "ready" if metadata_ready and all(attributes) and key_active and readiness["status"] == "ready" else "pending_or_error",
        "schema_version": 1,
        "metadata": "ready" if metadata_ready else "pending_or_error",
        "attributes": "ready" if all(attributes) else "pending_or_error",
        "unique_key": "ready" if key_active else "pending_or_error",
        "audit": readiness.get("status", "not_ready"),
        "concurrency": "ETag / If-Match",
    }


def _inspect_account_process_capacity(base_url, headers):
    """Do not silently enable snapshots against an undersized existing column."""
    result = {"entity": "dl_shopkunde", "attribute": "dl_shopkonto_prozess_json", "required_max_length": 200000}
    url = (
        f"{base_url}/api/data/v9.2/EntityDefinitions(LogicalName='dl_shopkunde')"
        "/Attributes(LogicalName='dl_shopkonto_prozess_json')/Microsoft.Dynamics.CRM.MemoAttributeMetadata"
    )
    try:
        response = requests.get(url, headers=headers, params={"$select": "MaxLength"}, timeout=30)
        metadata = response.json() if response.status_code == 200 else {}
        length = metadata.get("MaxLength") if isinstance(metadata, dict) else None
    except (requests.RequestException, ValueError):
        logging.error("[shop-setup] Account process capacity inspection unavailable")
        return {**result, "status": "error"}
    if type(length) is not int:
        return {**result, "status": "error"}
    return {
        **result, "status": "ready" if length >= 200000 else "capacity_upgrade_required",
        "current_max_length": length,
    }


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
            json.dumps({"success": False, "error": "Auth failed"}),
            status_code=500, headers=get_cors_headers()
        )

    base_url = _base_url()
    headers = _headers(token)
    results = []

    # ── 1. dl_shopkunde ──
    r1 = _create_entity(base_url, headers,
        "dl_shopkunde", "Shop-Kunde", "Shop-Kunden",
        "Registrierte Kunden des Dorfladen-Bestellshops",
        "dl_email", "E-Mail")
    results.append(r1)

    # Always add attributes (idempotent – Dataverse returns 409 if already exists)
    if r1["status"] in ("created", "already_exists"):
        e = "dl_shopkunde"
        _add_string_attr(base_url, headers, e, "dl_vorname", "Vorname", 100, True)
        _add_string_attr(base_url, headers, e, "dl_nachname", "Nachname", 100, True)
        _add_string_attr(base_url, headers, e, "dl_passwort_hash", "Passwort-Hash", 500)
        _add_string_attr(base_url, headers, e, "dl_telefon", "Telefon", 50)
        _add_string_attr(base_url, headers, e, "dl_strasse", "Straße", 200)
        _add_string_attr(base_url, headers, e, "dl_plz", "PLZ", 10)
        _add_string_attr(base_url, headers, e, "dl_ort", "Ort", 100)
        _add_string_attr(base_url, headers, e, "dl_iban_encrypted", "IBAN (verschlüsselt)", 500)
        _add_string_attr(base_url, headers, e, "dl_kontoinhaber", "Kontoinhaber", 200)
        _add_string_attr(base_url, headers, e, "dl_mandatsreferenz", "Mandatsreferenz", 50)
        _add_string_attr(base_url, headers, e, "dl_mandatsdatum", "Mandatsdatum", 25)
        _add_string_attr(base_url, headers, e, "dl_mandatstyp", "Mandatstyp (RCUR/OOFF)", 10)
        _add_string_attr(base_url, headers, e, "dl_mandatsstatus", "Mandatsstatus", 25)
        _add_memo_attr(base_url, headers, e, "dl_sepa_mandat_json", "SEPA-Mandat komplett (JSON)")
        _add_boolean_attr(base_url, headers, e, "dl_email_verifiziert", "E-Mail verifiziert")
        _add_boolean_attr(base_url, headers, e, "dl_aktiv", "Aktiv", True)
        _add_string_attr(base_url, headers, e, "dl_verify_token", "Verifizierungs-Token", 200)
        _add_string_attr(base_url, headers, e, "dl_reset_token", "Reset-Token", 200)
        _add_string_attr(base_url, headers, e, "dl_sepa_pdf_url", "SEPA-Mandat PDF URL", 500)
        _add_string_attr(base_url, headers, e, "dl_shopkonto_status", "Shopkonto-Status", 40)
        _add_string_attr(base_url, headers, e, "dl_konto_status", "Kontostatus", 40)
        _add_string_attr(base_url, headers, e, "dl_schapfl_kundennummer", "Schapfl-Kundennummer", 50)
        _add_string_attr(base_url, headers, e, "dl_sepa_textversion", "SEPA-Textversion", 50)
        _add_memo_attr(base_url, headers, e, "dl_shopkonto_prozess_json", "Shopkonto-Prozess (JSON)", 200000)

    # ── 2. dl_shopbestellung ──
    r2 = _create_entity(base_url, headers,
        "dl_shopbestellung", "Shop-Bestellung", "Shop-Bestellungen",
        "Bestellungen aus dem Online-Shop",
        "dl_bestellnummer", "Bestellnummer")
    results.append(r2)

    if r2["status"] in ("created", "already_exists"):
        e = "dl_shopbestellung"
        _add_string_attr(base_url, headers, e, "dl_kunde_email", "Kunde E-Mail", 200)
        _add_string_attr(base_url, headers, e, "dl_kunde_name", "Kundenname", 200)
        _add_string_attr(base_url, headers, e, "dl_abholdatum", "Abholdatum", 25)
        _add_string_attr(base_url, headers, e, "dl_bestelldatum", "Bestelldatum", 25)
        _add_integer_attr(base_url, headers, e, "dl_status", "Status", 0, 10)
        # Status: 0=Neu, 1=In Bearbeitung, 2=Abholbereit, 3=Abgeholt, 4=Storniert
        _add_decimal_attr(base_url, headers, e, "dl_gesamtsumme", "Gesamtsumme (ca.)")
        _add_memo_attr(base_url, headers, e, "dl_anmerkungen", "Anmerkungen")
        _add_memo_attr(base_url, headers, e, "dl_positionen_json", "Positionen (JSON)")
        # JSON array: [{artikelnummer, bezeichnung, menge, einheit, einzelpreis, positionspreis}]
        _add_string_attr(base_url, headers, e, "dl_kunde_id", "Kunde ID", 50)
        _add_memo_attr(base_url, headers, e, "dl_pack_json", "Pack-Daten (JSON)")
        _add_string_attr(base_url, headers, e, "dl_iban_masked", "IBAN (maskiert)", 50)
        _add_string_attr(base_url, headers, e, "dl_kontoinhaber", "Kontoinhaber", 200)
        # JSON: {gepackt_von, gepackt_um, items: [{artikelnummer, gepackt, gepackt_menge, scan_zeit}]}

    # ── 3. Artikelstamm: bestellbar-Flag auf cr5d4_tables ──
    # We add cr5d4_bestellbar (Boolean) + cr5d4_bestelleinheit (String) to existing article entity
    r3_ok = _add_boolean_attr(base_url, headers, "cr5d4_table", "cr5d4_bestellbar", "Online bestellbar")
    r3b_ok = _add_string_attr(base_url, headers, "cr5d4_table", "cr5d4_bestelleinheit", "Bestelleinheit", 20)
    results.append({"entity": "cr5d4_table (Artikelstamm)", "bestellbar": "added" if r3_ok else "exists/error", "bestelleinheit": "added" if r3b_ok else "exists/error"})

    # ── 4. dl_stammkunde – Stammkunden (Telefon-/Ladenkunden) ──
    r4sk = _create_entity(base_url, headers,
        "dl_stammkunde", "Stammkunde", "Stammkunden",
        "Telefon- und Ladenkunden für Mittagstisch-Bestellungen",
        "dl_name", "Name")
    results.append(r4sk)

    if r4sk["status"] in ("created", "already_exists"):
        e = "dl_stammkunde"
        _add_string_attr(base_url, headers, e, "dl_vorname", "Vorname", 100)
        _add_string_attr(base_url, headers, e, "dl_nachname", "Nachname", 100)
        _add_string_attr(base_url, headers, e, "dl_telefon", "Telefon", 50)
        _add_string_attr(base_url, headers, e, "dl_email", "E-Mail", 200)
        _add_string_attr(base_url, headers, e, "dl_adresse", "Adresse", 500)
        _add_memo_attr(base_url, headers, e, "dl_notiz", "Notiz")
        _add_boolean_attr(base_url, headers, e, "dl_aktiv", "Aktiv", True)
        _add_boolean_attr(base_url, headers, e, "dl_bevorzugt_mitnehmen", "Bevorzugt Mitnehmen", False)
        _add_string_attr(base_url, headers, e, "dl_stammkunde_nr", "Stammkunde-Nr", 20)

    # ── 5. dl_shopfreigabe – Separate Tabelle für Shop-Artikelfreigaben ──
    # Strichcode ist der Key. Separate Tabelle, weil cr5d4_tables extern überschrieben wird.
    r4 = _create_entity(base_url, headers,
        "dl_shopfreigabe", "Shop-Freigabe", "Shop-Freigaben",
        "Kennzeichnung welche Artikel im Bestellshop angezeigt werden",
        "dl_strichcode", "Strichcode")
    results.append(r4)

    if r4["status"] in ("created", "already_exists"):
        e = "dl_shopfreigabe"
        _add_boolean_attr(base_url, headers, e, "dl_aktiv", "Aktiv", True)
        _add_datetime_attr(base_url, headers, e, "dl_gueltig_bis", "Gültig bis", date_only=True)
        _add_string_attr(base_url, headers, e, "dl_warengruppe", "Warengruppe", 200)
        _add_string_attr(base_url, headers, e, "dl_bezeichnung", "Bezeichnung", 200)
        _add_string_attr(base_url, headers, e, "dl_edeka_nr", "EDEKA-Nr.", 50)
        _add_string_attr(base_url, headers, e, "dl_freigegeben_von", "Freigegeben von", 100)
        _add_boolean_attr(base_url, headers, e, "dl_kurzfristig", "Kurzfristig verfügbar", False)
        _add_string_attr(base_url, headers, e, "dl_verfuegbare_tage", "Verfügbare Wochentage", 20)

    # ── 6. Eindeutiges Register der manuell zugeordneten Schapfl-Nummern ──
    r5 = _create_entity(
        base_url, headers,
        "dl_shopkundennummer", "Schapfl-Kundennummer", "Schapfl-Kundennummern",
        "Eindeutige Zuordnung einer Schapfl-Kundennummer zu einem Onlinekonto",
        "dl_nummer", "Schapfl-Kundennummer",
    )
    if r5["status"] in ("created", "already_exists"):
        e = "dl_shopkundennummer"
        _add_string_attr(base_url, headers, e, "dl_shopkundeid", "Onlinekonto-ID", 50, True)
        r5["unique_key"] = "ready" if _ensure_unique_number_key(base_url, headers) else "pending_or_error"
    results.append(r5)
    outbox_result = _provision_shop_outbox(base_url, headers)
    results.append(outbox_result)
    process_capacity = _inspect_account_process_capacity(base_url, headers)
    results.append(process_capacity)
    mandate_evidence = _provision_mandate_evidence(base_url, headers)
    results.append(mandate_evidence)
    results.append({"schema_version": 4})
    ready = (
        outbox_result["status"] == "ready"
        and process_capacity["status"] == "ready"
        and mandate_evidence["status"] == "ready"
    )

    return func.HttpResponse(
        json.dumps({"success": ready, "results": results}, ensure_ascii=False, indent=2),
        status_code=200 if ready else 503, headers=get_cors_headers()
    )
