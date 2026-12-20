import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { chatLimiter } from '../middleware/rateLimiters';
import { chatStream } from '../controllers/chatController';

const chatSchema = z.object({
  question: z.string().trim().min(1, 'Question is required').max(4000),
  // Omit to auto-create a new conversation. Provide to continue an existing one
  // (server loads prior messages from the DB — client-side history is no longer needed).
  conversationId: z.string().optional(),
  // User-controlled: whether to see which uploaded document(s) an answer drew from.
  mode: z.enum(['chat', 'agent']).default('chat'),
  allowExternalModel: z.boolean().default(false),
  includeSources: z.boolean().optional().default(true),
});

const router = Router();

router.post('/', requireAuth, chatLimiter, validate(chatSchema), chatStream);

export default router;
