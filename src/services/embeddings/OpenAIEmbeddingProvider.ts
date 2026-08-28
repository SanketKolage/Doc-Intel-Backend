import OpenAI from 'openai';
import { EmbeddingProvider } from './EmbeddingProvider';
import { env } from '../../config/env';

const MODEL = 'text-embedding-3-small';
const DIMENSION = 1536;

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'openai';
  readonly dimension = DIMENSION;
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
      // A cheap real call — embeddings endpoints don't have a lighter "ping".
      await this.getClient().embeddings.create({ model: MODEL, input: 'ping' });
      return true;
    } catch {
      return false;
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    const response = await this.getClient().embeddings.create({
      model: MODEL,
      input: texts,
    });
    return response.data.map((d) => d.embedding);
  }
}
