import { askAgent } from '../services/agentService';
import { Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { AuthenticatedRequest } from '../middleware/auth';
import { streamRagAnswer, RagSource, EvidenceConfidence } from '../services/ragService';
import { logger } from '../utils/logger';
import { ConversationModel } from '../models/Conversation';
import { MessageModel } from '../models/Message';
import { createConversation, deriveTitle, touchConversation } from '../services/conversationService';
import { ChatMessage } from '../services/chat/ChatProvider';

function sendEvent(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

const HISTORY_LIMIT = 20; // most recent messages loaded as context

export const chatStream = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { question, includeSources, mode } = req.body;
  let { conversationId } = req.body as { conversationId?: string };

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  // Keep the SSE stream alive while a free Render agent wakes up.
  const heartbeat = setInterval(() => { if (!res.destroyed && !res.writableEnded) res.write(': keepalive\n\n'); }, 15000);
  res.once('close', () => clearInterval(heartbeat));

  try {
    // Resolve or create the conversation this message belongs to.
    let history: ChatMessage[] = [];
    if (conversationId) {
      const convo = await ConversationModel.findOne({ _id: conversationId, user: userId });
      if (!convo) throw new Error('Conversation not found');
      const priorMessages = await MessageModel.find({ conversation: convo._id, user: userId })
        .sort({ createdAt: -1 })
        .limit(HISTORY_LIMIT);
      history = priorMessages.reverse().map((m) => ({ role: m.role, content: m.content }));
    } else {
      const convo = await createConversation(userId, deriveTitle(question));
      conversationId = convo._id.toString();
    }

    sendEvent(res, 'meta', { conversationId });

    // Persist the user's message immediately.
    await MessageModel.create({ conversation: conversationId, user: userId, role: 'user', content: question });

    let fullAnswer = '';
    let capturedSources: RagSource[] | undefined;
    let capturedConfidence: EvidenceConfidence | undefined;
    let agentTrace: string[] | undefined;

    if (mode === 'agent') {
      const previousQuestion = [...history].reverse().find(m => m.role === 'user')?.content.slice(0, 4000) || '';
      const result = await askAgent(userId, question, previousQuestion, req.body.allowExternalModel === true);
      capturedSources = result.sources;
      agentTrace = result.trace;
      fullAnswer = result.answer;
      sendEvent(res, 'sources', { sources: capturedSources, evidenceConfidence: 'none', agentTrace });
      sendEvent(res, 'chunk', { text: fullAnswer });
    } else for await (const event of streamRagAnswer(userId, question, history, includeSources)) {
      if (event.type === 'sources') {
        capturedSources = event.sources;
        capturedConfidence = event.evidenceConfidence;
        sendEvent(res, 'sources', { sources: event.sources, evidenceConfidence: event.evidenceConfidence });
      } else {
        fullAnswer += event.text;
        sendEvent(res, 'chunk', { text: event.text });
      }
    }

    await MessageModel.create({
      conversation: conversationId,
      user: userId,
      role: 'assistant',
      content: fullAnswer,
      sources: capturedSources,
      evidenceConfidence: capturedConfidence,
      agentTrace,
    });
    await touchConversation(conversationId);

    sendEvent(res, 'done', { conversationId });
  } catch (err) {
    logger.error('Chat stream failed', err);
    sendEvent(res, 'error', {
      message: 'Chat generation failed. Check service configuration or try again.',
    });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
});
