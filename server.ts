import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './server/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();

  // Parse incoming JSON request bodies
  app.use(express.json());

  // Mount all REST API endpoints under /api
  app.use('/api', apiRouter);

  // Return clean JSON 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Global error handler
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('Server error:', err.message);
      res.status(500).json({
        error: 'An unexpected server error occurred. Please try again.',
      });
    }
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartMed AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
