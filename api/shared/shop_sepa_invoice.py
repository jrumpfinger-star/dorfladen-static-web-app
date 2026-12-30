"""Offline preparation only: no invoice issuance, delivery or debit activation.

Callers must obtain the listed approvals and verify persisted final order and
mandate evidence before preparing a notice. These supplied prerequisites are
not runtime proof of legal approval, immutable storage or actual delivery.
The one-day arrangement is never enabled through editable account settings.
"""

import json
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import Decimal, DecimalException, InvalidOperation, ROUND_HALF_UP, localcontext


class InvoicePreparationBlocked(ValueError):
    def __init__(self, blockers):
        super().__init__("Die Rechnungs-/Vorabinformation ist noch nicht freigegeben.")
        self.blockers = tuple(blockers)


@dataclass(frozen=True)
class InvoiceNoticeApproval:
    legal_business_approval: str
    agb_approval: str
    agb_version: str
    agreement_version: str
    due_date_rule: str
    protected_delivery_configuration: str
    notice_days: int


@dataclass(frozen=True)
class InvoicePrerequisites:
    final_positions_saved: bool = False
    final_total_saved: bool = False
    schapfl_recorded: bool = False
    mandate_evidence_verified: bool = False


@dataclass(frozen=True)
class PreparedInvoiceNotice:
    payload_json: str = field(repr=False)
    state: str = field(default="prepared_not_issued", init=False)
    delivery_status: str = field(default="not_queued", init=False)
    collection_authorized: bool = field(default=False, init=False)


def _decimal(value):
    if isinstance(value, bool):
        raise ValueError("Der endgültige Rechnungsbetrag ist ungültig.")
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Der endgültige Rechnungsbetrag ist ungültig.") from None
    if not amount.is_finite():
        raise ValueError("Der endgültige Rechnungsbetrag ist ungültig.")
    return amount


def _money(amount):
    try:
        return amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except DecimalException:
        raise ValueError("Der endgültige Rechnungsbetrag ist ungültig.") from None


def prepare_invoice_notice(
    *, final_positions, final_total, currency, invoice_number, invoice_date,
    due_date, mandate_reference, creditor_id, approval=None, prerequisites=None
):
    """Return persistable canonical notice data; never treat it as delivered.

    Dates are explicit calendar dates, amounts are serialized as exact decimal
    strings. Due-date rule and text/AGB approvals have no defaults. Delivery
    proof must be recorded later by an approved protected delivery mechanism;
    this preparation cannot authorize collection or prove the required notice.
    """
    blockers = []
    if not isinstance(approval, InvoiceNoticeApproval):
        blockers.append("approved_one_day_agreement_missing")
    else:
        for key in (
            "legal_business_approval", "agb_approval", "agb_version",
            "agreement_version", "due_date_rule", "protected_delivery_configuration",
        ):
            value = getattr(approval, key)
            if not isinstance(value, str) or not value.strip():
                blockers.append(key + "_missing")
        if type(approval.notice_days) is not int or approval.notice_days != 1:
            blockers.append("approved_one_day_agreement_missing")
    if not isinstance(prerequisites, InvoicePrerequisites):
        blockers.append("verified_persisted_prerequisites_missing")
    else:
        for key in (
            "final_positions_saved", "final_total_saved",
            "schapfl_recorded", "mandate_evidence_verified",
        ):
            if getattr(prerequisites, key) is not True:
                blockers.append(key + "_missing")
    if blockers:
        raise InvoicePreparationBlocked(blockers)
    for value in (invoice_number, mandate_reference, creditor_id):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Rechnungsnummer, Mandatsreferenz und Gläubiger-ID sind erforderlich.")
    if currency != "EUR":
        raise ValueError("Eine eindeutige Rechnungswährung in Euro ist erforderlich.")
    if any(not isinstance(value, date) or isinstance(value, datetime) for value in (invoice_date, due_date)):
        raise ValueError("Rechnungsdatum und Fälligkeitsdatum sind erforderlich.")
    if due_date < invoice_date or (due_date - invoice_date) < timedelta(days=approval.notice_days):
        raise ValueError("Das Fälligkeitsdatum unterschreitet den freigegebenen Vorlauf.")
    total = _decimal(final_total)
    if total <= 0 or total != _money(total):
        raise ValueError("Ein positiver, centgenauer Endbetrag ist erforderlich.")
    if not isinstance(final_positions, list) or not final_positions:
        raise ValueError("Gespeicherte endgültige Rechnungspositionen sind erforderlich.")
    positions = []
    calculated_total = Decimal("0.00")
    for item in final_positions:
        if not isinstance(item, dict) or item.get("gepackt") is not True:
            raise ValueError("Alle Rechnungspositionen müssen final gepackt sein.")
        code = item.get("artikelnummer") or item.get("strichcode")
        name = item.get("bezeichnung")
        unit = item.get("einheit")
        if not all(isinstance(value, str) and value.strip() for value in (code, name, unit)):
            raise ValueError("Die endgültigen Positionsdaten sind unvollständig.")
        quantity = _decimal(item.get("menge"))
        unit_price = _decimal(item.get("einzelpreis"))
        line_total = _decimal(item.get("positionspreis"))
        if quantity <= 0 or unit_price < 0 or line_total < 0:
            raise ValueError("Die endgültigen Positionsdaten sind ungültig.")
        try:
            with localcontext() as context:
                context.prec = max(28, len(quantity.as_tuple().digits) + len(unit_price.as_tuple().digits) + 2)
                calculated = _money(quantity * unit_price)
        except DecimalException:
            raise ValueError("Die endgültigen Positionsdaten sind ungültig.") from None
        if line_total != _money(line_total) or line_total != calculated:
            raise ValueError("Positionsbetrag und endgültige Menge stimmen nicht überein.")
        calculated_total += line_total
        positions.append({
            "code": code, "name": name, "unit": unit, "quantity": str(quantity),
            "unit_price": str(unit_price), "line_total": format(line_total, ".2f"),
        })
    if calculated_total != total:
        raise ValueError("Die endgültigen Positionen und der Endbetrag stimmen nicht überein.")
    payload = {
        "schema_version": 1, "invoice_number": invoice_number,
        "invoice_date": invoice_date.isoformat(), "due_date": due_date.isoformat(),
        "currency": currency, "amount": format(total, ".2f"), "positions": positions,
        "mandate_reference": mandate_reference, "creditor_id": creditor_id,
        "notice_days": approval.notice_days, "agreement_version": approval.agreement_version,
        "agb_version": approval.agb_version, "agb_approval": approval.agb_approval,
        "legal_business_approval": approval.legal_business_approval,
        "due_date_rule": approval.due_date_rule,
        "protected_delivery_configuration": approval.protected_delivery_configuration,
        "delivery": {"status": "not_queued", "proof": None},
    }
    return PreparedInvoiceNotice(payload_json=json.dumps(payload, ensure_ascii=False, sort_keys=True))
