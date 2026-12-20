import { v4 as uuidv4 } from 'uuid';
import { ObjectId } from 'mongodb';
import { DocumentModel, IDocument } from '../models/Document';
import { ChunkModel } from '../models/Chunk';
import { storeFileInGridFS, deleteFileFromGridFS, readFileFromGridFS } from './gridfsService';
import { extractSections, isSupportedMimeType } from './textExtractionService';
import { chunkSections } from './chunkingService';
import { embedTexts } from './embeddingService';
import { ensurePineconeIndex, getPineconeIndex } from '../config/pinecone';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

interface UploadInput {
  userId: string; originalName: string; mimeType: string; buffer: Buffer;
}
const LEASE_MS = 120_000;
const MAX_ATTEMPTS = 3;
const MAX_CHUNKS = 12_000;

export async function uploadDocument(input: UploadInput): Promise<IDocument> {
  if (!isSupportedMimeType(input.mimeType)) throw new AppError('Unsupported file type', 415);
  if (!input.buffer.length) throw new AppError('Empty file', 422);
  if (input.mimeType === 'application/pdf' && !input.buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
    throw new AppError('Invalid PDF signature', 415);
  }
  const gridFsFileId = await storeFileInGridFS(input.buffer, input.originalName, {
    userId: input.userId, mimeType: input.mimeType,
  });
  try {
    return await DocumentModel.create({
      user: input.userId, originalName: input.originalName, mimeType: input.mimeType,
      sizeBytes: input.buffer.length, gridFsFileId, status: 'pending',
    });
  } catch (err) {
    await deleteFileFromGridFS(gridFsFileId).catch(() => logger.error('Orphan GridFS upload cleanup failed'));
    throw err;
  }
}

/** Atomic claim with expiry; persisted input makes restart recovery possible. */
export async function claimDocument(now = new Date()) {
  const token = uuidv4();
  return DocumentModel.findOneAndUpdate({
    $and: [
      {$or:[{status:'pending'}, {status:'processing', leaseUntil:{$lte:now}}, {status:'processing',leaseUntil:{$exists:false}}]},
      {$or:[{ingestAttempts:{$lt:MAX_ATTEMPTS}},{ingestAttempts:{$exists:false}}]},
    ],
  }, {$set:{ status:'processing', ingestToken:token, leaseUntil:new Date(now.getTime()+LEASE_MS) },
      $inc:{ingestAttempts:1}}, {new:true,sort:{createdAt:1}});
}

async function removeRun(doc: IDocument, run: string) {
  const filter = { user: doc.user, document: doc._id, ingestRun: run };
  const chunks = await ChunkModel.find(filter, {pineconeVectorId:1,vectorStored:1});
  const ids = chunks.filter(c=>c.vectorStored).map(c=>c.pineconeVectorId);
  for(let i=0;i<ids.length;i+=500) await getPineconeIndex().namespace(doc.user.toString()).deleteMany({ids:ids.slice(i,i+500)});
  await ChunkModel.deleteMany(filter);
}

