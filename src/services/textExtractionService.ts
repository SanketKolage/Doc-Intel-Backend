import mammoth from 'mammoth';
import Papa from 'papaparse';
import { createWorker } from 'tesseract.js';
import { PDFParse } from 'pdf-parse';
import { AppError } from '../utils/AppError';

export const SUPPORTED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export function isSupportedMimeType(mime: string): boolean {
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(mime);
}

async function extractFromPdf(buffer: Buffer): Promise<string> {
  // pdf-parse v2 replaced the old "call the module as a function" API (v1)
  // with a class: new PDFParse({ data }).getText(), and requires destroy()
  // afterward to free the underlying PDF.js resources.
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text;
  } finally {
    await parser.destroy();
  }
}

async function extractFromDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

function extractFromCsv(buffer: Buffer): string {
  const parsed = Papa.parse(buffer.toString('utf-8'), { header: true, skipEmptyLines: true });
  const rows = parsed.data as Record<string, string>[];
  // Flatten rows into readable "key: value" lines so chunking/embeddings see semantic text,
  // not raw CSV syntax.
  return rows
    .map((row) =>
      Object.entries(row)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ')
    )
    .join('\n');
}

async function extractFromImage(buffer: Buffer): Promise<string> {
  const worker = await createWorker('eng');
  try {
    const {
      data: { text },
    } = await worker.recognize(buffer);
    return text;
  } finally {
    await worker.terminate();
  }
}

export async function extractText(buffer: Buffer, mimeType: string): Promise<string> {
  switch (mimeType) {
    case 'application/pdf':
      return extractFromPdf(buffer);
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return extractFromDocx(buffer);
    case 'text/plain':
    case 'text/markdown':
      return buffer.toString('utf-8');
    case 'text/csv':
    case 'application/csv':
      return extractFromCsv(buffer);
    case 'image/png':
    case 'image/jpeg':
    case 'image/webp':
      return extractFromImage(buffer);
    default:
      throw new AppError(`Unsupported file type: ${mimeType}`, 415);
  }
}
/** Preserve the PDF parser's page numbers without crossing page boundaries. */
export async function extractSections(buffer: Buffer, mimeType: string): Promise<Array<{text: string; page?: number}>> {
  if (mimeType !== 'application/pdf') return [{ text: await extractText(buffer, mimeType) }];
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.pages.map(p => ({ text: p.text, page: p.num }));
  } finally { await parser.destroy(); }
}
