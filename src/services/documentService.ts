import { v4 as uuidv4 } from 'uuid';
import { ObjectId } from 'mongodb';
import { DocumentModel, IDocument } from '../models/Document';
import { ChunkModel } from '../models/Chunk';
import { storeFileInGridFS, deleteFileFromGridFS } from './gridfsService';
import { extractText, isSupportedMimeType } from './textExtractionService';
import { chunkText } from './chunkingService';
import { embedTexts } from './embeddingService';
import { ensurePineconeIndex, getPineconeIndex } from '../config/pinecone';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

interface UploadInput {
  userId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}

export async function uploadDocument(input: UploadInput): Promise<IDocument> {
  if (!isSupportedMimeType(input.mimeType)) {
    throw new AppError(`Unsupported file type: ${input.mimeType}`, 415);
  }

  const gridFsFileId = await storeFileInGridFS(input.buffer, input.originalName, {
    userId: input.userId,
    mimeType: input.mimeType,
  });

  const doc = await DocumentModel.create({
    user: input.userId,
    originalName: input.originalName,
    mimeType: input.mimeType,
    sizeBytes: input.buffer.length,
    gridFsFileId,
    status: 'pending',
  });

  // Process asynchronously so the upload request returns immediately; the client
  // polls GET /api/documents/:id (or lists documents) to see status flip to "completed".
  processDocument(doc._id.toString(), input.buffer).catch((err) => {
    logger.error(`Background processing failed for document ${doc._id}`, err);
  });

  return doc;
}

async function processDocument(documentId: string, buffer: Buffer): Promise<void> {
  const doc = await DocumentModel.findById(documentId);
  if (!doc) return;

  try {
    doc.status = 'processing';
    await doc.save();

    const rawText = await extractText(buffer, doc.mimeType);
    if (!rawText || rawText.trim().length === 0) {
      throw new AppError('No extractable text found in this file', 422);
    }

    const chunks = chunkText(rawText);
    if (chunks.length === 0) {
      throw new AppError('Document produced no chunks after processing', 422);
    }

    const lexicalOnly = process.env.AGENT_LEXICAL_ONLY_INGEST === 'true';
    const { vectors, provider, dimension } = lexicalOnly
      ? { vectors: [], provider: 'lexical-only', dimension: 0 }
      : await embedTexts(chunks.map((c) => c.text));
    const vectorIds = chunks.map(() => uuidv4());
    if (!lexicalOnly) {
      await ensurePineconeIndex(dimension);
      const index = getPineconeIndex();
      await index.namespace(doc.user.toString()).upsert({
      records: chunks.map((chunk, i) => ({
        id: vectorIds[i],
        values: vectors[i],
        metadata: {
          documentId: doc._id.toString(),
          chunkIndex: chunk.index,
          originalName: doc.originalName,
        },
      })),
      });
    }

    await ChunkModel.insertMany(
      chunks.map((chunk, i) => ({
        document: doc._id,
        user: doc.user,
        chunkIndex: chunk.index,
        text: chunk.text,
        pineconeVectorId: vectorIds[i],
      }))
    );

    doc.status = 'completed';
    doc.chunkCount = chunks.length;
    doc.embeddingProvider = provider;
    doc.embeddingDimension = dimension;
    doc.errorMessage = undefined;
    await doc.save();

    logger.info(`Document ${documentId} processed: ${chunks.length} chunks via ${provider}`);
  } catch (err) {
    doc.status = 'failed';
    doc.errorMessage = err instanceof Error ? err.message : 'Unknown processing error';
    await doc.save();
  }
}

export async function listDocuments(userId: string): Promise<IDocument[]> {
  return DocumentModel.find({ user: userId }).sort({ createdAt: -1 });
}

export async function getDocument(userId: string, documentId: string): Promise<IDocument> {
  const doc = await DocumentModel.findOne({ _id: documentId, user: userId });
  if (!doc) throw new AppError('Document not found', 404);
  return doc;
}

export async function deleteDocument(userId: string, documentId: string): Promise<void> {
  const doc = await DocumentModel.findOne({ _id: documentId, user: userId });
  if (!doc) throw new AppError('Document not found', 404);

  const chunks = await ChunkModel.find({ user: userId, document: doc._id }, { pineconeVectorId: 1 });
  if (chunks.length > 0) {
    if (doc.embeddingProvider !== 'lexical-only') {
      const index = getPineconeIndex();
      await index.namespace(userId).deleteMany({ ids: chunks.map((c) => c.pineconeVectorId) });
    }
    await ChunkModel.deleteMany({ user: userId, document: doc._id });
  }

  await deleteFileFromGridFS(new ObjectId(doc.gridFsFileId.toString()));
  await doc.deleteOne();
}
