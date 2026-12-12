from datetime import date, datetime
import re
from typing import List, Optional, Tuple

from schemas.invoice_schema import (
    InvoiceDataSchema,
    ValidationIssue,
    ValidationResult,
    ValidationSummary,
)

TOLERANCE = 0.01

DATE_FORMATS = [
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%m-%d-%Y",
    "%d %b %Y",
    "%d %B %Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%Y-%m-%dT%H:%M:%S",
]


def parse_flexible_date(
    raw: Optional[str], prefer_day_first: bool = False
) -> Tuple[Optional[date], Optional[str]]:
    if raw is None or not str(raw).strip():
        return None, None
    cleaned = str(raw).strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", cleaned):
        try:
            return datetime.strptime(cleaned, "%Y-%m-%d").date(), None
        except ValueError:
            return None, f"Invalid calendar date '{cleaned}'."
    slash_match = re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$", cleaned)
    if slash_match:
        p1, p2, yr = int(slash_match.group(1)), int(slash_match.group(2)), int(slash_match.group(3))
        order = [(p2, p1), (p1, p2)] if (p1 > 12 or (prefer_day_first and p2 <= 12)) else [(p1, p2), (p2, p1)]
        for month, day in order:
            try:
                return date(yr, month, day), None
            except ValueError:
                continue
        return None, f"Invalid calendar date '{cleaned}'."
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(cleaned, fmt).date(), None
        except ValueError:
            continue
    return None, f"Unrecognized or invalid date format '{cleaned}'."


