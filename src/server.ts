import { createApp } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';
import { startDocumentWorker } from './services/documentService';
import { logger } from './utils/logger';

async function bootstrap() {
  await connectDB();

  const stopWorker = startDocumentWorker();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(`DocIntel API listening on port ${env.PORT} [${env.NODE_ENV}]`);
  });

  const shutdown = (signal: string) => {
    logger.info(`${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await stopWorker();
      logger.info('HTTP server closed.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
