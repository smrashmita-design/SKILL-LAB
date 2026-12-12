import cors from 'cors';
import express from 'express';
import dashboardRoutes from './routes/dashboardRoutes.ts';
import invoiceRoutes from './routes/invoiceRoutes.ts';

export function createBackendApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(cors());
  app.use(express.json({ limit: '4mb' }));
  app.use(express.text({ type: ['text/plain', 'text/*'], limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'invoiceiq-api' });
  });

  app.use('/api/invoices', invoiceRoutes);
  app.use('/api', dashboardRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
