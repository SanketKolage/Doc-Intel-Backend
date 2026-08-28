import { GoogleGenerativeAI } from '@google/generative-ai';
import { EmbeddingProvider } from './EmbeddingProvider';
import { env } from '../../config/env';

const MODEL = 'text-embedding-004';
const DIMENSION = 768;

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'gemini';
  readonly dimension = DIMENSION;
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
      const model = this.getClient().getGenerativeModel({ model: MODEL });
      await model.embedContent('ping');
      return true;
    } catch {
      return false;
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    const model = this.getClient().getGenerativeModel({ model: MODEL });
    // Gemini's embedContent is single-text; batch sequentially to keep this simple and reliable.
    const results: number[][] = [];
    for (const text of texts) {
      const res = await model.embedContent(text);
      results.push(res.embedding.values);
    }
    return results;
  }
}
