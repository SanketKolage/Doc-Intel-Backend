import { EmbeddingProvider } from './EmbeddingProvider';
import { env } from '../../config/env';

const MODEL = 'voyage-3';
const DIMENSION = 1024;
const API_URL = 'https://api.voyageai.com/v1/embeddings';

interface VoyageResponse {
  data: Array<{ embedding: number[] }>;
}

export class VoyageEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'voyage';
  readonly dimension = DIMENSION;

  private async call(texts: string[]): Promise<number[][]> {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.VOYAGE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: MODEL, input: texts }),
    });

    if (!res.ok) {
      throw new Error(`Voyage AI request failed: ${res.status} ${await res.text()}`);
    }

    const json = (await res.json()) as VoyageResponse;
    return json.data.map((d) => d.embedding);
  }

  async isAvailable(): Promise<boolean> {
    if (!env.VOYAGE_API_KEY) return false;
    try {
      await this.call(['ping']);
      return true;
    } catch {
      return false;
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    return this.call(texts);
  }
}
