from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from schemas.invoice_schema import ValidationRequest, ValidationResult
from validators.rules import validate_invoice_rules

app = FastAPI(
    title="InvoiceIQ Pydantic Validation Service",
    description="Independent Pydantic schema and rule-based invoice validation microservice.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "invoiceiq-pydantic-validator"}


@app.post("/validate-invoice", response_model=ValidationResult)
def validate_invoice(payload: ValidationRequest):
    return validate_invoice_rules(payload.extracted_data, payload.ai_confidence)
