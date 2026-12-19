import { Schema, model, Document as MongooseDocument, Types } from 'mongoose';

export interface IMessageSource {
  documentName: string;
  documentId: string;
  chunkIndex: number;
  page?: number;
  relevanceScore: number;
  excerpt: string;
}

export interface IMessage extends MongooseDocument {
  _id: Types.ObjectId;
  conversation: Types.ObjectId;
  user: Types.ObjectId;
  role: 'user' | 'assistant';
  content: string;
  sources?: IMessageSource[];
  agentTrace?: string[];
  evidenceConfidence?: 'high' | 'medium' | 'low' | 'none';
  createdAt: Date;
}

const sourceSchema = new Schema<IMessageSource>(
  {
    documentName: String,
    documentId: String,
    chunkIndex: Number,
    page: Number,
    relevanceScore: Number,
    excerpt: String,
  },
  { _id: false }
);

const messageSchema = new Schema<IMessage>(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    sources: { type: [sourceSchema], default: undefined },
    agentTrace: { type: [String], default: undefined },
    evidenceConfidence: { type: String, enum: ['high', 'medium', 'low', 'none'] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const MessageModel = model<IMessage>('Message', messageSchema);
