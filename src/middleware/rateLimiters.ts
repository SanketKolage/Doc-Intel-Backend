import rateLimit from 'express-rate-limit';

/** General-purpose limiter for authenticated API routes (documents, search, chat). */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please slow down.' },
});

/** Tighter limiter specifically for chat, since LLM calls are the most expensive requests. */
export const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many chat requests, please slow down.' },
});
