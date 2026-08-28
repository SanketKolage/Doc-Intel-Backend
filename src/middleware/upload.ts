import multer from 'multer';
import { env } from '../config/env';
import { isSupportedMimeType } from '../services/textExtractionService';

const storage = multer.memoryStorage();

export const uploadSingleDocument = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!isSupportedMimeType(file.mimetype)) {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
}).single('file');
