import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { env } from '../config/env';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ success: false, message: `Route not found: ${req.originalUrl}` });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      details: err.details,
    });
  }

  // Mongoose duplicate key error
  if ((err as { code?: number }).code === 11000) {
    return res.status(409).json({ success: false, message: 'A record with these details already exists' });
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    return res.status(422).json({ success: false, message: err.message });
  }

  logger.error('Unhandled error', err);

  return res.status(500).json({
    success: false,
    message: 'Internal server error',
    ...(env.isDev ? { stack: err.stack } : {}),
  });
}
