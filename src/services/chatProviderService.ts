import { ChatProvider } from './chat/ChatProvider';
import { ClaudeChatProvider } from './chat/ClaudeChatProvider';
import { OpenAIChatProvider } from './chat/OpenAIChatProvider';
import { GeminiChatProvider } from './chat/GeminiChatProvider';
import { OllamaChatProvider } from './chat/OllamaChatProvider';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { env } from '../config/env';

/** Priority order: hosted providers first, local Ollama last as a free/offline fallback. */
const PROVIDER_PRIORITY: ChatProvider[] = [
  new ClaudeChatProvider(),
  new OpenAIChatProvider(),
  new GeminiChatProvider(),
  new OllamaChatProvider(),
];

let activeProvider: ChatProvider | null = null;
let detectionPromise: Promise<ChatProvider> | null = null;

async function detectProvider(): Promise<ChatProvider> {
  if (env.CHAT_PROVIDER_OVERRIDE) {
    const forced = PROVIDER_PRIORITY.find((p) => p.name === env.CHAT_PROVIDER_OVERRIDE);
    if (!forced) {
      throw new AppError(
        `CHAT_PROVIDER_OVERRIDE="${env.CHAT_PROVIDER_OVERRIDE}" does not match any known provider`,
        500
      );
    }
    const ok = await forced.isAvailable();
    if (!ok) {
      throw new AppError(`Forced chat provider "${forced.name}" is not reachable/configured`, 500);
    }
    logger.info(`Chat provider forced via env: ${forced.name}`);
    return forced;
  }

  for (const provider of PROVIDER_PRIORITY) {
    // eslint-disable-next-line no-await-in-loop
    const ok = await provider.isAvailable();
    if (ok) {
      logger.info(`Chat provider auto-detected: ${provider.name}`);
      return provider;
    }
  }

  throw new AppError(
    'No chat LLM provider is available. Set one of ANTHROPIC_API_KEY, OPENAI_API_KEY, ' +
      'GEMINI_API_KEY, or run a local Ollama with a chat model pulled (e.g. "ollama pull llama3.1").',
    500
  );
}

export async function getActiveChatProvider(): Promise<ChatProvider> {
  if (activeProvider) return activeProvider;
  if (!detectionPromise) {
    detectionPromise = detectProvider().then((p) => {
      activeProvider = p;
      return p;
    }).catch((error) => {
      detectionPromise = null;
      throw error;
    });
  }
  return detectionPromise;
}

export function resetChatProviderCache(): void {
  activeProvider = null;
  detectionPromise = null;
}
