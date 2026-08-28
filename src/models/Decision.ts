import { Schema, model, Document as MongooseDocument, Types } from 'mongoose';

export type DecisionStatus = 'open' | 'resolved';

export interface IDecision extends MongooseDocument {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  conversation?: Types.ObjectId;
  problem: string;
  advice: string;
  userAction?: string;
  outcome?: string;
  lessonsLearned?: string;
  status: DecisionStatus;
  createdAt: Date;
  updatedAt: Date;
}

const decisionSchema = new Schema<IDecision>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    problem: { type: String, required: true, maxlength: 2000 },
    advice: { type: String, required: true, maxlength: 4000 },
    userAction: { type: String, maxlength: 2000 },
    outcome: { type: String, maxlength: 2000 },
    lessonsLearned: { type: String, maxlength: 2000 },
    status: { type: String, enum: ['open', 'resolved'], default: 'open', index: true },
  },
  { timestamps: true }
);

export const DecisionModel = model<IDecision>('Decision', decisionSchema);
