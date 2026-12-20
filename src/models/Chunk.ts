import { Schema, model, Document as MongooseDocument, Types } from 'mongoose';

export interface IChunk extends MongooseDocument {
  _id: Types.ObjectId;
  document: Types.ObjectId;
  user: Types.ObjectId;
  chunkIndex: number;
  page?: number;
  ingestRun?: string;
  vectorStored?: boolean;
  text: string;
  pineconeVectorId: string;
  createdAt: Date;
}

const chunkSchema = new Schema<IChunk>(
  {
    document: { type: Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    chunkIndex: { type: Number, required: true },
    page: Number,
    ingestRun: String,
    vectorStored: Boolean,
    text: { type: String, required: true },
    pineconeVectorId: { type: String, required: true, unique: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

chunkSchema.index({ user: 1, text: 'text' });

export const ChunkModel = model<IChunk>('Chunk', chunkSchema);
