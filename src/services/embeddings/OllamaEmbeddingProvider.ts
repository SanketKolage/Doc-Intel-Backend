import { EmbeddingProvider } from './EmbeddingProvider';
import { env } from '../../config/env';

const MODEL = 'nomic-embed-text';
const DIMENSION = 768;

interface OllamaEmbeddingResponse {
  embedding: number[];
}

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'ollama-local';
  readonly dimension = DIMENSION;

  private get baseUrl(): string {
    return env.OLLAMA_BASE_URL;
  }

  private async embedOne(text: string): Promise<number[]> {
    const res = await fetch(`${this.baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, prompt: text }),
    });

    if (!res.ok) {
      throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
    }

    const json = (await res.json()) as OllamaEmbeddingResponse;
    return json.embedding;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { method: 'GET' });
      if (!res.ok) return false;
      // Confirm the embedding model has actually been pulled locally.
      const json = (await res.json()) as { models?: Array<{ name: string }> };
      return !!json.models?.some((m) => m.name.startsWith(MODEL));
    } catch {
      return false;
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    // Ollama's embeddings endpoint is single-prompt; run sequentially for reliability
    // on constrained local hardware rather than flooding it with concurrent requests.
    const results: number[][] = [];
    for (const text of texts) {
      results.push(await this.embedOne(text));
    }
    return results;
  }
}
