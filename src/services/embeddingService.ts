import { EmbeddingProvider } from './embeddings/EmbeddingProvider';
import { OpenAIEmbeddingProvider } from './embeddings/OpenAIEmbeddingProvider';
import { VoyageEmbeddingProvider } from './embeddings/VoyageEmbeddingProvider';
import { GeminiEmbeddingProvider } from './embeddings/GeminiEmbeddingProvider';
import { OllamaEmbeddingProvider } from './embeddings/OllamaEmbeddingProvider';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { env } from '../config/env';

/**
 * Priority order: hosted providers with strong general-purpose embeddings first,
 * local Ollama last as a free/offline fallback. The FIRST provider that reports
 * itself available becomes the active provider for the lifetime of the process.
 *
 * IMPORTANT: Pinecone indexes have a fixed vector dimension. If you switch which
 * provider is active (e.g. add an OPENAI_API_KEY after previously running on
 * Ollama), you must re-embed and re-upsert all existing documents into a new
 * index — vectors from different providers are not interchangeable.
 */
const PROVIDER_PRIORITY: EmbeddingProvider[] = [
  new OpenAIEmbeddingProvider(),
  new VoyageEmbeddingProvider(),
  new GeminiEmbeddingProvider(),
  new OllamaEmbeddingProvider(),
];

let activeProvider: EmbeddingProvider | null = null;
let detectionPromise: Promise<EmbeddingProvider> | null = null;

async function detectProvider(): Promise<EmbeddingProvider> {
  if (env.EMBEDDING_PROVIDER_OVERRIDE) {
    const forced = PROVIDER_PRIORITY.find((p) => p.name === env.EMBEDDING_PROVIDER_OVERRIDE);
    if (!forced) {
      throw new AppError(
        `EMBEDDING_PROVIDER_OVERRIDE="${env.EMBEDDING_PROVIDER_OVERRIDE}" does not match any known provider`,
        500
      );
    }
    const ok = await forced.isAvailable();
    if (!ok) {
      throw new AppError(`Forced embedding provider "${forced.name}" is not reachable/configured`, 500);
    }
    logger.info(`Embedding provider forced via env: ${forced.name} (dim=${forced.dimension})`);
    return forced;
  }

  for (const provider of PROVIDER_PRIORITY) {
    // eslint-disable-next-line no-await-in-loop
    const ok = await provider.isAvailable();
    if (ok) {
      logger.info(`Embedding provider auto-detected: ${provider.name} (dim=${provider.dimension})`);
      return provider;
    }
  }

  throw new AppError(
    'No embedding provider is available. Set one of OPENAI_API_KEY, VOYAGE_API_KEY, ' +
      'GEMINI_API_KEY, or run a local Ollama with "ollama pull nomic-embed-text".',
    500
  );
}

/** Resolves (and caches) the active embedding provider for this process. */
export async function getActiveEmbeddingProvider(): Promise<EmbeddingProvider> {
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

export async function embedTexts(texts: string[]): Promise<{ vectors: number[][]; provider: string; dimension: number }> {
  const provider = await getActiveEmbeddingProvider();
  const BATCH_SIZE = 50;
  const vectors: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    // eslint-disable-next-line no-await-in-loop
    const batchVectors = await provider.embed(batch);
    vectors.push(...batchVectors);
  }

  return { vectors, provider: provider.name, dimension: provider.dimension };
}

/** Exposed for tests/admin diagnostics to force re-detection. */
export function resetEmbeddingProviderCache(): void {
  activeProvider = null;
  detectionPromise = null;
}
