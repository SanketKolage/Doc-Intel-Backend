import { featureVector, cosine, searchLocalVectors } from '../localVectorService';
import { ChunkModel } from '../../models/Chunk';
jest.mock('../../models/Chunk',()=>({ChunkModel:{find:jest.fn()}}));

test('local vectors are deterministic and reward related character features',()=>{
  const q=featureVector('reimbursement deadline');
  expect(cosine(q,featureVector('reimbursement deadline'))).toBeCloseTo(1,5);
  expect(cosine(q,featureVector('reimbursements due before deadline'))).toBeGreaterThan(cosine(q,featureVector('astronomy telescope')));
  expect(featureVector('what is the').every(n=>n===0)).toBe(true);
});

test('independent vector search scans only the active scoped evidence and closes cursor', async()=>{
  const close=jest.fn(async()=>{});
  const cursor={close,async *[Symbol.asyncIterator](){
    yield {_id:'b',document:'doc1',chunkIndex:319,page:320,text:'The reimbursement deadline is 30 days.'};
    yield {_id:'a',document:'doc1',chunkIndex:0,page:1,text:'Astronomy telescope stars.'};
  }};
  (ChunkModel.find as jest.Mock).mockReturnValue({sort:()=>({limit:()=>({maxTimeMS:()=>({lean:()=>({cursor:()=>cursor})})})})});
  const result=await searchLocalVectors('tenant1','reimbursement deadline',[{_id:'doc1',originalName:'Policy',activeRun:'new'}],1);
  expect(result[0].page).toBe(320);
  expect(ChunkModel.find).toHaveBeenCalledWith(expect.objectContaining({user:'tenant1',$or:[{document:'doc1',ingestRun:'new'}]}),expect.anything());
  expect(close).toHaveBeenCalled();
});
