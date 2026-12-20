import mongoose from 'mongoose';
import { DocumentModel } from '../../models/Document';
import { ChunkModel } from '../../models/Chunk';
import { uploadDocument, processNextDocument, deleteDocument } from '../documentService';
import { askAgent } from '../agentService';

// Runs only against an explicitly provisioned disposable database.
const uri=process.env.DOCINTEL_TEST_MONGO_URI;
const suite=uri?describe:describe.skip;
suite('MongoDB document ingestion and isolation',()=>{
  const owner=new mongoose.Types.ObjectId().toString(), other=new mongoose.Types.ObjectId().toString();
  const oldFetch=global.fetch;
  beforeAll(async()=>{
    await mongoose.connect(uri!,{dbName:'docintel_integration_'+Date.now()});
    await Promise.all([DocumentModel.init(),ChunkModel.init()]);
    process.env.AGENT_LEXICAL_ONLY_INGEST='true';
    process.env.AGENT_ENABLE_DENSE='false';
    process.env.AGENT_SECRET='s'.repeat(32);
    process.env.AGENT_URL='http://agent:8000';
  });
  afterAll(async()=>{
    global.fetch=oldFetch;
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  it('queues a persisted document, retrieves scoped evidence and deletes data',async()=>{
    const doc=await uploadDocument({userId:owner,originalName:'policy.txt',mimeType:'text/plain',buffer:Buffer.from('Material receipt requires manager approval.')});
    expect(doc.status).toBe('pending');
    await processNextDocument();
    expect((await DocumentModel.findById(doc._id))?.status).toBe('completed');
    global.fetch=jest.fn(async(_url,options)=>{
      const payload=JSON.parse(String(options?.body));
      const c=payload.candidates[0];
      return {ok:true,json:async()=>({answer:c?'[1] Material receipt requires manager approval.':'No evidence',sources:c?[{
        documentId:c.documentId,documentName:c.documentName,chunkIndex:c.chunkIndex,excerpt:c.text,relevanceScore:0
      }]:[],trace:['plan','search_documents']})};
    }) as unknown as typeof fetch;
    expect((await askAgent(owner,'material receipt','')).sources).toHaveLength(1);
    expect((await askAgent(other,'material receipt','')).sources).toHaveLength(0);
    await deleteDocument(owner,doc._id.toString());
    expect(await DocumentModel.findById(doc._id)).toBeNull();
    expect(await ChunkModel.countDocuments({document:doc._id})).toBe(0);
  });
});
