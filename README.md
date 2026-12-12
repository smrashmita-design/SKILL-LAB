# InvoiceIQ — AI-Powered Invoice & Receipt Data Extraction System

InvoiceIQ is a full-stack application for automated invoice and receipt parsing, structured JSON extraction via **Google Gemini AI & LangChain JS**, independent **Python FastAPI + Pydantic** rule-based validation, side-by-side human review, and **CSV export**.

---

## Architecture Overview

- **Frontend (`src/`)**: React 19, Vite, Tailwind CSS v4, React Router, Axios, Lucide React, Recharts.
- **Backend (`backend/` + `server.ts`)**: Node.js, Express.js REST API, Multer (file upload & magic-byte validation), `unpdf` (PDF text extraction), `pdf-lib` (synthetic sample PDF generation), Mongoose + MongoDB Atlas (`MONGO_URI` with local JSON persistence fallback when unconfigured).
- **Generative AI (`backend/services/geminiExtractor.ts`)**: `@langchain/google-genai` (`ChatGoogleGenerativeAI` with Zod `.withStructuredOutput`) and `@google/genai` multimodal support using `gemini-4-hydrogen`.
- **Validation Microservice (`validation-service/`)**: Python FastAPI + Pydantic v2 implementing the `POST /validate-invoice` endpoint and 6 independent audit rules (with automatic parity fallback in Node.js if the Python service is not running separately).
- **Sample Dataset (`sample-invoices/`)**: 15 synthetic PDF invoices across 5 visual templates, 8 currencies, multiple date formats, missing optional fields, and 4 intentional calculation/date discrepancies.

---

## Environment Variables (`.env`)

Copy `.env.example` to `.env` and fill in your secrets (or configure them in **Settings > Secrets** in Google AI Studio):

```env
GEMINI_API_KEY=your_gemini_api_key
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/invoiceiq
PORT=3000
PYTHON_VALIDATION_URL=http://localhost:8000
APP_URL=http://localhost:3000
```

> **Security**: `GEMINI_API_KEY` and `MONGO_URI` are read exclusively on the backend server and are never exposed to the React client.

---

## Running Locally

### 1. Install Node Dependencies & Start Main Server (Frontend + Backend)

```bash
npm install
npm run dev
```

The unified Express + Vite server runs on `http://localhost:3000` (or `PORT` from `.env`).

For production builds:

```bash
npm run build
npm start
```

### 2. Start the Python FastAPI + Pydantic Validation Microservice (Optional / Recommended)

In a separate terminal:

```bash
cd validation-service
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Verify the service is online:

```bash
curl http://localhost:8000/health
```

When `PYTHON_VALIDATION_URL` is reachable, Node.js delegates all validation and revalidation requests to `POST /validate-invoice`. If the Python service is offline, Node.js automatically executes the parity 6-rule validator so workflows remain uninterrupted.

---

## Validation Rules Implemented

1. **Line Item Calculation**: `quantity × unit_price = amount` (±0.01 tolerance).
2. **Subtotal Verification**: Sum of all line item amounts compared with extracted `subtotal`.
3. **Grand Total Verification**: `subtotal + tax - discount + additional_charges = total` (±0.01 tolerance).
4. **Missing Required Fields**: Checks `vendor.name`, `invoice_number`, `invoice_date`, `line_items`, and `total`.
5. **Date Validation**: Verifies valid calendar dates, flags future invoice dates, and rejects `due_date < invoice_date`.
6. **Confidence & Status**: Computes confidence separately from rule pass/fail; statuses are `VERIFIED`, `NEEDS_REVIEW`, or `FLAGGED`.

---

## REST API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/invoices/upload` | Upload & validate PDF/JPG/PNG file |
| `POST` | `/api/invoices/extract` | Extract & validate uploaded invoice via Gemini + LangChain |
| `POST` | `/api/invoices/text-extract` | Extract & validate pasted raw invoice text |
| `GET` | `/api/invoices` | List invoices with search, status filter, and sorting |
| `GET` | `/api/invoices/:id` | Retrieve single invoice record |
| `PUT` | `/api/invoices/:id` | Save edited invoice fields and re-run validation |
| `POST` | `/api/invoices/:id/revalidate` | Revalidate invoice and recalculate totals/status |
| `DELETE` | `/api/invoices/:id` | Delete invoice record and uploaded file |
| `GET` | `/api/invoices/export/csv` | Export single, selected (`?ids=...`), or all invoices as CSV |
| `GET` | `/api/dashboard/stats` | Real-time dashboard KPIs, charts, and recent invoices |
| `GET` | `/api/samples` | List 15 synthetic sample PDF invoices |
| `POST` | `/api/samples/:id/extract` | Run real extraction & validation on a synthetic sample PDF |
