import { Schema, model, Document as MongooseDocument, Types } from 'mongoose';

export interface IConversation extends MongooseDocument {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, default: 'New conversation', trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

export const ConversationModel = model<IConversation>('Conversation', conversationSchema);
