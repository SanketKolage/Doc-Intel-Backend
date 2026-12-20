import { z } from 'zod';
import { ChunkModel } from '../models/Chunk';
import { DocumentModel } from '../models/Document';
import { SearchResult, searchDocuments } from './searchService';
import { searchLocalVectors } from './localVectorService';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

type Candidate = Omit<SearchResult, 'score'> & { denseRank?: number };
const resultSchema = z.object({
  answer: z.string().max(10000),
  sources: z.array(z.object({
    documentName: z.string(), documentId: z.string(), chunkIndex: z.number().int().nonnegative(),
    page: z.number().int().positive().optional(), excerpt: z.string().min(1).max(750), relevanceScore: z.number(),
  })).max(5),
  trace: z.array(z.enum(['plan','search_documents','compare_documents','hybrid_rank','dense_candidates','evidence_check','retry_with_previous_question','abstain','extractive_response','model_fallback','verified_model_response'])).max(15),
});
const stop = new Set('a an the is are of for and or in to on what how which does do it this that with please compare summarize tell me'.split(' '));

export async function askAgent(userId: string, question: string, previousQuestion: string, allowExternalModel = false) {
  const secret = process.env.AGENT_SECRET || '';
  const url = process.env.AGENT_URL;
  if (!url || secret.length < 32) throw new AppError('Document agent is not configured', 503);
  const docs = await DocumentModel.find({ user: userId, status: 'completed' }, { originalName: 1, activeRun: 1 }).lean();
  const names = new Map(docs.map(d => [d._id.toString(), d.originalName]));
  // Use an indexed, account-scoped text query, not a caller-controlled database operation.
  const words = [...new Set((question + ' ' + previousQuestion).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
    .filter(w => !stop.has(w)).slice(0, 24);
  const candidates = new Map<string, Candidate>();
  if (words.length && docs.length) {
    const chunks = await ChunkModel.find({
      user: userId, document: { $in: docs.map(d => d._id) },
      $text: { $search: words.join(' ') },
      $or: docs.map(d => ({document:d._id, ingestRun:d.activeRun ?? {$exists:false}})),
    }, { score: { $meta: 'textScore' }, text: 1, document: 1, chunkIndex: 1, page: 1 })
      .sort({ score: { $meta: 'textScore' } }).limit(60).maxTimeMS(5000).lean();
    for (const c of chunks) {
      candidates.set(c._id.toString(), {
        chunkId: c._id.toString(), documentId: c.document.toString(),
        documentName: names.get(c.document.toString())!, chunkIndex: c.chunkIndex, page: c.page, text: c.text.slice(0, 6000),
      });
    }
  }
  // Independent, local feature-vector retrieval over active account-scoped chunks.
  if (process.env.AGENT_ENABLE_LOCAL_VECTOR === 'true') {
    const dense = await searchLocalVectors(userId, question, docs).catch(() => { logger.warn('Local vector retrieval unavailable; using lexical candidates'); return []; });
    dense.forEach((c, i) => {
      candidates.set(c.chunkId, {chunkId:c.chunkId,documentId:c.documentId,documentName:c.documentName,chunkIndex:c.chunkIndex,page:c.page,text:c.text.slice(0,6000),denseRank:i+1});
    });
  }
  // Hosted dense retrieval is explicit opt-in: existing embedding configuration may use a paid provider.
  if (process.env.AGENT_ENABLE_DENSE === 'true' && process.env.AGENT_ENABLE_LOCAL_VECTOR !== 'true') {
    const dense = await searchDocuments(userId, question, 30).catch(() => []);
    dense.forEach((c, i) => {
      if (names.has(c.documentId)) candidates.set(c.chunkId, {
        chunkId: c.chunkId, documentId: c.documentId, documentName: names.get(c.documentId)!,
        chunkIndex: c.chunkIndex, page: c.page, text: c.text.slice(0, 6000), denseRank: i+1,
      });
    });
  }
  const response = await fetch(new URL('/answer', url), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(process.env.RENDER === 'true' ? 120000 : 45000),
    headers: { 'Content-Type': 'application/json', 'X-Agent-Secret': secret },
    body: JSON.stringify({ question, previousQuestion, allowExternalModel, candidates: [...candidates.values()] }),
  });
  if (!response.ok) throw new AppError('Document agent unavailable', 503);
  const result = resultSchema.parse(await response.json());
  // Verify every returned excerpt against a scoped, server-selected candidate.
  for (const source of result.sources) {
    if (![...candidates.values()].some(c => c.documentId === source.documentId &&
        c.chunkIndex === source.chunkIndex && c.page === source.page && c.documentName === source.documentName &&
        c.text.includes(source.excerpt))) throw new AppError('Agent evidence validation failed', 502);
  }
  return result;
}
