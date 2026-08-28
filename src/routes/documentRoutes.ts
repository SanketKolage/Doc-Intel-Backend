import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/auth';
import { uploadSingleDocument } from '../middleware/upload';
import { apiLimiter } from '../middleware/rateLimiters';
import { upload, list, getOne, remove, download } from '../controllers/documentController';

const router = Router();

router.use(requireAuth);
router.use(apiLimiter);

// Wrap multer so its errors (file too large, unsupported type) flow into the
// standard error handler instead of crashing with an unhandled multer error.
function handleUpload(req: Request, res: Response, next: NextFunction) {
  uploadSingleDocument(req, res, (err: unknown) => {
    if (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      res.status(400).json({ success: false, message });
      return;
    }
    next();
  });
}

router.post('/', handleUpload, upload);
router.get('/', list);
router.get('/:id', getOne);
router.get('/:id/download', download);
router.delete('/:id', remove);

export default router;
