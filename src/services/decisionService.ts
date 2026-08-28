import { DecisionModel, IDecision, DecisionStatus } from '../models/Decision';
import { AppError } from '../utils/AppError';

interface CreateDecisionInput {
  userId: string;
  conversationId?: string;
  problem: string;
  advice: string;
}

export async function createDecision(input: CreateDecisionInput): Promise<IDecision> {
  return DecisionModel.create({
    user: input.userId,
    conversation: input.conversationId,
    problem: input.problem,
    advice: input.advice,
  });
}

export async function listDecisions(userId: string, status?: DecisionStatus): Promise<IDecision[]> {
  const filter: Record<string, unknown> = { user: userId };
  if (status) filter.status = status;
  return DecisionModel.find(filter).sort({ createdAt: -1 });
}

export async function getDecision(userId: string, decisionId: string): Promise<IDecision> {
  const decision = await DecisionModel.findOne({ _id: decisionId, user: userId });
  if (!decision) throw new AppError('Decision not found', 404);
  return decision;
}

interface UpdateDecisionInput {
  userAction?: string;
  outcome?: string;
  lessonsLearned?: string;
  status?: DecisionStatus;
}

export async function updateDecision(
  userId: string,
  decisionId: string,
  updates: UpdateDecisionInput
): Promise<IDecision> {
  const decision = await getDecision(userId, decisionId);
  Object.assign(decision, updates);
  await decision.save();
  return decision;
}

export async function deleteDecision(userId: string, decisionId: string): Promise<void> {
  const decision = await getDecision(userId, decisionId);
  await decision.deleteOne();
}