def validate_invoice_rules(
    data: InvoiceDataSchema, ai_confidence: Optional[float] = None
) -> ValidationResult:
    issues: List[ValidationIssue] = []
    missing_fields: List[str] = []

    # RULE 4: Required missing fields check
    if not data.vendor or not (data.vendor.name and data.vendor.name.strip()):
        missing_fields.append("vendor.name")
    if not (data.invoice_number and data.invoice_number.strip()):
        missing_fields.append("invoice_number")
    if not (data.invoice_date and data.invoice_date.strip()):
        missing_fields.append("invoice_date")
    if not data.line_items or len(data.line_items) == 0:
        missing_fields.append("line_items")
    if data.total is None:
        missing_fields.append("total")

    for field_name in missing_fields:
        issues.append(
            ValidationIssue(
                field=field_name,
                severity="error" if field_name in ("total", "line_items") else "warning",
                message=f"Required field '{field_name}' is missing.",
            )
        )

    if not (data.currency and data.currency.strip()):
        issues.append(
            ValidationIssue(
                field="currency",
                severity="warning",
                message="Currency code or symbol is missing.",
            )
        )

    # RULE 1: Line item calculation (quantity * unit_price = amount)
    calculated_subtotal = 0.0
    items_with_amount = 0

    for idx, item in enumerate(data.line_items):
        if item.amount is not None:
            calculated_subtotal += float(item.amount)
            items_with_amount += 1

        if (
            item.quantity is not None
            and item.unit_price is not None
            and item.amount is not None
        ):
            expected_amt = round(float(item.quantity) * float(item.unit_price), 2)
            actual_amt = round(float(item.amount), 2)
            if abs(expected_amt - actual_amt) > TOLERANCE:
                issues.append(
                    ValidationIssue(
                        field=f"line_items[{idx}].amount",
                        severity="error",
                        message=(
                            f"Line item #{idx + 1} ('{item.description or 'Item'}') calculation mismatch: "
                            f"{item.quantity} × {item.unit_price:.2f} = {expected_amt:.2f}, extracted {actual_amt:.2f}."
                        ),
                        expected=expected_amt,
                        actual=actual_amt,
                    )
                )
        elif item.amount is None:
            issues.append(
                ValidationIssue(
                    field=f"line_items[{idx}].amount",
                    severity="warning",
                    message=f"Line item #{idx + 1} is missing an amount.",
                )
            )

        if item.quantity is not None and item.quantity < 0:
            issues.append(
                ValidationIssue(
                    field=f"line_items[{idx}].quantity",
                    severity="error",
                    message=f"Line item #{idx + 1} has negative quantity ({item.quantity}).",
                )
            )

    calculated_subtotal = round(calculated_subtotal, 2)

    # RULE 2: Subtotal validation
    if data.subtotal is not None and items_with_amount > 0:
        extracted_sub = round(float(data.subtotal), 2)
        if abs(calculated_subtotal - extracted_sub) > TOLERANCE:
            issues.append(
                ValidationIssue(
                    field="subtotal",
                    severity="error",
                    message=(
                        f"Subtotal mismatch: sum of line items is {calculated_subtotal:.2f}, "
                        f"but extracted subtotal is {extracted_sub:.2f}."
                    ),
                    expected=calculated_subtotal,
                    actual=extracted_sub,
                )
            )
    elif data.subtotal is None and items_with_amount > 0:
        issues.append(
            ValidationIssue(
                field="subtotal",
                severity="warning",
                message="Subtotal is missing on the invoice; using sum of line items for total verification.",
                expected=calculated_subtotal,
            )
        )

    # RULE 3: Grand total validation (Subtotal + Tax - Discount + Additional Charges)
    base_subtotal = (
        round(float(data.subtotal), 2)
        if data.subtotal is not None
        else calculated_subtotal
    )
    tax_val = round(float(data.tax or 0.0), 2)
    discount_val = round(float(data.discount or 0.0), 2)
    charges_val = round(float(data.additional_charges or 0.0), 2)

    expected_total = round(base_subtotal + tax_val - discount_val + charges_val, 2)
    total_difference: Optional[float] = None

    if data.total is not None:
        extracted_total = round(float(data.total), 2)
        total_difference = round(extracted_total - expected_total, 2)
        if abs(expected_total - extracted_total) > TOLERANCE:
            issues.append(
                ValidationIssue(
                    field="total",
                    severity="error",
                    message=(
                        f"Total mismatch detected! Expected {expected_total:.2f}, "
                        f"extracted {extracted_total:.2f} (difference: {total_difference:+.2f})."
                    ),
                    expected=expected_total,
                    actual=extracted_total,
                )
            )

    # RULE 5: Date validation
    today = date.today()
    has_day_first_slash = any(
        (m := re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$", (raw or "").strip()))
        and int(m.group(1)) > 12
        for raw in (data.invoice_date, data.due_date)
    )
    non_us_currency = bool(
        data.currency and data.currency.strip().upper() in ("INR", "GBP", "EUR", "AUD")
    )
    prefer_day_first = has_day_first_slash or non_us_currency

    parsed_inv_date, inv_date_err = parse_flexible_date(data.invoice_date, prefer_day_first)
    if inv_date_err:
        issues.append(
            ValidationIssue(
                field="invoice_date",
                severity="error",
                message=inv_date_err,
            )
        )
    elif parsed_inv_date and parsed_inv_date > today:
        issues.append(
            ValidationIssue(
                field="invoice_date",
                severity="warning",
                message=f"Invoice date ({parsed_inv_date.isoformat()}) is in the future.",
            )
        )

    parsed_due_date, due_date_err = parse_flexible_date(data.due_date, prefer_day_first)
    if due_date_err:
        issues.append(
            ValidationIssue(
                field="due_date",
                severity="error",
                message=due_date_err,
            )
        )
    elif parsed_inv_date and parsed_due_date and parsed_due_date < parsed_inv_date:
        issues.append(
            ValidationIssue(
                field="due_date",
                severity="error",
                message=(
                    f"Due date ({parsed_due_date.isoformat()}) is earlier than "
                    f"invoice date ({parsed_inv_date.isoformat()})."
                ),
            )
        )

    # RULE 6: Confidence calculation (kept separate from rule pass/fail)
    tracked_fields = [
        bool(data.vendor and data.vendor.name),
        bool(data.vendor and data.vendor.address),
        bool(data.invoice_number),
        bool(data.invoice_date),
        bool(data.due_date),
        bool(data.currency),
        bool(data.line_items and len(data.line_items) > 0),
        data.subtotal is not None,
        data.tax is not None,
        data.total is not None,
    ]
    completeness = sum(1 for present in tracked_fields if present) / len(tracked_fields)
    if ai_confidence is not None:
        confidence = round(0.55 * float(ai_confidence) + 0.45 * completeness, 2)
    else:
        confidence = round(completeness, 2)

    has_errors = any(issue.severity == "error" for issue in issues)
    has_warnings = any(issue.severity == "warning" for issue in issues)

    if has_errors:
        status = "FLAGGED"
        is_valid = False
    elif has_warnings or len(missing_fields) > 0:
        status = "NEEDS_REVIEW"
        is_valid = False
    else:
        status = "VERIFIED"
        is_valid = True

    return ValidationResult(
        is_valid=is_valid,
        status=status,
        confidence=confidence,
        issues=issues,
        missing_fields=missing_fields,
        summary=ValidationSummary(
            calculated_subtotal=calculated_subtotal,
            expected_total=expected_total,
            extracted_total=round(float(data.total), 2) if data.total is not None else None,
            total_difference=total_difference,
            line_item_count=len(data.line_items),
        ),
    )
