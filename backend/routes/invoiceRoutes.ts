import { Router } from 'express';
import {
  deleteInvoice,
  demoExtractInvoice,
  exportInvoicesCsv,
  extractInvoiceFromText,
  extractInvoiceFromUpload,
  getInvoiceById,
  listInvoices,
  revalidateInvoice,
  updateInvoice,
  uploadInvoiceFile,
} from '../controllers/invoiceController.ts';
import { handleInvoiceUpload } from '../middleware/upload.ts';

const router = Router();

router.post('/upload', handleInvoiceUpload, uploadInvoiceFile);
router.post('/extract', handleInvoiceUpload, extractInvoiceFromUpload);
router.post('/text-extract', extractInvoiceFromText);
router.post('/demo-extract', handleInvoiceUpload, demoExtractInvoice);
router.get('/export/csv', exportInvoicesCsv);
router.get('/', listInvoices);
router.get('/:id', getInvoiceById);
router.put('/:id', updateInvoice);
router.delete('/:id', deleteInvoice);
router.post('/:id/revalidate', revalidateInvoice);

export default router;
