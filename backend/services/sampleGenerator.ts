import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const SAMPLE_DIR = path.resolve(process.cwd(), 'sample-invoices');

export interface SampleInvoiceMeta {
  id: string;
  filename: string;
  title: string;
  vendorName: string;
  templateStyle:
    | 'corporate-blue'
    | 'minimal-nordic'
    | 'thermal-receipt'
    | 'eu-vat-ledger'
    | 'gst-classic';
  currency: string;
  dateFormatSample: string;
  expectedOutcome: 'VERIFIED' | 'FLAGGED' | 'NEEDS_REVIEW';
  scenarioNote: string;
  totalDisplay: string;
  isSyntheticSample: true;
}

interface SampleSpec extends SampleInvoiceMeta {
  vendorAddress: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  billTo: string;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    printedAmount: number;
  }>;
  printedSubtotal: number | null;
  tax: number | null;
  discount: number | null;
  additionalCharges: number | null;
  printedTotal: number;
}

const SAMPLE_SPECS: SampleSpec[] = [
  {
    id: 'sample-01',
    filename: '01_vertex_cloud_saas.pdf',
    title: 'Cloud Infrastructure & API Usage',
    vendorName: 'Vertex Cloud Systems Inc.',
    vendorAddress: '548 Market St, San Francisco, CA 94104, USA',
    templateStyle: 'corporate-blue',
    currency: 'USD',
    dateFormatSample: '2026-02-14',
    invoiceNumber: 'VTX-2026-0841',
    invoiceDate: '2026-02-14',
    dueDate: '2026-03-16',
    billTo: 'Northstar Operations LLC',
    items: [
      { description: 'Managed Kubernetes Cluster (3 Nodes)', quantity: 1, unitPrice: 420.0, printedAmount: 420.0 },
      { description: 'Object Storage Tier (TB)', quantity: 12, unitPrice: 18.5, printedAmount: 222.0 },
      { description: 'Dedicated Egress Bandwidth', quantity: 4, unitPrice: 35.0, printedAmount: 140.0 },
    ],
    printedSubtotal: 782.0,
    tax: 62.56,
    discount: 0.0,
    additionalCharges: 0.0,
    printedTotal: 844.56,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'Clean USD SaaS invoice with exact line-item and grand total math.',
    totalDisplay: 'USD 844.56',
    isSyntheticSample: true,
  },
  {
    id: 'sample-02',
    filename: '02_nordic_atelier_design.pdf',
    title: 'Brand Architecture Retainer',
    vendorName: 'Nordic Atelier Studio AB',
    vendorAddress: 'Kungsgatan 44, 111 35 Stockholm, Sweden',
    templateStyle: 'minimal-nordic',
    currency: 'EUR',
    dateFormatSample: '18 Feb 2026',
    invoiceNumber: 'NA-2026-119',
    invoiceDate: '18 Feb 2026',
    dueDate: '20 Mar 2026',
    billTo: 'Kestrel Mobility GmbH',
    items: [
      { description: 'Design System Token Audit', quantity: 16, unitPrice: 125.0, printedAmount: 2000.0 },
      { description: 'Interactive Prototype Workshop', quantity: 2, unitPrice: 650.0, printedAmount: 1300.0 },
    ],
    printedSubtotal: 3300.0,
    tax: 825.0,
    discount: 150.0,
    additionalCharges: 0.0,
    printedTotal: 3975.0,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'European VAT invoice with discount applied and textual date format.',
    totalDisplay: 'EUR 3,975.00',
    isSyntheticSample: true,
  },
  {
    id: 'sample-03',
    filename: '03_bistro_terminal_receipt.pdf',
    title: 'Team Working Lunch Receipt',
    vendorName: 'Harbor Street Roasters & Bistro',
    vendorAddress: null,
    templateStyle: 'thermal-receipt',
    currency: 'USD',
    dateFormatSample: '03/04/2026',
    invoiceNumber: 'RCP-774920',
    invoiceDate: '03/04/2026',
    dueDate: null,
    billTo: 'Walk-in Corporate Card #4419',
    items: [
      { description: 'Artisan Sandwich Platter', quantity: 3, unitPrice: 28.0, printedAmount: 84.0 },
      { description: 'Single-Origin Batch Brew Carafe', quantity: 2, unitPrice: 16.5, printedAmount: 33.0 },
      { description: 'Sparkling Mineral Water', quantity: 6, unitPrice: 3.5, printedAmount: 21.0 },
    ],
    printedSubtotal: 138.0,
    tax: 12.42,
    discount: 0.0,
    additionalCharges: 15.0,
    printedTotal: 165.42,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'POS receipt layout missing vendor address and due date (optional fields).',
    totalDisplay: 'USD 165.42',
    isSyntheticSample: true,
  },
  {
    id: 'sample-04',
    filename: '04_deccan_precision_flagged.pdf',
    title: 'CNC Component Fabrication (Total Error)',
    vendorName: 'Deccan Precision Engineering Pvt Ltd',
    vendorAddress: 'Plot 19, Peenya Industrial Area, Bengaluru 560058',
    templateStyle: 'gst-classic',
    currency: 'INR',
    dateFormatSample: '12/02/2026',
    invoiceNumber: 'DPE/25-26/409',
    invoiceDate: '12/02/2026',
    dueDate: '14/03/2026',
    billTo: 'Apex Robotics India Pvt Ltd',
    items: [
      { description: 'Anodized Aluminum Bracket A4', quantity: 25, unitPrice: 420.0, printedAmount: 10500.0 },
      { description: 'Titanium Mounting Collar', quantity: 10, unitPrice: 890.0, printedAmount: 8900.0 },
    ],
    printedSubtotal: 19400.0,
    tax: 3492.0,
    discount: 0.0,
    additionalCharges: 450.0,
    printedTotal: 24100.0, // Intentional error: expected is 19400 + 3492 + 450 = 23342.00
    expectedOutcome: 'FLAGGED',
    scenarioNote: 'Intentional Grand Total error (+758.00 overcharge) to test Rule 3.',
    totalDisplay: 'INR 24,100.00',
    isSyntheticSample: true,
  },
  {
    id: 'sample-05',
    filename: '05_thames_legal_advisory.pdf',
    title: 'Commercial Contract Review',
    vendorName: 'Thames & Sterling LLP',
    vendorAddress: '22 Bishopsgate, London EC2N 4BQ, UK',
    templateStyle: 'eu-vat-ledger',
    currency: 'GBP',
    dateFormatSample: '2026-01-29',
    invoiceNumber: 'TSL-UK-9012',
    invoiceDate: '2026-01-29',
    dueDate: '2026-02-28',
    billTo: 'Meridian FinTech Ltd',
    items: [
      { description: 'Master Services Agreement Drafting', quantity: 5.5, unitPrice: 320.0, printedAmount: 1760.0 },
      { description: 'GDPR Data Addendum Compliance Check', quantity: 2.5, unitPrice: 280.0, printedAmount: 700.0 },
    ],
    printedSubtotal: 2460.0,
    tax: 492.0,
    discount: 0.0,
    additionalCharges: 45.0,
    printedTotal: 2997.0,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'UK GBP legal invoice with fractional hours and courier fee.',
    totalDisplay: 'GBP 2,997.00',
    isSyntheticSample: true,
  },
  {
    id: 'sample-06',
    filename: '06_pacific_freight_logistics.pdf',
    title: 'Cross-Border Air Freight Bill',
    vendorName: 'Pacific Horizon Logistics Corp.',
    vendorAddress: '1880 Harbor Blvd, Richmond, BC V6V 1Z9, Canada',
    templateStyle: 'corporate-blue',
    currency: 'CAD',
    dateFormatSample: 'March 05, 2026',
    invoiceNumber: 'PHL-88321',
    invoiceDate: 'March 05, 2026',
    dueDate: 'April 04, 2026',
    billTo: 'Cascade Hardware Co.',
    items: [
      { description: 'Priority Air Cargo (480 kg)', quantity: 480, unitPrice: 3.25, printedAmount: 1560.0 },
      { description: 'Customs Brokerage & Clearance', quantity: 1, unitPrice: 185.0, printedAmount: 185.0 },
      { description: 'Palletization & Cold Wrap', quantity: 4, unitPrice: 42.5, printedAmount: 170.0 },
    ],
    printedSubtotal: 1915.0,
    tax: 95.75,
    discount: 50.0,
    additionalCharges: 75.0,
    printedTotal: 2035.75,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'CAD freight invoice with tax, volume discount, and fuel surcharge.',
    totalDisplay: 'CAD 2,035.75',
    isSyntheticSample: true,
  },
  {
    id: 'sample-07',
    filename: '07_kyoto_robotics_parts.pdf',
    title: 'Servo & Sensor Procurement',
    vendorName: 'Kyoto Mechatronics KK',
    vendorAddress: '312 Karasuma-dori, Nakagyo-ku, Kyoto 604-8152',
    templateStyle: 'minimal-nordic',
    currency: 'JPY',
    dateFormatSample: '2026-03-01',
    invoiceNumber: 'KMK-2026-3310',
    invoiceDate: '2026-03-01',
    dueDate: '2026-03-31',
    billTo: 'Helios Automation Labs',
    items: [
      { description: 'Brushless Servo Actuator MX-40', quantity: 8, unitPrice: 14500, printedAmount: 116000 },
      { description: 'Optical Rotary Encoder 14-bit', quantity: 12, unitPrice: 4200, printedAmount: 50400 },
    ],
    printedSubtotal: 166400,
    tax: 16640,
    discount: 0,
    additionalCharges: 3500,
    printedTotal: 186540,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'Japanese Yen zero-decimal style hardware invoice.',
    totalDisplay: 'JPY 186,540',
    isSyntheticSample: true,
  },
  {
    id: 'sample-08',
    filename: '08_solaris_office_flagged_line.pdf',
    title: 'Workspace Furniture (Line Math Error)',
    vendorName: 'Solaris Workspace Outfitters',
    vendorAddress: '710 Congress Ave, Austin, TX 78701',
    templateStyle: 'corporate-blue',
    currency: 'USD',
    dateFormatSample: '2026-02-22',
    invoiceNumber: 'SWO-5541',
    invoiceDate: '2026-02-22',
    dueDate: '2026-03-24',
    billTo: 'Lumen Health Systems',
    items: [
      { description: 'Ergonomic Mesh Task Chair', quantity: 6, unitPrice: 340.0, printedAmount: 2140.0 }, // Intentional error: 6 * 340 = 2040.00
      { description: 'Dual Monitor Articulating Arm', quantity: 6, unitPrice: 115.0, printedAmount: 690.0 },
    ],
    printedSubtotal: 2830.0,
    tax: 233.48,
    discount: 0.0,
    additionalCharges: 120.0,
    printedTotal: 3183.48,
    expectedOutcome: 'FLAGGED',
    scenarioNote: 'Intentional Line Item calculation error (6 × 340.00 printed as 2140.00) to test Rule 1.',
    totalDisplay: 'USD 3,183.48',
    isSyntheticSample: true,
  },
  {
    id: 'sample-09',
    filename: '09_alpine_security_audit.pdf',
    title: 'Penetration Testing & SOC2 Advisory',
    vendorName: 'Alpine Cyber Assurance AG',
    vendorAddress: 'Bahnhofstrasse 71, 8001 Zurich, Switzerland',
    templateStyle: 'eu-vat-ledger',
    currency: 'CHF',
    dateFormatSample: '2026-01-15',
    invoiceNumber: 'ACA-26-077',
    invoiceDate: '2026-01-15',
    dueDate: '2026-02-14',
    billTo: 'ClearLedger Financial AG',
    items: [
      { description: 'External Network Penetration Test', quantity: 1, unitPrice: 4800.0, printedAmount: 4800.0 },
      { description: 'Cloud IAM Configuration Review', quantity: 10, unitPrice: 240.0, printedAmount: 2400.0 },
    ],
    printedSubtotal: 7200.0,
    tax: 583.2,
    discount: 300.0,
    additionalCharges: 0.0,
    printedTotal: 7483.2,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'Swiss CHF cybersecurity audit invoice with 8.1% VAT and discount.',
    totalDisplay: 'CHF 7,483.20',
    isSyntheticSample: true,
  },
  {
    id: 'sample-10',
    filename: '10_southern_cross_print.pdf',
    title: 'Exhibition Print & Packaging',
    vendorName: 'Southern Cross Printworks Pty Ltd',
    vendorAddress: '88 Bourke St, Melbourne VIC 3000, Australia',
    templateStyle: 'minimal-nordic',
    currency: 'AUD',
    dateFormatSample: '27-02-2026',
    invoiceNumber: 'SCP-2026-198',
    invoiceDate: '27-02-2026',
    dueDate: null,
    billTo: 'Tasman Biotech Conference',
    items: [
      { description: 'Recycled Stock Event Brochures (500pk)', quantity: 4, unitPrice: 210.0, printedAmount: 840.0 },
      { description: 'Retractable Aluminum Display Banner', quantity: 3, unitPrice: 165.0, printedAmount: 495.0 },
    ],
    printedSubtotal: 1335.0,
    tax: 133.5,
    discount: 0.0,
    additionalCharges: 40.0,
    printedTotal: 1508.5,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'Australian AUD invoice with DD-MM-YYYY date and omitted due date.',
    totalDisplay: 'AUD 1,508.50',
    isSyntheticSample: true,
  },
  {
    id: 'sample-11',
    filename: '11_metro_medical_supplies.pdf',
    title: 'Diagnostic Lab Consumables',
    vendorName: 'Metro MedTech Supply Co.',
    vendorAddress: '450 Lexington Ave, New York, NY 10017',
    templateStyle: 'corporate-blue',
    currency: 'USD',
    dateFormatSample: '02/10/2026',
    invoiceNumber: 'MMS-99402',
    invoiceDate: '02/10/2026',
    dueDate: '03/12/2026',
    billTo: 'Beacon Diagnostics Clinic',
    items: [
      { description: 'Sterile Nitrile Exam Gloves (Case)', quantity: 15, unitPrice: 44.0, printedAmount: 660.0 },
      { description: 'Pipette Filter Tips 200uL (Rack)', quantity: 20, unitPrice: 19.75, printedAmount: 395.0 },
      { description: 'Biohazard Sharps Containers', quantity: 8, unitPrice: 14.5, printedAmount: 116.0 },
    ],
    printedSubtotal: 1171.0,
    tax: 99.54,
    discount: 58.55,
    additionalCharges: 29.0,
    printedTotal: 1240.99,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'Multi-item medical supply invoice with 5% early-order discount and cold-chain fee.',
    totalDisplay: 'USD 1,240.99',
    isSyntheticSample: true,
  },
  {
    id: 'sample-12',
    filename: '12_rhein_industrial_flagged_sub.pdf',
    title: 'Hydraulic Valve Assembly (Subtotal Error)',
    vendorName: 'Rheinwerk Industrietechnik GmbH',
    vendorAddress: 'Industriestrasse 14, 70565 Stuttgart, Germany',
    templateStyle: 'eu-vat-ledger',
    currency: 'EUR',
    dateFormatSample: '2026-02-08',
    invoiceNumber: 'RW-2026-662',
    invoiceDate: '2026-02-08',
    dueDate: '2026-03-10',
    billTo: 'Bavaria Automated Press',
    items: [
      { description: 'Proportional Solenoid Valve V8', quantity: 4, unitPrice: 380.0, printedAmount: 1520.0 },
      { description: 'High-Pressure Braided Hose 3m', quantity: 8, unitPrice: 62.5, printedAmount: 500.0 },
    ],
    printedSubtotal: 1920.0, // Intentional error: 1520 + 500 = 2020.00
    tax: 364.8,
    discount: 0.0,
    additionalCharges: 55.0,
    printedTotal: 2339.8,
    expectedOutcome: 'FLAGGED',
    scenarioNote: 'Intentional Subtotal mismatch (1920.00 printed vs 2020.00 sum of items) to test Rule 2.',
    totalDisplay: 'EUR 2,339.80',
    isSyntheticSample: true,
  },
  {
    id: 'sample-13',
    filename: '13_sahara_solar_gst.pdf',
    title: 'Commercial Inverter Maintenance',
    vendorName: 'Sahara Solar & Grid Services',
    vendorAddress: '14th Cross, Indiranagar, Bengaluru 560038',
    templateStyle: 'gst-classic',
    currency: 'INR',
    dateFormatSample: '04 Mar 2026',
    invoiceNumber: 'SSG-2026-018',
    invoiceDate: '04 Mar 2026',
    dueDate: '03 Apr 2026',
    billTo: 'GreenPark Tech Campus',
    items: [
      { description: 'Quarterly 100kW Inverter Diagnostics', quantity: 2, unitPrice: 6500.0, printedAmount: 13000.0 },
      { description: 'Thermal Imaging Array Inspection', quantity: 1, unitPrice: 4500.0, printedAmount: 4500.0 },
    ],
    printedSubtotal: 17500.0,
    tax: 3150.0,
    discount: 500.0,
    additionalCharges: 0.0,
    printedTotal: 20150.0,
    expectedOutcome: 'VERIFIED',
    scenarioNote: 'Indian GST 18% service invoice with promotional discount.',
    totalDisplay: 'INR 20,150.00',
    isSyntheticSample: true,
  },
  {
    id: 'sample-14',
    filename: '14_cobalt_courier_flagged_total.pdf',
    title: 'Express Overnight Courier (Total Error)',
    vendorName: 'Cobalt Express Couriers',
    vendorAddress: '900 Stewart St, Seattle, WA 98101',
    templateStyle: 'thermal-receipt',
    currency: 'USD',
    dateFormatSample: '2026-03-08',
    invoiceNumber: 'CEC-31094',
    invoiceDate: '2026-03-08',
    dueDate: null,
    billTo: 'Emerald Legal Group',
    items: [
      { description: 'Same-Day Legal Document Courier', quantity: 3, unitPrice: 48.0, printedAmount: 144.0 },
      { description: 'Signature Verification Surcharge', quantity: 3, unitPrice: 6.5, printedAmount: 19.5 },
    ],
    printedSubtotal: null, // Omitted subtotal on receipt
    tax: 14.72,
    discount: 0.0,
    additionalCharges: 5.0,
    printedTotal: 198.22, // Intentional error: expected 163.50 + 14.72 + 5.00 = 183.22
    expectedOutcome: 'FLAGGED',
    scenarioNote: 'Intentional Grand Total error (+15.00 discrepancy) on a receipt without subtotal.',
    totalDisplay: 'USD 198.22',
    isSyntheticSample: true,
  },
  {
    id: 'sample-15',
    filename: '15_aurora_data_analytics.pdf',
    title: 'Enterprise Data Warehouse Licensing',
    vendorName: 'Aurora Telemetry & BI Corp.',
    vendorAddress: '200 Clarendon St, Boston, MA 02116',
    templateStyle: 'corporate-blue',
    currency: 'USD',
    dateFormatSample: '2027-01-15',
    invoiceNumber: 'ATB-2027-004',
    invoiceDate: '2027-01-15',
    dueDate: '2027-02-14',
    billTo: 'Vanguard Retail Partners',
    items: [
      { description: 'Annual BI Seat License (Analyst)', quantity: 10, unitPrice: 190.0, printedAmount: 1900.0 },
      { description: 'Automated ETL Connector Pack', quantity: 1, unitPrice: 650.0, printedAmount: 650.0 },
    ],
    printedSubtotal: 2550.0,
    tax: 159.38,
    discount: 100.0,
    additionalCharges: 0.0,
    printedTotal: 2609.38,
    expectedOutcome: 'NEEDS_REVIEW',
    scenarioNote: 'Exact arithmetic, but future invoice date triggers Rule 5 review warning.',
    totalDisplay: 'USD 2,609.38',
    isSyntheticSample: true,
  },
];

