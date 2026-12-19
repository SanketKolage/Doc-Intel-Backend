import { askAgent } from '../agentService';
import { DocumentModel } from '../../models/Document';
import { ChunkModel } from '../../models/Chunk';
import { searchDocuments } from '../searchService';

jest.mock('../../models/Document', () => ({ DocumentModel: { find: jest.fn() } }));
jest.mock('../../models/Chunk', () => ({ ChunkModel: { find: jest.fn() } }));
jest.mock('../searchService', () => ({ searchDocuments: jest.fn() }));

describe('agent gateway', () => {
  const originalFetch = global.fetch;
  const originalEnv = process.env;
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv, AGENT_URL: 'http://agent:8000', AGENT_SECRET: 's'.repeat(32), AGENT_ENABLE_DENSE: 'false' };
    (DocumentModel.find as jest.Mock).mockReturnValue({ lean: async () => [{ _id: 'doc1', originalName: 'ERP' }] });
    (ChunkModel.find as jest.Mock).mockReturnValue({ sort: () => ({ limit: () => ({ maxTimeMS: () => ({
      lean: async () => [{ _id: 'chunk1', document: 'doc1', chunkIndex: 0, text: 'Material receipt requires approval.' }],
    }) }) }) });
    global.fetch = jest.fn(async () => ({
      ok: true, json: async () => ({ answer: '[1] Material receipt requires approval.', sources: [
        { documentId: 'doc1', documentName: 'ERP', chunkIndex: 0, excerpt: 'Material receipt requires approval.', relevanceScore: 0 }
      ], trace: ['plan','search_documents'] }),
    })) as unknown as typeof fetch;
  });
  afterEach(() => { global.fetch = originalFetch; process.env = originalEnv; });
  it('requires configuration before accessing data', async () => {
    delete process.env.AGENT_SECRET;
    await expect(askAgent('user1','material receipt','')).rejects.toThrow('not configured');
    expect(DocumentModel.find).not.toHaveBeenCalled();
  });
  it('scopes Mongo query and does not invoke dense retrieval by default', async () => {
    const answer = await askAgent('user1','material receipt','');
    expect(DocumentModel.find).toHaveBeenCalledWith({ user:'user1',status:'completed' }, expect.any(Object));
    expect(ChunkModel.find).toHaveBeenCalledWith(expect.objectContaining({user:'user1',document:{$in:['doc1']}}),expect.any(Object));
    expect(searchDocuments).not.toHaveBeenCalled();
    expect(answer.sources[0].documentId).toBe('doc1');
  });
  it('rejects a source absent from the authorized candidate list', async () => {
    global.fetch = jest.fn(async () => ({
      ok:true,json:async()=>({answer:'bad',sources:[{documentId:'other',documentName:'ERP',chunkIndex:0,excerpt:'Material receipt requires approval.',relevanceScore:0}],trace:[]})
    })) as unknown as typeof fetch;
    await expect(askAgent('user1','material receipt','')).rejects.toThrow('evidence validation failed');
  });
});
