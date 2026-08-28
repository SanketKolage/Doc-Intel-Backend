import { GoogleGenerativeAI } from '@google/generative-ai';
import { ChatProvider, ChatMessage } from './ChatProvider';
import { env } from '../../config/env';

export class GeminiChatProvider implements ChatProvider {
  readonly name = 'gemini';
  private client: GoogleGenerativeAI | null = null;

  private getClient(): GoogleGenerativeAI {
    if (!this.client) {
      this.client = new GoogleGenerativeAI(env.GEMINI_API_KEY);
    }
    return this.client;
  }

  async isAvailable(): Promise<boolean> {
    if (!env.GEMINI_API_KEY) return false;
    try {
      const model = this.getClient().getGenerativeModel({ model: env.GEMINI_CHAT_MODEL });
      await model.generateContent('ping');
      return true;
    } catch {
      return false;
    }
  }

  async *generateStream(systemPrompt: string, messages: ChatMessage[]): AsyncGenerator<string> {
    const model = this.getClient().getGenerativeModel({
      model: env.GEMINI_CHAT_MODEL,
      systemInstruction: systemPrompt,
    });

    // Gemini expects roles 'user' | 'model'; map our 'assistant' -> 'model'.
    const history = messages.slice(0, -1).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    const lastMessage = messages[messages.length - 1];

    const chat = model.startChat({ history });
    const result = await chat.sendMessageStream(lastMessage.content);

    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) yield text;
    }
  }
}
