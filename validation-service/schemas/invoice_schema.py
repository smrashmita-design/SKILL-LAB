from typing import List, Literal, Optional, Union
from pydantic import BaseModel, Field


class VendorSchema(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None


class LineItemSchema(BaseModel):
    description: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    amount: Optional[float] = None


class InvoiceDataSchema(BaseModel):
    vendor: VendorSchema = Field(default_factory=VendorSchema)
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    due_date: Optional[str] = None
    currency: Optional[str] = None
    line_items: List[LineItemSchema] = Field(default_factory=list)
    subtotal: Optional[float] = None
    tax: Optional[float] = None
    discount: Optional[float] = None
    additional_charges: Optional[float] = None
    total: Optional[float] = None


class ValidationRequest(BaseModel):
    extracted_data: InvoiceDataSchema
    ai_confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class ValidationIssue(BaseModel):
    field: str
    severity: Literal["error", "warning"]
    message: str
    expected: Optional[Union[float, str]] = None
    actual: Optional[Union[float, str]] = None


class ValidationSummary(BaseModel):
    calculated_subtotal: float
    expected_total: float
    extracted_total: Optional[float] = None
    total_difference: Optional[float] = None
    line_item_count: int


class ValidationResult(BaseModel):
    is_valid: bool
    status: Literal["VERIFIED", "NEEDS_REVIEW", "FLAGGED"]
    confidence: float
    issues: List[ValidationIssue]
    missing_fields: List[str]
    summary: ValidationSummary