export async function processNextDocument(): Promise<boolean> {
  // Mark expired exhausted jobs failed instead of retrying forever.
  await DocumentModel.updateMany({status:'processing',leaseUntil:{$lte:new Date()},ingestAttempts:{$gte:MAX_ATTEMPTS}},
    {$set:{status:'failed',errorMessage:'Processing retry limit reached'},$unset:{ingestToken:1,leaseUntil:1}});
  const doc = await claimDocument();
  if (!doc) return false;
  const run = doc.ingestToken!;
  const guard = {_id:doc._id,status:'processing',ingestToken:run};
  let lost = false;
  const renew = async () => {
    const result = await DocumentModel.updateOne(guard,{$set:{leaseUntil:new Date(Date.now()+LEASE_MS)}});
    if (!result.matchedCount) lost = true;
  };
  const heartbeat = setInterval(() => { void renew().catch(()=>{lost=true;}); }, 30_000);
  try {
    const buffer = await readFileFromGridFS(new ObjectId(doc.gridFsFileId.toString()));
    const chunks = chunkSections(await extractSections(buffer,doc.mimeType));
    if (!chunks.length || chunks.length>MAX_CHUNKS) throw new AppError('Document is empty or exceeds processing limits',422);
    // Default to keyless lexical ingestion. Dense services require deliberate opt-in.
    const dense = process.env.AGENT_LEXICAL_ONLY_INGEST === 'false' && process.env.AGENT_ENABLE_DENSE === 'true';
    const { vectors,provider,dimension } = dense ? await embedTexts(chunks.map(c=>c.text)) :
      {vectors:[],provider:'lexical-only',dimension:0};
    await renew();
    if(lost) throw new Error('Ingestion lease lost');
    const ids = chunks.map(()=>uuidv4());
    // Stage a new immutable generation. Only the active generation is retrievable.
    await ChunkModel.insertMany(chunks.map((c,i)=>({
      document:doc._id,user:doc.user,chunkIndex:c.index,page:c.page,text:c.text,
      pineconeVectorId:ids[i],ingestRun:run,vectorStored:dense,
    })));
    if(dense){
      await ensurePineconeIndex(dimension);
      const index=getPineconeIndex().namespace(doc.user.toString());
      for(let i=0;i<chunks.length;i+=100){
        if(lost) throw new Error('Ingestion lease lost');
        await index.upsert({records:chunks.slice(i,i+100).map((c,j)=>({
          id:ids[i+j],values:vectors[i+j],metadata:{documentId:doc._id.toString(),chunkIndex:c.index,originalName:doc.originalName}
        }))});
      }
    }
    const result = await DocumentModel.updateOne(guard,{$set:{status:'completed',activeRun:run,chunkCount:chunks.length,
      embeddingProvider:provider,embeddingDimension:dimension},$unset:{errorMessage:1,leaseUntil:1,ingestToken:1}});
    if(!result.matchedCount) throw new Error('Ingestion lease lost');
    // Remove abandoned generations after successful promotion, without deleting the active one.
    try {
      const abandoned=await ChunkModel.distinct('ingestRun',{user:doc.user,document:doc._id,ingestRun:{$exists:true,$ne:run}});
      for(const old of abandoned) await removeRun(doc,old);
    } catch { logger.warn('Abandoned ingestion cleanup pending'); }
  } catch (err) {
    // An ambiguous database response may have committed promotion; never delete active evidence.
    try {
      const current = await DocumentModel.findById(doc._id);
      if (current && current.activeRun !== run) await removeRun(doc,run);
    } catch { logger.warn('Failed ingestion cleanup pending'); }
    await DocumentModel.updateOne(guard,{$set:{status:(err instanceof AppError && err.statusCode===422)||(doc.ingestAttempts??1)>=MAX_ATTEMPTS?'failed':'pending',
      errorMessage:err instanceof AppError && err.statusCode===422 ? err.message : 'Document processing failed'},$unset:{leaseUntil:1,ingestToken:1}});
    logger.warn('Document ingestion attempt failed');
  } finally {clearInterval(heartbeat);}
  return true;
}

/** One loop per API instance; atomic claims coordinate multiple instances. */
export function startDocumentWorker() {
  let stopping=false;
  let running:Promise<void>=Promise.resolve();
  let timer:ReturnType<typeof setTimeout>;
  const tick=()=>{
    if(stopping)return;
    running=processNextDocument().then(()=>{}).catch(()=>logger.warn('Document worker poll failed')).finally(()=>{
      if(!stopping)timer=setTimeout(tick,2000);
    });
  };
  tick();
  return async()=>{stopping=true;clearTimeout(timer);await running;};
}

export async function listDocuments(userId:string):Promise<IDocument[]>{
  return DocumentModel.find({user:userId}).sort({createdAt:-1});
}
export async function getDocument(userId:string,documentId:string):Promise<IDocument>{
  const doc=await DocumentModel.findOne({_id:documentId,user:userId,status:{$ne:'deleting'}});
  if(!doc)throw new AppError('Document not found',404);
  return doc;
}
export async function deleteDocument(userId:string,documentId:string):Promise<void>{
  const doc=await DocumentModel.findOneAndUpdate({_id:documentId,user:userId,status:{$ne:'processing'}},
    {$set:{status:'deleting'}},{new:true});
  if(!doc)throw new AppError('Document not found or still processing',409);
  const chunks=await ChunkModel.find({user:userId,document:doc._id},{pineconeVectorId:1,vectorStored:1});
  const ids=chunks.filter(c=>c.vectorStored===true || (c.vectorStored===undefined && doc.embeddingProvider!=='lexical-only')).map(c=>c.pineconeVectorId);
  for(let i=0;i<ids.length;i+=500)await getPineconeIndex().namespace(userId).deleteMany({ids:ids.slice(i,i+500)});
  await ChunkModel.deleteMany({user:userId,document:doc._id});
  await deleteFileFromGridFS(new ObjectId(doc.gridFsFileId.toString()));
  await doc.deleteOne();
}
