import { User } from '../models/User';
import { DocumentModel } from '../models/Document';
import { ConversationModel } from '../models/Conversation';
import { MessageModel } from '../models/Message';
import { DecisionModel } from '../models/Decision';
import { AppError } from '../utils/AppError';

export async function listAllUsers(page = 1, limit = 25) {
  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    User.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(),
  ]);
  return { users, total, page, limit };
}

export async function setUserRole(userId: string, role: 'user' | 'admin') {
  const user = await User.findById(userId);
  if (!user) throw new AppError('User not found', 404);
  user.role = role;
  await user.save();
  return user;
}

export async function deleteUserCascade(userId: string): Promise<void> {
  const user = await User.findById(userId);
  if (!user) throw new AppError('User not found', 404);

  // Best-effort cascade of app data; document/vector cleanup for admin-deleted
  // users is intentionally left to a background job in a real deployment since
  // it involves external Pinecone/GridFS calls per document.
  await Promise.all([
    ConversationModel.deleteMany({ user: userId }),
    MessageModel.deleteMany({ user: userId }),
    DecisionModel.deleteMany({ user: userId }),
  ]);
  await user.deleteOne();
}

export async function listAllDocuments(page = 1, limit = 25) {
  const skip = (page - 1) * limit;
  const [documents, total] = await Promise.all([
    DocumentModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'name email'),
    DocumentModel.countDocuments(),
  ]);
  return { documents, total, page, limit };
}

export async function getAnalytics() {
  const [totalUsers, totalDocuments, totalConversations, totalMessages, totalDecisions, documentsByStatus] =
    await Promise.all([
      User.countDocuments(),
      DocumentModel.countDocuments(),
      ConversationModel.countDocuments(),
      MessageModel.countDocuments(),
      DecisionModel.countDocuments(),
      DocumentModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

  return {
    totalUsers,
    totalDocuments,
    totalConversations,
    totalMessages,
    totalDecisions,
    documentsByStatus: Object.fromEntries(documentsByStatus.map((d) => [d._id, d.count])),
  };
}
