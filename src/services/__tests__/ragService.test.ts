import { computeEvidenceConfidence } from '../ragService';
import { SearchResult } from '../searchService';

function makeSource(score: number): SearchResult {
  return {
    chunkId: 'chunk-1',
    documentId: 'doc-1',
    documentName: 'test.pdf',
    chunkIndex: 0,
    text: 'some text',
    score,
  };
}

describe('computeEvidenceConfidence', () => {
  it('returns "none" when there are no sources', () => {
    expect(computeEvidenceConfidence([])).toBe('none');
  });

  it('returns "high" when average relevance score is >= 0.75', () => {
    expect(computeEvidenceConfidence([makeSource(0.9), makeSource(0.8)])).toBe('high');
  });

  it('returns "medium" when average relevance score is between 0.5 and 0.75', () => {
    expect(computeEvidenceConfidence([makeSource(0.6), makeSource(0.55)])).toBe('medium');
  });

  it('returns "low" when average relevance score is below 0.5', () => {
    expect(computeEvidenceConfidence([makeSource(0.3), makeSource(0.2)])).toBe('low');
  });

  it('averages across mixed scores rather than taking the max', () => {
    // One great match, one poor match — should land in medium, not high.
    expect(computeEvidenceConfidence([makeSource(0.95), makeSource(0.1)])).toBe('medium');
  });
});
