import pino from 'pino';
import { env } from '../config/env';

/**
 * Structured JSON logging via pino — plays well with cloud log aggregators
 * (CloudWatch, Render logs, Datadog, etc.) out of the box. Pretty-printed in
 * dev for readability, raw JSON in production.
 *
 * Wrapped with a (message, meta?) call signature to match how the rest of the
 * codebase already calls logger.info/warn/error, while still emitting proper
 * structured objects under the hood.
 */
const base = pino({
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  level: env.isDev ? 'debug' : 'info',
  transport: env.isDev
    ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
    : undefined,
});

function normalizeMeta(meta: unknown): Record<string, unknown> | undefined {
  if (meta === undefined || meta === null) return undefined;
  if (meta instanceof Error) return { err: meta };
  if (typeof meta === 'object') return meta as Record<string, unknown>;
  return { detail: meta };
}

export const logger = {
  info(message: string, meta?: unknown) {
    const m = normalizeMeta(meta);
    m ? base.info(m, message) : base.info(message);
  },
  warn(message: string, meta?: unknown) {
    const m = normalizeMeta(meta);
    m ? base.warn(m, message) : base.warn(message);
  },
  error(message: string, meta?: unknown) {
    const m = normalizeMeta(meta);
    m ? base.error(m, message) : base.error(message);
  },
};

export const pinoInstance = base;
