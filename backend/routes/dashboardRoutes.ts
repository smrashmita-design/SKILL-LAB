import { Router } from 'express';
import {
  extractSampleInvoice,
  getDashboardStats,
  getSystemStatus,
  listSampleInvoices,
  loadSampleDemoInvoice,
  serveSampleFile,
  serveUploadedFile,
} from '../controllers/invoiceController.ts';

const router = Router();

router.get('/dashboard/stats', getDashboardStats);
router.get('/samples', listSampleInvoices);
router.get('/samples/:id/file', serveSampleFile);
router.post('/samples/:id/extract', extractSampleInvoice);
router.post('/samples/:id/demo', loadSampleDemoInvoice);
router.get('/files/:storageKey', serveUploadedFile);
router.get('/system/status', getSystemStatus);

export default router;
