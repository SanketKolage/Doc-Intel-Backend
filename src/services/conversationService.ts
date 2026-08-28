import { ConversationModel, IConversation } from '../models/Conversation';
import { MessageModel, IMessage } from '../models/Message';
import { AppError } from '../utils/AppError';

export async function createConversation(userId: string, title = 'New conversation'): Promise<IConversation> {
  return ConversationModel.create({ user: userId, title });
}

export async function listConversations(userId: string): Promise<IConversation[]> {
  return ConversationModel.find({ user: userId }).sort({ updatedAt: -1 });
}

export async function getConversation(userId: string, conversationId: string): Promise<IConversation> {
  const convo = await ConversationModel.findOne({ _id: conversationId, user: userId });
  if (!convo) throw new AppError('Conversation not found', 404);
  return convo;
}

export async function getMessages(userId: string, conversationId: string): Promise<IMessage[]> {
  await getConversation(userId, conversationId); // ownership check
  return MessageModel.find({ conversation: conversationId }).sort({ createdAt: 1 });
}

export async function deleteConversation(userId: string, conversationId: string): Promise<void> {
  const convo = await getConversation(userId, conversationId);
  await MessageModel.deleteMany({ conversation: convo._id });
  await convo.deleteOne();
}

export async function touchConversation(conversationId: string): Promise<void> {
  await ConversationModel.updateOne({ _id: conversationId }, { $set: { updatedAt: new Date() } });
}

/** Derives a short title from the first user message, used when auto-creating a conversation. */
export function deriveTitle(firstMessage: string): string {
  const trimmed = firstMessage.trim().replace(/\s+/g, ' ');
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed || 'New conversation';
}
