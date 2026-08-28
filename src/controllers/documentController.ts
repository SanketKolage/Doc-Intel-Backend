import { Response } from 'express';
import { ObjectId } from 'mongodb';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/AppError';
import { AuthenticatedRequest } from '../middleware/auth';
import {
  uploadDocument,
  listDocuments,
  getDocument,
  deleteDocument,
} from '../services/documentService';
import { openGridFSDownloadStream } from '../services/gridfsService';

export const upload = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  if (!req.file) throw new AppError('No file was uploaded (expected field name "file")', 400);

  const doc = await uploadDocument({
    userId: req.user!.id,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    buffer: req.file.buffer,
  });

  res.status(202).json({
    success: true,
    message: 'File uploaded and queued for processing',
    data: { document: doc },
  });
});

export const list = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const documents = await listDocuments(req.user!.id);
  res.status(200).json({ success: true, data: { documents } });
});

export const getOne = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const doc = await getDocument(req.user!.id, req.params.id);
  res.status(200).json({ success: true, data: { document: doc } });
});

export const remove = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  await deleteDocument(req.user!.id, req.params.id);
  res.status(200).json({ success: true, message: 'Document deleted' });
});

export const download = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const doc = await getDocument(req.user!.id, req.params.id);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${doc.originalName}"`);

  const stream = openGridFSDownloadStream(new ObjectId(doc.gridFsFileId.toString()));
  stream.on('error', () => {
    if (!res.headersSent) throw new AppError('Failed to stream file', 500);
  });
  stream.pipe(res);
});
