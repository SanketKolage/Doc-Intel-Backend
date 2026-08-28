import { Router, Response } from 'express';
import { z } from 'zod';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { chatLimiter } from '../middleware/rateLimiters';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { draftMessages, adviseOnTiming } from '../services/communicationService';

const draftSchema = z.object({
  context: z.string().trim().min(1).max(4000),
  channel: z.enum(['email', 'whatsapp', 'sms', 'face_to_face_script', 'phone_script']),
  tones: z.array(z.enum(['friendly', 'formal', 'assertive', 'empathetic'])).min(1).max(4),
});

const timingSchema = z.object({
  context: z.string().trim().min(1).max(4000),
});

const router = Router();
router.use(requireAuth, chatLimiter); // these hit the LLM, same cost profile as chat

router.post(
  '/draft',
  validate(draftSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { context, channel, tones } = req.body;
    const drafts = await draftMessages(context, channel, tones);
    res.status(200).json({ success: true, data: { drafts } });
  })
);

router.post(
  '/timing',
  validate(timingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const advice = await adviseOnTiming(req.body.context);
    res.status(200).json({ success: true, data: { advice } });
  })
);

export default router;
