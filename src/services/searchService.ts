import { getActiveEmbeddingProvider } from './embeddingService';
import { ensurePineconeIndex, getPineconeIndex } from '../config/pinecone';
import { ChunkModel } from '../models/Chunk';
import { DocumentModel } from '../models/Document';

export interface SearchResult {
  chunkId: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  page?: number;
  text: string;
  score: number;
}

export async function searchDocuments(
  userId: string,
  query: string,
  topK = 5
): Promise<SearchResult[]> {
  const provider = await getActiveEmbeddingProvider();
  await ensurePineconeIndex(provider.dimension);

  const [queryVector] = await provider.embed([query]);
  const index = getPineconeIndex();

  const results = await index.namespace(userId).query({
    vector: queryVector,
    topK,
    includeMetadata: true,
  });

  const vectorIds = results.matches.map((m) => m.id);
  if (vectorIds.length === 0) return [];

  const chunks = await ChunkModel.find({ user: userId, pineconeVectorId: { $in: vectorIds } });
  const chunksByVectorId = new Map(chunks.map((c) => [c.pineconeVectorId, c]));

  const documentIds = [...new Set(chunks.map((c) => c.document.toString()))];
  const documents = await DocumentModel.find({ _id: { $in: documentIds }, user: userId, status: 'completed' });
  const documentsById = new Map(documents.map((d) => [d._id.toString(), d]));

  return results.matches
    .map((match): SearchResult | null => {
      const chunk = chunksByVectorId.get(match.id);
      if (!chunk) return null;
      const doc = documentsById.get(chunk.document.toString());
      if (!doc || (doc.activeRun ?? undefined) !== (chunk.ingestRun ?? undefined) || doc.embeddingProvider !== provider.name || doc.embeddingDimension !== provider.dimension) return null;
      return {
        chunkId: chunk._id.toString(),
        documentId: chunk.document.toString(),
        documentName: doc?.originalName ?? 'Unknown document',
        chunkIndex: chunk.chunkIndex,
        page: chunk.page,
        text: chunk.text,
        score: match.score ?? 0,
      };
    })
    .filter((r): r is SearchResult => r !== null);
}
