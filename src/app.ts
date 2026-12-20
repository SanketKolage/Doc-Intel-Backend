import express, { Application } from 'express';
import path from 'node:path';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { pinoInstance } from './utils/logger';
import { notFoundHandler, errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/authRoutes';
import documentRoutes from './routes/documentRoutes';
import searchRoutes from './routes/searchRoutes';
import chatRoutes from './routes/chatRoutes';
import conversationRoutes from './routes/conversationRoutes';
import decisionRoutes from './routes/decisionRoutes';
import communicationRoutes from './routes/communicationRoutes';
import adminRoutes from './routes/adminRoutes';

export function createApp(): Application {
  const app = express();
  // Render is the sole ingress proxy; avoid trusting arbitrary client-supplied chains.
  if (process.env.RENDER === "true") app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Structured request logging (JSON in prod, pretty in dev) — cloud-log-aggregator friendly.
  app.use(pinoHttp({ logger: pinoInstance, autoLogging: { ignore: (req) => req.url === '/api/health' } }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ success: true, message: 'DocIntel API is healthy', timestamp: new Date().toISOString() });
  });

  // Operational readiness is separate from liveness, and never exposes credentials.
  app.get('/api/ready', (_req, res) => {
    const database = mongoose.connection.readyState === 1;
    const agent = Boolean(process.env.AGENT_URL && (process.env.AGENT_SECRET || '').length >= 32);
    res.status(database && agent ? 200 : 503).json({ ready: database && agent, database, agent,
      localVector: process.env.AGENT_ENABLE_LOCAL_VECTOR === 'true' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/decisions', decisionRoutes);
  app.use('/api/communication', communicationRoutes);
  app.use('/api/admin', adminRoutes);

  // Optional same-origin SPA deployment. Unknown API paths must remain JSON 404s.
  const webRoot = process.env.WEB_DIST_DIR;
  if (webRoot) {
    const root = path.resolve(webRoot);
    app.use(express.static(root, { index: false }));
    app.get('*', (req, res, next) => {
      if (/^\/api(?:\/|$)/i.test(req.path) || !req.accepts('html') || path.extname(req.path)) return next();
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(root, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
