import { Pinecone } from '@pinecone-database/pinecone';
import { env } from './env';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

let client: Pinecone | null = null;
let ensuredDimension: number | null = null;

function getClient(): Pinecone {
  if (!env.PINECONE_API_KEY) {
    throw new AppError('PINECONE_API_KEY is not configured', 500);
  }
  if (!client) {
    client = new Pinecone({ apiKey: env.PINECONE_API_KEY });
  }
  return client;
}

/**
 * Ensures the configured Pinecone index exists with the given dimension
 * (which comes from whichever embedding provider was auto-detected).
 * Safe to call repeatedly; only creates the index once.
 */
export async function ensurePineconeIndex(dimension: number): Promise<void> {
  if (ensuredDimension === dimension) return;

  const pc = getClient();
  const existing = await pc.listIndexes();
  const found = existing.indexes?.find((idx) => idx.name === env.PINECONE_INDEX_NAME);

  if (found) {
    if (found.dimension !== dimension) {
      throw new AppError(
        `Pinecone index "${env.PINECONE_INDEX_NAME}" has dimension ${found.dimension}, ` +
          `but the active embedding provider produces dimension ${dimension}. ` +
          `Use a different PINECONE_INDEX_NAME or delete/recreate the index.`,
        500
      );
    }
    ensuredDimension = dimension;
    return;
  }

  if (process.env.ALLOW_PINECONE_CREATE !== 'true') {
    throw new AppError('Pinecone index missing; create an approved index before enabling dense retrieval', 503);
  }
  logger.info(`Creating Pinecone index "${env.PINECONE_INDEX_NAME}" (dim=${dimension})`);
  await pc.createIndex({
    name: env.PINECONE_INDEX_NAME,
    dimension,
    metric: 'cosine',
    spec: { serverless: { cloud: 'aws', region: 'us-east-1' } },
    waitUntilReady: true,
  });

  ensuredDimension = dimension;
}

export function getPineconeIndex() {
  return getClient().index(env.PINECONE_INDEX_NAME);
}
