export interface TextChunk {
  index: number;
  text: string;
}

const DEFAULT_CHUNK_SIZE = 1000; // characters, roughly ~200-250 tokens
const DEFAULT_OVERLAP = 150;

/** Splits a block of text into <= chunkSize pieces, always covering the whole input. */
function hardSplitByCharacter(text: string, chunkSize: number): string[] {
  const pieces: string[] = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    pieces.push(text.slice(i, i + chunkSize));
  }
  return pieces;
}

/**
 * Splits an oversized paragraph on sentence boundaries, packing sentences into
 * pieces up to chunkSize. Any sentence longer than chunkSize itself is further
 * hard-split by character so no text is ever silently dropped.
 */
function splitOversizedParagraph(paragraph: string, chunkSize: number): string[] {
  const sentences = paragraph.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [paragraph];
  const pieces: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > chunkSize) {
      if (current) {
        pieces.push(current);
        current = '';
      }
      pieces.push(...hardSplitByCharacter(sentence, chunkSize));
      continue;
    }
    if ((current + sentence).length > chunkSize) {
      if (current) pieces.push(current);
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current) pieces.push(current);

  return pieces;
}

/**
 * Splits on paragraph/sentence boundaries where possible, falling back to hard
 * character cuts only when a single paragraph exceeds the chunk size. Overlap
 * preserves context across chunk boundaries for better retrieval quality.
 */
export function chunkText(
  text: string,
  chunkSize: number = DEFAULT_CHUNK_SIZE,
  overlap: number = DEFAULT_OVERLAP
): TextChunk[] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n\n+/).filter((p) => p.trim().length > 0);
  const chunks: string[] = [];
  let current = '';

  for (const paragraph of paragraphs) {
    if (paragraph.length > chunkSize) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(...splitOversizedParagraph(paragraph, chunkSize));
      continue;
    }

    if ((current + '\n\n' + paragraph).length > chunkSize) {
      if (current) chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) chunks.push(current);

  // Apply overlap by prepending the tail of the previous chunk to the next one.
  const withOverlap: string[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    if (i === 0 || overlap <= 0) {
      withOverlap.push(chunks[i]);
    } else {
      const prevTail = chunks[i - 1].slice(-overlap);
      withOverlap.push(`${prevTail}\n\n${chunks[i]}`);
    }
  }

  return withOverlap.map((t, index) => ({ index, text: t.trim() })).filter((c) => c.text.length > 0);
}

export function chunkSections(sections: Array<{text: string; page?: number}>): Array<TextChunk & { page?: number }> {
  const chunks = sections.flatMap(section => chunkText(section.text).map(c => ({...c,page:section.page})));
  return chunks.map((c,index) => ({...c,index}));
}
