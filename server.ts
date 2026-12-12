import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createBackendApp } from './backend/app.ts';
import { connectDatabase } from './backend/config/db.ts';
import { ensureUploadsDir } from './backend/middleware/upload.ts';
import { ensureSampleInvoicesGenerated } from './backend/services/sampleGenerator.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  ensureUploadsDir();
  await connectDatabase();
  await ensureSampleInvoicesGenerated();

  const app = createBackendApp();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[InvoiceIQ] Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[InvoiceIQ] Fatal startup error:', err);
  process.exit(1);
});
