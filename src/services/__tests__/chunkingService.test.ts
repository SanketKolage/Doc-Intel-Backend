import { chunkText } from '../chunkingService';

describe('chunkText', () => {
  it('returns no chunks for empty input', () => {
    expect(chunkText('')).toEqual([]);
    expect(chunkText('   \n\n  ')).toEqual([]);
  });

  it('keeps short text as a single chunk', () => {
    const result = chunkText('Hello world. This is a short paragraph.');
    expect(result).toHaveLength(1);
    expect(result[0].index).toBe(0);
    expect(result[0].text).toContain('Hello world');
  });

  it('splits long text into multiple chunks respecting chunkSize', () => {
    const paragraph = 'A'.repeat(50);
    const longText = Array.from({ length: 40 }, () => paragraph).join('\n\n');
    const result = chunkText(longText, 200, 20);
    expect(result.length).toBeGreaterThan(1);
    result.forEach((chunk) => {
      expect(chunk.text.length).toBeLessThanOrEqual(300); // chunkSize + overlap slack
    });
  });

  it('applies overlap between consecutive chunks', () => {
    const paragraph = 'Sentence one. '.repeat(30);
    const result = chunkText(paragraph, 100, 30);
    expect(result.length).toBeGreaterThan(1);
    // The start of chunk[1] should share content with the tail of chunk[0]
    const tailOfFirst = result[0].text.slice(-20);
    expect(result[1].text).toContain(tailOfFirst.trim().slice(0, 10));
  });

  it('hard-splits a single paragraph that exceeds chunkSize on its own', () => {
    const hugeParagraph = 'word '.repeat(500); // no double-newlines, one giant paragraph
    const result = chunkText(hugeParagraph, 200, 0);
    expect(result.length).toBeGreaterThan(1);
  });
});
