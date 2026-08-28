import OpenAI from 'openai';
import { ChatProvider, ChatMessage } from './ChatProvider';
import { env } from '../../config/env';

export class OpenAIChatProvider implements ChatProvider {
  readonly name = 'openai';
  private client: OpenAI | null = null;

  private getClient(): OpenAI {
    if (!this.client) {
      this.client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    }
    return this.client;
  }

  async isAvailable(): Promise<boolean> {
    if (!env.OPENAI_API_KEY) return false;
    try {
      await this.getClient().chat.completions.create({
        model: env.OPENAI_CHAT_MODEL,
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ping' }],
      });
      return true;
    } catch {
      return false;
    }
  }

  async *generateStream(systemPrompt: string, messages: ChatMessage[]): AsyncGenerator<string> {
    const stream = await this.getClient().chat.completions.create({
      model: env.OPENAI_CHAT_MODEL,
      max_tokens: 2000,
      stream: true,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield delta;
    }
  }
}
