import { ChatProvider, ChatMessage } from './ChatProvider';
import { env } from '../../config/env';

interface OllamaChatChunk {
  message?: { content?: string };
  done: boolean;
}

export class OllamaChatProvider implements ChatProvider {
  readonly name = 'ollama-local';

  private get baseUrl(): string {
    return env.OLLAMA_BASE_URL;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { method: 'GET' });
      if (!res.ok) return false;
      const json = (await res.json()) as { models?: Array<{ name: string }> };
      return !!json.models?.some((m) => m.name.startsWith(env.OLLAMA_CHAT_MODEL));
    } catch {
      return false;
    }
  }

  async *generateStream(systemPrompt: string, messages: ChatMessage[]): AsyncGenerator<string> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.OLLAMA_CHAT_MODEL,
        stream: true,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`Ollama chat request failed: ${res.status} ${await res.text()}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Ollama streams newline-delimited JSON objects, not SSE.
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        const parsed = JSON.parse(line) as OllamaChatChunk;
        if (parsed.message?.content) yield parsed.message.content;
      }
    }
  }
}