function fmtNum(val: number): string {
  return val.toFixed(2);
}

async function renderSamplePdf(spec: SampleSpec): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);

  const width = page.getWidth();
  const height = page.getHeight();

  const colors = {
    'corporate-blue': { primary: rgb(0.11, 0.25, 0.68), accent: rgb(0.94, 0.96, 1) },
    'minimal-nordic': { primary: rgb(0.1, 0.12, 0.17), accent: rgb(0.95, 0.96, 0.97) },
    'thermal-receipt': { primary: rgb(0.18, 0.2, 0.24), accent: rgb(0.97, 0.97, 0.97) },
    'eu-vat-ledger': { primary: rgb(0.28, 0.2, 0.62), accent: rgb(0.96, 0.95, 1) },
    'gst-classic': { primary: rgb(0.06, 0.37, 0.35), accent: rgb(0.94, 0.98, 0.97) },
  }[spec.templateStyle];

  // Top synthetic data banner
  page.drawRectangle({
    x: 0,
    y: height - 26,
    width,
    height: 26,
    color: rgb(0.96, 0.97, 0.98),
  });
  page.drawText(
    'SYNTHETIC TEST DATA - FOR ACADEMIC AND INVOICE VALIDATION TESTING ONLY',
    {
      x: 42,
      y: height - 17,
      size: 7.5,
      font: fontBold,
      color: rgb(0.4, 0.45, 0.55),
    }
  );

  // Header band
  page.drawRectangle({
    x: 42,
    y: height - 110,
    width: width - 84,
    height: 64,
    color: colors.accent,
  });
  page.drawRectangle({
    x: 42,
    y: height - 110,
    width: width - 84,
    height: 3,
    color: colors.primary,
  });

  page.drawText(spec.vendorName, {
    x: 56,
    y: height - 74,
    size: 16,
    font: fontBold,
    color: colors.primary,
  });

  if (spec.vendorAddress) {
    page.drawText(spec.vendorAddress, {
      x: 56,
      y: height - 93,
      size: 9,
      font: fontRegular,
      color: rgb(0.32, 0.36, 0.44),
    });
  }

  page.drawText(
    spec.templateStyle === 'thermal-receipt' ? 'RECEIPT' : 'TAX INVOICE',
    {
      x: width - 165,
      y: height - 76,
      size: 14,
      font: fontBold,
      color: colors.primary,
    }
  );

  // Metadata block
  let y = height - 148;
  page.drawText('BILL TO', {
    x: 42,
    y,
    size: 8.5,
    font: fontBold,
    color: rgb(0.42, 0.47, 0.56),
  });
  page.drawText(spec.billTo, {
    x: 42,
    y: y - 16,
    size: 11,
    font: fontBold,
    color: rgb(0.08, 0.1, 0.15),
  });

  const metaX = 340;
  const metaRows: Array<[string, string]> = [
    ['Invoice Number:', spec.invoiceNumber],
    ['Invoice Date:', spec.invoiceDate],
    ['Due Date:', spec.dueDate ?? 'Not specified'],
    ['Currency:', spec.currency],
  ];
  metaRows.forEach(([k, v], i) => {
    const rowY = y - i * 16;
    page.drawText(k, {
      x: metaX,
      y: rowY,
      size: 9,
      font: fontRegular,
      color: rgb(0.4, 0.45, 0.55),
    });
    page.drawText(v, {
      x: metaX + 95,
      y: rowY,
      size: 9,
      font: fontBold,
      color: rgb(0.1, 0.12, 0.18),
    });
  });

  // Table header
  y = height - 245;
  page.drawRectangle({
    x: 42,
    y: y - 6,
    width: width - 84,
    height: 24,
    color: colors.primary,
  });

  page.drawText('DESCRIPTION', { x: 52, y: y + 2, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('QTY', { x: 335, y: y + 2, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('UNIT PRICE', { x: 390, y: y + 2, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('AMOUNT', { x: 482, y: y + 2, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });

  // Table rows
  y -= 28;
  spec.items.forEach((item, idx) => {
    if (idx % 2 === 1) {
      page.drawRectangle({
        x: 42,
        y: y - 7,
        width: width - 84,
        height: 24,
        color: rgb(0.98, 0.98, 0.99),
      });
    }
    page.drawText(item.description, {
      x: 52,
      y,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.12, 0.15, 0.22),
    });
    page.drawText(String(item.quantity), {
      x: 335,
      y,
      size: 9.5,
      font: fontMono,
      color: rgb(0.12, 0.15, 0.22),
    });
    page.drawText(`${spec.currency} ${fmtNum(item.unitPrice)}`, {
      x: 390,
      y,
      size: 9.5,
      font: fontMono,
      color: rgb(0.12, 0.15, 0.22),
    });
    page.drawText(`${spec.currency} ${fmtNum(item.printedAmount)}`, {
      x: 478,
      y,
      size: 9.5,
      font: fontMono,
      color: rgb(0.12, 0.15, 0.22),
    });
    y -= 26;
  });

  // Divider
  y -= 10;
  page.drawLine({
    start: { x: 42, y },
    end: { x: width - 42, y },
    thickness: 1,
    color: rgb(0.86, 0.89, 0.93),
  });

  // Totals block
  y -= 28;
  const totalsXLabel = 360;
  const totalsXVal = 472;

  const summaryRows: Array<[string, string]> = [];
  if (spec.printedSubtotal !== null) {
    summaryRows.push(['Subtotal', `${spec.currency} ${fmtNum(spec.printedSubtotal)}`]);
  }
  if (spec.tax !== null) {
    summaryRows.push(['Tax / VAT / GST', `${spec.currency} ${fmtNum(spec.tax)}`]);
  }
  if (spec.discount !== null && spec.discount > 0) {
    summaryRows.push(['Discount', `-${spec.currency} ${fmtNum(spec.discount)}`]);
  }
  if (spec.additionalCharges !== null && spec.additionalCharges > 0) {
    summaryRows.push(['Additional Charges', `${spec.currency} ${fmtNum(spec.additionalCharges)}`]);
  }

  summaryRows.forEach(([label, value]) => {
    page.drawText(label, {
      x: totalsXLabel,
      y,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.38, 0.43, 0.52),
    });
    page.drawText(value, {
      x: totalsXVal,
      y,
      size: 9.5,
      font: fontMono,
      color: rgb(0.12, 0.15, 0.22),
    });
    y -= 20;
  });

  y -= 4;
  page.drawRectangle({
    x: totalsXLabel - 10,
    y: y - 8,
    width: width - 42 - (totalsXLabel - 10),
    height: 28,
    color: colors.accent,
  });
  page.drawText('GRAND TOTAL', {
    x: totalsXLabel,
    y: y + 1,
    size: 10.5,
    font: fontBold,
    color: colors.primary,
  });
  page.drawText(`${spec.currency} ${fmtNum(spec.printedTotal)}`, {
    x: totalsXVal,
    y: y + 1,
    size: 10.5,
    font: fontBold,
    color: colors.primary,
  });

  // Footer
  page.drawText(
    `Synthetic Sample ID: ${spec.id.toUpperCase()} | Template: ${spec.templateStyle} | Thank you for your business.`,
    {
      x: 42,
      y: 44,
      size: 8,
      font: fontRegular,
      color: rgb(0.5, 0.55, 0.62),
    }
  );

  return doc.save();
}

export async function ensureSampleInvoicesGenerated(): Promise<SampleInvoiceMeta[]> {
  if (!fs.existsSync(SAMPLE_DIR)) {
    fs.mkdirSync(SAMPLE_DIR, { recursive: true });
  }

  for (const spec of SAMPLE_SPECS) {
    const filePath = path.join(SAMPLE_DIR, spec.filename);
    if (!fs.existsSync(filePath)) {
      const pdfBytes = await renderSamplePdf(spec);
      fs.writeFileSync(filePath, pdfBytes);
    }
  }

  return getSampleInvoicesList();
}

export function getSampleInvoicesList(): SampleInvoiceMeta[] {
  return SAMPLE_SPECS.map(({
    id,
    filename,
    title,
    vendorName,
    templateStyle,
    currency,
    dateFormatSample,
    expectedOutcome,
    scenarioNote,
    totalDisplay,
    isSyntheticSample,
  }) => ({
    id,
    filename,
    title,
    vendorName,
    templateStyle,
    currency,
    dateFormatSample,
    expectedOutcome,
    scenarioNote,
    totalDisplay,
    isSyntheticSample,
  }));
}

export function getSampleById(id: string): SampleInvoiceMeta | null {
  return getSampleInvoicesList().find((s) => s.id === id) ?? null;
}

export function getSampleDemoExtractedData(id: string) {
  const spec = SAMPLE_SPECS.find((s) => s.id === id);
  if (!spec) return null;
  return {
    vendor: {
      name: spec.vendorName,
      address: spec.vendorAddress,
    },
    invoice_number: spec.invoiceNumber,
    invoice_date: spec.invoiceDate,
    due_date: spec.dueDate,
    currency: spec.currency,
    line_items: spec.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      amount: item.printedAmount,
    })),
    subtotal: spec.printedSubtotal,
    tax: spec.tax,
    discount: spec.discount,
    additional_charges: spec.additionalCharges,
    total: spec.printedTotal,
  };
}

export function safeResolveSamplePath(filename: string): string | null {
  if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const resolved = path.resolve(SAMPLE_DIR, filename);
  if (!resolved.startsWith(SAMPLE_DIR + path.sep)) return null;
  return resolved;
}
