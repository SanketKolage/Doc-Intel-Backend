import { rerank } from '../rerankService';
import { env } from '../../config/env';

describe('rerank', () => {
  const candidates = [
    { id: 'a', text: 'first chunk', similarityScore: 0.55 },
    { id: 'b', text: 'second chunk', similarityScore: 0.3 },
    { id: 'c', text: 'third chunk', similarityScore: 0.1 },
  ];

  it('returns empty array for no candidates', async () => {
    const result = await rerank('query', [], 5);
    expect(result).toEqual([]);
  });

  it('falls back to similarity order when VOYAGE_API_KEY is not set', async () => {
    const original = env.VOYAGE_API_KEY;
    (env as any).VOYAGE_API_KEY = '';

    const result = await rerank('query', candidates, 2);

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
    // Fallback preserves actual similarity, never invents a high score.
    expect(result[0].relevanceScore).toBe(0.55);
    expect(result[0].relevanceScore).toBeGreaterThan(result[1].relevanceScore);

    (env as any).VOYAGE_API_KEY = original;
  });

  it('falls back gracefully if the Voyage API call fails', async () => {
    const original = env.VOYAGE_API_KEY;
    (env as any).VOYAGE_API_KEY = 'fake-key-for-test';

    const originalFetch = global.fetch;
    global.fetch = (async () => ({ ok: false, status: 500, text: async () => 'server error' })) as any;

    const result = await rerank('query', candidates, 2);
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('a');

    global.fetch = originalFetch;
    (env as any).VOYAGE_API_KEY = original;
  });
});
