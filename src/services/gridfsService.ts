import mongoose from 'mongoose';
import { GridFSBucket, ObjectId } from 'mongodb';
import { Readable } from 'stream';

const BUCKET_NAME = 'documentFiles';

function getBucket(): GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection not established yet');
  }
  return new GridFSBucket(db, { bucketName: BUCKET_NAME });
}

export async function storeFileInGridFS(
  buffer: Buffer,
  filename: string,
  metadata: Record<string, unknown>
): Promise<ObjectId> {
  const bucket = getBucket();

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, { metadata });
    Readable.from(buffer)
      .pipe(uploadStream)
      .on('error', reject)
      .on('finish', () => resolve(uploadStream.id as ObjectId));
  });
}

export async function readFileFromGridFS(fileId: ObjectId): Promise<Buffer> {
  const bucket = getBucket();
  const chunks: Buffer[] = [];

  return new Promise((resolve, reject) => {
    bucket
      .openDownloadStream(fileId)
      .on('data', (chunk) => chunks.push(chunk))
      .on('error', reject)
      .on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export function openGridFSDownloadStream(fileId: ObjectId) {
  return getBucket().openDownloadStream(fileId);
}

export async function deleteFileFromGridFS(fileId: ObjectId): Promise<void> {
  const bucket = getBucket();
  try {
    await bucket.delete(fileId);
  } catch (err) {
    // If the file was already gone, treat as success rather than failing the whole delete flow.
    if (!(err instanceof Error) || !err.message.includes('File not found')) {
      throw err;
    }
  }
}
