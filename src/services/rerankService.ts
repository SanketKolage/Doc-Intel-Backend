import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface RerankCandidate {
  id: string;
  text: string;
  similarityScore?: number;
}

export interface RerankedResult {
  id: string;
  relevanceScore: number;
}

const RERANK_MODEL = 'rerank-2';
const API_URL = 'https://api.voyageai.com/v1/rerank';

interface VoyageRerankResponse {
  data: Array<{ index: number; relevance_score: number }>;
}

/**
 * Re-ranks candidates by relevance to the query using Voyage AI's cross-encoder
 * rerank model, which is materially more accurate than raw embedding similarity
 * for picking the final top-K passages.
 *
 * Falls back to returning candidates in their original (similarity) order,
 * with the original similarity score (or zero if unavailable), if VOYAGE_API_KEY isn't configured or the
 * request fails — reranking is a quality improvement, not a hard dependency.
 */
export async function rerank(
  query: string,
  candidates: RerankCandidate[],
  topN: number
): Promise<RerankedResult[]> {
  if (candidates.length === 0) return [];

  if (!env.VOYAGE_API_KEY) {
    logger.warn('VOYAGE_API_KEY not set; skipping re-rank and using similarity order as-is');
    return candidates.slice(0, topN).map(c => ({ id: c.id, relevanceScore: Math.max(0, Math.min(1, c.similarityScore ?? 0)) }));
  }

  try {
    const res = await fetch(API_URL, {
      signal: AbortSignal.timeout(10000),
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.VOYAGE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        documents: candidates.map((c) => c.text),
        model: RERANK_MODEL,
        top_k: topN,
      }),
    });

    if (!res.ok) {
      throw new Error(`Voyage rerank failed: ${res.status} ${await res.text()}`);
    }

    const json = (await res.json()) as VoyageRerankResponse;
    return json.data.map((r) => ({
      id: candidates[r.index].id,
      relevanceScore: r.relevance_score,
    }));
  } catch (err) {
    logger.warn('Re-rank request failed; falling back to similarity order', err);
    return candidates.slice(0, topN).map(c => ({ id: c.id, relevanceScore: Math.max(0, Math.min(1, c.similarityScore ?? 0)) }));
  }
}
