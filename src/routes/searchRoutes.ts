import { Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { apiLimiter } from '../middleware/rateLimiters';
import { searchDocuments } from '../services/searchService';

const searchSchema = z.object({
  query: z.string().trim().min(1, 'Query is required').max(2000),
  topK: z.number().int().min(1).max(20).optional().default(5),
});

const router = Router();

router.post(
  '/',
  requireAuth,
  apiLimiter,
  validate(searchSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { query, topK } = req.body;
    const results = await searchDocuments(req.user!.id, query, topK);
    res.status(200).json({ success: true, data: { results } });
  })
);

export default router;
