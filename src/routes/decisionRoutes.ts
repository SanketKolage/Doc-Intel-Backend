import { Router, Response } from 'express';
import { z } from 'zod';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { apiLimiter } from '../middleware/rateLimiters';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  createDecision,
  listDecisions,
  getDecision,
  updateDecision,
  deleteDecision,
} from '../services/decisionService';

const createSchema = z.object({
  problem: z.string().trim().min(1).max(2000),
  advice: z.string().trim().min(1).max(4000),
  conversationId: z.string().optional(),
});

const updateSchema = z.object({
  userAction: z.string().trim().max(2000).optional(),
  outcome: z.string().trim().max(2000).optional(),
  lessonsLearned: z.string().trim().max(2000).optional(),
  status: z.enum(['open', 'resolved']).optional(),
});

const router = Router();
router.use(requireAuth, apiLimiter);

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const decision = await createDecision({ userId: req.user!.id, ...req.body });
    res.status(201).json({ success: true, data: { decision } });
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const status = req.query.status as 'open' | 'resolved' | undefined;
    const decisions = await listDecisions(req.user!.id, status);
    res.status(200).json({ success: true, data: { decisions } });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const decision = await getDecision(req.user!.id, req.params.id);
    res.status(200).json({ success: true, data: { decision } });
  })
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const decision = await updateDecision(req.user!.id, req.params.id, req.body);
    res.status(200).json({ success: true, data: { decision } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteDecision(req.user!.id, req.params.id);
    res.status(200).json({ success: true, message: 'Decision deleted' });
  })
);

export default router;
