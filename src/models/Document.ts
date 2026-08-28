import { Schema, model, Document as MongooseDocument, Types } from 'mongoose';

export type DocumentStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface IDocument extends MongooseDocument {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  gridFsFileId: Types.ObjectId;
  status: DocumentStatus;
  errorMessage?: string;
  chunkCount: number;
  embeddingProvider?: string;
  embeddingDimension?: number;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    gridFsFileId: { type: Schema.Types.ObjectId, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
      index: true,
    },
    errorMessage: { type: String },
    chunkCount: { type: Number, default: 0 },
    embeddingProvider: { type: String },
    embeddingDimension: { type: Number },
  },
  { timestamps: true }
);

export const DocumentModel = model<IDocument>('Document', documentSchema);
