import { AppError } from '../../utils/AppError';
import { DocumentModel } from '../../models/Document';
import { ChunkModel } from '../../models/Chunk';
import { readFileFromGridFS } from '../gridfsService';
import { extractSections } from '../textExtractionService';
import { claimDocument, processNextDocument } from '../documentService';
import { embedTexts } from '../embeddingService';

jest.mock('../../models/Document',()=>({DocumentModel:{findOneAndUpdate:jest.fn(),updateOne:jest.fn(),updateMany:jest.fn(),findById:jest.fn()}}));
jest.mock('../../models/Chunk',()=>({ChunkModel:{insertMany:jest.fn(),distinct:jest.fn(),find:jest.fn(),deleteMany:jest.fn()}}));
jest.mock('../gridfsService',()=>({readFileFromGridFS:jest.fn(),storeFileInGridFS:jest.fn(),deleteFileFromGridFS:jest.fn()}));
jest.mock('../textExtractionService',()=>({extractSections:jest.fn(),isSupportedMimeType:jest.fn()}));
jest.mock('../embeddingService',()=>({embedTexts:jest.fn()}));

const doc={_id:'doc',user:'user',gridFsFileId:'000000000000000000000001',mimeType:'application/pdf',ingestToken:'run',ingestAttempts:1};

describe('durable document worker',()=>{
  beforeEach(()=>{
    jest.clearAllMocks();
    (DocumentModel.findOneAndUpdate as jest.Mock).mockResolvedValue(doc);
    (DocumentModel.updateOne as jest.Mock).mockResolvedValue({matchedCount:1});
    (DocumentModel.updateMany as jest.Mock).mockResolvedValue({});
    (ChunkModel.find as jest.Mock).mockResolvedValue([]);
    (ChunkModel.distinct as jest.Mock).mockResolvedValue([]);
    (DocumentModel.findById as jest.Mock).mockResolvedValue(doc);
    (readFileFromGridFS as jest.Mock).mockResolvedValue(Buffer.from('pdf'));
    (extractSections as jest.Mock).mockResolvedValue([{text:'First page',page:1},{text:'Second page',page:2}]);
  });
  it('atomically claims only pending or expired jobs below retry cap',async()=>{
    await claimDocument(new Date(0));
    expect(DocumentModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({$and:expect.any(Array)}),
      expect.objectContaining({$inc:{ingestAttempts:1},$set:expect.objectContaining({status:'processing'})}),
      expect.objectContaining({new:true}));
  });
  it('stages separate page chunks and promotes only the claimed generation without embedding',async()=>{
    await processNextDocument();
    expect(embedTexts).not.toHaveBeenCalled();
    expect(ChunkModel.insertMany).toHaveBeenCalledWith([
      expect.objectContaining({page:1,chunkIndex:0,ingestRun:'run',vectorStored:false}),
      expect.objectContaining({page:2,chunkIndex:1,ingestRun:'run',vectorStored:false}),
    ]);
    expect(DocumentModel.updateOne).toHaveBeenCalledWith(
      {_id:'doc',status:'processing',ingestToken:'run'},
      expect.objectContaining({$set:expect.objectContaining({status:'completed',activeRun:'run'})}));
  });
  it('requeues a failed attempt',async()=>{
    (extractSections as jest.Mock).mockRejectedValueOnce(new Error('parse failure'));
    await processNextDocument();
    expect(DocumentModel.updateOne).toHaveBeenCalledWith(
      {_id:'doc',status:'processing',ingestToken:'run'},
      expect.objectContaining({$set:expect.objectContaining({status:'pending'})}));
  });
  it('does not retry a permanent scan limit failure',async()=>{
    (extractSections as jest.Mock).mockRejectedValueOnce(new AppError('Scan limit',422));
    await processNextDocument();
    expect(DocumentModel.updateOne).toHaveBeenCalledWith(
      {_id:'doc',status:'processing',ingestToken:'run'},
      expect.objectContaining({$set:expect.objectContaining({status:'failed',errorMessage:'Scan limit'})}));
  });
  it('does not promote if lease was lost',async()=>{
    (DocumentModel.updateOne as jest.Mock).mockResolvedValueOnce({matchedCount:0});
    await processNextDocument();
    expect(ChunkModel.insertMany).not.toHaveBeenCalled();
  });
});
