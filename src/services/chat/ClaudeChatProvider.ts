import Anthropic from '@anthropic-ai/sdk';
import { ChatProvider, ChatMessage } from './ChatProvider';
import { env } from '../../config/env';

export class ClaudeChatProvider implements ChatProvider {
  readonly name = 'claude';
  private client: Anthropic | null = null;

  private getClient(): Anthropic {
    if (!this.client) {
      this.client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    }
    return this.client;
  }

  async isAvailable(): Promise<boolean> {
    if (!env.ANTHROPIC_API_KEY) return false;
    try {
      // Cheapest possible real call to confirm the key works.
      await this.getClient().messages.create({
        model: env.CLAUDE_MODEL,
        max_tokens: 1,
        messages: [{ role: 'user', content: 'ping' }],
      });
      return true;
    } catch {
      return false;
    }
  }

  async *generateStream(systemPrompt: string, messages: ChatMessage[]): AsyncGenerator<string> {
    const stream = this.getClient().messages.stream({
      model: env.CLAUDE_MODEL,
      max_tokens: 2000,
      system: systemPrompt,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield event.delta.text;
      }
    }
  }
}
