/** Keyless, deterministic character n-gram vector retrieval.
 * This is a lexical-feature embedding, not a pretrained semantic model.
 * Bounded scanning keeps RAM and API spend predictable on hobby hosting.
 */
import { ChunkModel } from '../models/Chunk';
import type { SearchResult } from './searchService';

const DIM = 512;
const MAX_SCAN = 6000;
const MAX_SCAN_MS = 8000;
const STOP = new Set('a an the is are of for and or in to on what how which does do it this that with please compare summarize tell me'.split(' '));

export function featureVector(text: string): Float32Array {
  const v = new Float32Array(DIM);
  const tokens = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  function add(s: string, weight: number): void {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    v[(h >>> 0) % DIM] += (h & 0x80000000 ? -1 : 1) * weight;
  }
  for (const token of new Set(tokens)) {
    if (STOP.has(token)) continue;
    add('w:'+token, 2);
    const padded = '^' + token + '$';
    for (let i=0; i+3<=padded.length; i++) add('g:'+padded.slice(i,i+3), 1);
  }
  let norm=0;
  for (const x of v) norm+=x*x;
  if (norm) { norm=Math.sqrt(norm); for(let i=0;i<DIM;i++) v[i]/=norm; }
  return v;
}
export function cosine(a: Float32Array, b: Float32Array): number {
  let sum=0; for(let i=0;i<a.length;i++)sum+=a[i]*b[i];return sum;
}

type ActiveDoc = { _id: unknown; activeRun?: string; originalName: string };
export async function searchLocalVectors(userId: string, query: string, docs: ActiveDoc[], topK=30): Promise<SearchResult[]> {
  if (!query.trim() || !docs.length) return [];
  const queryVector=featureVector(query);
  if (!queryVector.some(x=>x!==0)) return [];
  const docNames = new Map(docs.map(d=>[String(d._id),d.originalName]));
  const cursor = ChunkModel.find({
    user:userId, document:{$in:docs.map(d=>d._id)},
    $or:docs.map(d=>({document:d._id,ingestRun:d.activeRun??{$exists:false}})),
  }, {text:1,document:1,chunkIndex:1,page:1}).sort({_id:1}).limit(MAX_SCAN).maxTimeMS(MAX_SCAN_MS).lean().cursor({batchSize:64});
  const best: SearchResult[]=[];
  const started=Date.now();
  try {
    for await(const c of cursor) {
      if(Date.now()-started>MAX_SCAN_MS)break;
      const score=cosine(queryVector,featureVector(c.text.slice(0,6000)));
      if(score<0.06 || (best.length===topK && score<=best[best.length-1].score))continue;
      const documentId=String(c.document);
      if(!docNames.has(documentId))continue;
      best.push({chunkId:String(c._id),documentId,documentName:docNames.get(documentId)!,chunkIndex:c.chunkIndex,page:c.page,text:c.text,score});
      best.sort((a,b)=>b.score-a.score || a.chunkId.localeCompare(b.chunkId));
      if(best.length>topK)best.pop();
    }
  } finally { await cursor.close(); }
  return best;
}
