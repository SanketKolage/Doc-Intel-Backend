import mammoth from 'mammoth';
import Papa from 'papaparse';
import { createWorker } from 'tesseract.js';
import { PDFParse } from 'pdf-parse';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const run = promisify(execFile);
const MAX_OCR_PAGES = 12;
const MAX_OCR_MS = 90_000;

/** Render only text-empty pages; bounded scan support for the free host. */
async function fillScannedPages(buffer: Buffer, pages: Array<{text: string; page: number}>) {
  const blanks = pages.filter(p => !p.text.trim());
  if (!blanks.length) return pages;
  if (blanks.length > MAX_OCR_PAGES) {
    throw new AppError('PDF has more than 12 text-empty pages. Split scanned PDFs into smaller files.', 422);
  }
  const dir = await mkdtemp(join(tmpdir(), 'docintel-ocr-'));
  const input = join(dir, 'input.pdf');
  const output = join(dir, 'page');
  const start = Date.now();
  try {
    await writeFile(input, buffer, { mode: 0o600 });
    for (const page of blanks) {
      const remaining = MAX_OCR_MS - (Date.now() - start);
      if (remaining <= 0) throw new AppError('PDF OCR time limit exceeded. Split the PDF into smaller files.', 422);
      // No shell, fixed executable/arguments, pixel and execution time bounds.
      await run('pdftoppm', ['-f', String(page.page), '-l', String(page.page),
        '-scale-to', '1600', '-png', '-singlefile', input, output], {
        timeout: Math.min(15_000, remaining), killSignal: 'SIGKILL', maxBuffer: 1024 * 1024,
      });
      const timeLeft = MAX_OCR_MS - (Date.now() - start);
      if (timeLeft <= 0) throw new AppError('PDF OCR time limit exceeded. Split the PDF into smaller files.', 422);
      const result = await run('tesseract', [output + '.png', 'stdout', '-l', 'eng'], {
        timeout: Math.min(15_000, timeLeft), killSignal: 'SIGKILL', maxBuffer: 1024 * 1024,
        env: { ...process.env, OMP_THREAD_LIMIT: '1' },
      });
      page.text = result.stdout.trim();
      await rm(output + '.png', { force: true });
    }
    return pages;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function extractFromPdf(buffer: Buffer): Promise<string> {
  return (await extractSections(buffer, 'application/pdf')).map(p => p.text).join('\n\n');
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
    return await fillScannedPages(buffer, result.pages.map(p => ({ text: p.text, page: p.num })));
  } finally { await parser.destroy(); }
}
