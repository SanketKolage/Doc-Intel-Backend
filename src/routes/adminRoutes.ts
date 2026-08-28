import { Router, Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  listAllUsers,
  setUserRole,
  deleteUserCascade,
  listAllDocuments,
  getAnalytics,
} from '../services/adminService';

const roleSchema = z.object({ role: z.enum(['user', 'admin']) });

const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get(
  '/users',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const page = parseInt(String(req.query.page ?? '1'), 10);
    const result = await listAllUsers(page);
    res.status(200).json({ success: true, data: result });
  })
);

router.patch(
  '/users/:id/role',
  validate(roleSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const user = await setUserRole(req.params.id, req.body.role);
    res.status(200).json({ success: true, data: { user } });
  })
);

router.delete(
  '/users/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteUserCascade(req.params.id);
    res.status(200).json({ success: true, message: 'User and associated data deleted' });
  })
);

router.get(
  '/documents',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const page = parseInt(String(req.query.page ?? '1'), 10);
    const result = await listAllDocuments(page);
    res.status(200).json({ success: true, data: result });
  })
);

router.get(
  '/analytics',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const analytics = await getAnalytics();
    res.status(200).json({ success: true, data: { analytics } });
  })
);

export default router;
