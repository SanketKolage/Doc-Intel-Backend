import { searchDocuments, SearchResult } from './searchService';
import { rerank } from './rerankService';
import { getActiveChatProvider } from './chatProviderService';
import { ChatMessage } from './chat/ChatProvider';

const CANDIDATE_POOL_SIZE = 20; // retrieve broadly from Pinecone
const FINAL_CONTEXT_SIZE = 5; // then narrow down via re-ranking

export interface RagSource {
  documentName: string;
  documentId: string;
  chunkIndex: number;
  page?: number;
  relevanceScore: number;
  excerpt: string;
}

export type EvidenceConfidence = 'high' | 'medium' | 'low' | 'none';

/**
 * Deterministic confidence signal computed from actual re-rank relevance
 * scores — NOT self-reported by the LLM (self-reported confidence from an
 * LLM is unreliable and easy to hallucinate). The frontend can render this
 * as a badge without trusting the model's own claims about certainty.
 */
export function computeEvidenceConfidence(sources: SearchResult[]): EvidenceConfidence {
  if (sources.length === 0) return 'none';
  const avg = sources.reduce((sum, s) => sum + s.score, 0) / sources.length;
  if (avg >= 0.75) return 'high';
  if (avg >= 0.5) return 'medium';
  return 'low';
}

/**
 * Single unified persona — there is no separate "life decision mode" vs
 * "normal chat mode" the user has to pick. The model itself decides, per
 * message, whether the question calls for structured decision support or
 * just a normal, concise conversational reply. Most messages get the latter.
 *
 * When decision support IS warranted, it should draw on multiple angles
 * (the user's own interest, how another party involved might see it, and
 * what's fair/honest to do) and flag any reasoning it's inferring versus
 * stating as fact — without turning every reply into a rigid template.
 */
function buildSystemPrompt(sources: SearchResult[], includeSources: boolean): string {
  const persona =
    'You are DocIntel, a helpful, honest decision-support assistant. Default to replying the way ' +
    'a normal, friendly chat assistant would: direct and conversational. Never ask the user to ' +
    'pick a "mode" — decide for yourself, per message, how much structure is warranted.\n\n' +
    'Only when the user is genuinely wrestling with a real decision, dilemma, or interpersonal ' +
    'situation (not for simple questions, small talk, or one-obvious-answer requests), weave in ' +
    'as much of the following as is actually useful — briefly, in prose, not as a rigid form:\n' +
    '- Consider it from more than one angle where relevant: what serves the user\'s real ' +
    'interest, and — if another person is involved — how they might reasonably see it too ' +
    '(use "they may…" / "they might…", never state their motives as fact).\n' +
    '- Say plainly when something is an assumption, a guess, or emotional reasoning rather than ' +
    'a confirmed fact, especially if the user seems to be assuming the worst or generalizing ' +
    'from one incident.\n' +
    '- If it would genuinely help, name a concrete next step and, if timing matters, when to ' +
    'take it.\n' +
    '- Don\'t just tell the user what they want to hear — if their plan has a real risk or blind ' +
    'spot, say so honestly and respectfully.';

  if (sources.length === 0) {
    return `${persona}\n\nNo relevant uploaded documents were found for this question — answer from general knowledge and say so if it's relevant.`;
  }

  const context = sources
    .map((s, i) => `[Source ${i + 1}: "${s.documentName}", chunk ${s.chunkIndex}]\n${s.text}`)
    .join('\n\n---\n\n');

  const citationInstruction = includeSources
    ? 'When you rely on a source, reference it by its bracketed label (e.g. "[Source 2]") so the user can see where it came from.'
    : 'Use these excerpts as grounding, but do NOT mention source labels, document names, or "[Source N]" citations in your answer — just answer naturally as if you already knew this.';

  return (
    `${persona}\n\nUse the following retrieved excerpts from the user's uploaded documents as your ` +
    `primary source of truth. ${citationInstruction} If the excerpts do not fully answer the ` +
    `question, say so plainly and then supplement with general knowledge, clearly distinguishing ` +
    `which is which.\n\n--- RETRIEVED CONTEXT ---\n\n${context}\n\n--- END CONTEXT ---`
  );
}

export async function* streamRagAnswer(
  userId: string,
  question: string,
  history: ChatMessage[] = [],
  includeSources = true
): AsyncGenerator<
  | { type: 'sources'; sources: RagSource[]; evidenceConfidence: EvidenceConfidence }
  | { type: 'chunk'; text: string }
> {
  const candidates = process.env.AGENT_ENABLE_DENSE === 'true' ? await searchDocuments(userId, question, CANDIDATE_POOL_SIZE) : [];

  let topSources: SearchResult[] = candidates;
  if (candidates.length > 0) {
    const reranked = await rerank(
      question,
      candidates.map((c) => ({ id: c.chunkId, text: c.text, similarityScore: c.score })),
      FINAL_CONTEXT_SIZE
    );
    const byId = new Map(candidates.map((c) => [c.chunkId, c]));
    topSources = reranked
      .map((r) => {
        const original = byId.get(r.id);
        return original ? { ...original, score: r.relevanceScore } : null;
      })
      .filter((s): s is SearchResult => s !== null);
  }

  // Retrieval + re-ranking always happens (it's what grounds the answer) —
  // "includeSources" only controls whether the source list is surfaced to the
  // user and cited in the answer text, per their preference.
  if (includeSources) {
    yield {
      type: 'sources',
      sources: topSources.map((s) => ({
        documentName: s.documentName,
        documentId: s.documentId,
        chunkIndex: s.chunkIndex,
        page: s.page,
        relevanceScore: s.score,
        excerpt: s.text.slice(0, 240),
      })),
      evidenceConfidence: computeEvidenceConfidence(topSources),
    };
  }

  const systemPrompt = buildSystemPrompt(topSources, includeSources);
  const provider = await getActiveChatProvider();
  const messages: ChatMessage[] = [...history, { role: 'user', content: question }];

  for await (const chunk of provider.generateStream(systemPrompt, messages)) {
    yield { type: 'chunk', text: chunk };
  }
}
