import { getActiveChatProvider } from './chatProviderService';
import { AppError } from '../utils/AppError';

export type MessageChannel = 'email' | 'whatsapp' | 'sms' | 'face_to_face_script' | 'phone_script';
export type MessageTone = 'friendly' | 'formal' | 'assertive' | 'empathetic';

export interface DraftVariant {
  tone: MessageTone;
  subject?: string; // only meaningful for email
  body: string;
}

async function collectFullResponse(systemPrompt: string, userPrompt: string): Promise<string> {
  const provider = await getActiveChatProvider();
  let full = '';
  for await (const chunk of provider.generateStream(systemPrompt, [{ role: 'user', content: userPrompt }])) {
    full += chunk;
  }
  return full;
}

function parseJsonResponse<T>(raw: string): T {
  // Models sometimes wrap JSON in markdown fences despite instructions — strip if present.
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new AppError('The AI response could not be parsed as structured output. Please try again.', 502);
  }
}

export async function draftMessages(
  context: string,
  channel: MessageChannel,
  tones: MessageTone[]
): Promise<DraftVariant[]> {
  const systemPrompt =
    'You are a communication coach. Given a real-life situation, draft the requested message ' +
    `for the "${channel}" channel, once for each requested tone. Respond with ONLY a JSON array, ` +
    'no markdown fences, no commentary, in this exact shape: ' +
    '[{"tone": "friendly", "subject": "optional, only for email", "body": "the message text"}, ...]. ' +
    'Keep each message realistic in length for its channel (SMS/WhatsApp short, email/scripts longer).';

  const userPrompt = `Situation: ${context}\n\nTones needed: ${tones.join(', ')}`;

  const raw = await collectFullResponse(systemPrompt, userPrompt);
  return parseJsonResponse<DraftVariant[]>(raw);
}

export interface TimingAdvice {
  recommendedChannel: string;
  recommendedTiming: string;
  reasoning: string;
  shouldWaitOrActNow: 'wait' | 'act_now';
}

export async function adviseOnTiming(context: string): Promise<TimingAdvice> {
  const systemPrompt =
    'You are a timing/communication advisor. Given a real-life situation, recommend the best ' +
    'channel (text, call, email, or in-person meeting), the best timing (day/time of day, or ' +
    '"now"), and briefly explain why (consider urgency, emotional state, relationship, business ' +
    'hours, and likely response). Respond with ONLY JSON, no markdown fences, in this exact shape: ' +
    '{"recommendedChannel": "...", "recommendedTiming": "...", "reasoning": "...", ' +
    '"shouldWaitOrActNow": "wait" | "act_now"}.';

  const raw = await collectFullResponse(systemPrompt, context);
  return parseJsonResponse<TimingAdvice>(raw);
}
