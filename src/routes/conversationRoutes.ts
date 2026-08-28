import { Router } from 'express';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';
import { apiLimiter } from '../middleware/rateLimiters';
import { asyncHandler } from '../utils/asyncHandler';
import { Response } from 'express';
import {
  listConversations,
  getConversation,
  getMessages,
  deleteConversation,
} from '../services/conversationService';

const router = Router();
router.use(requireAuth, apiLimiter);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const conversations = await listConversations(req.user!.id);
    res.status(200).json({ success: true, data: { conversations } });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const conversation = await getConversation(req.user!.id, req.params.id);
    const messages = await getMessages(req.user!.id, req.params.id);
    res.status(200).json({ success: true, data: { conversation, messages } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteConversation(req.user!.id, req.params.id);
    res.status(200).json({ success: true, message: 'Conversation deleted' });
  })
);

export default router;
