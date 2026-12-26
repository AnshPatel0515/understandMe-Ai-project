import crypto from 'node:crypto';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface SourcePayloadInput {
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}

export interface DocumentChunk {
  index: number;
  pageNumber?: number;
  text: string;
  normalizedTokens: Set<string>;
}

export interface ProcessedDocument {
  documentId: string;
  fileName: string;
  mimeType: string;
  extractionMethod: 'pdfjs' | 'mammoth' | 'text' | 'scanned-pdf-fallback' | 'image';
  pageCount: number;
  fullText: string;
  chunks: DocumentChunk[];
  isScannedPdf: boolean;
  extractionMs: number;
  cacheHit: boolean;
  createdAt: number;
}

interface CacheEntry {
  doc: ProcessedDocument;
  expiresAt: number;
  ownerUid: string;
}

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_CACHE_ENTRIES = 32;
const MAX_EXTRACTED_CHARS = 160_000;
const CHUNK_TARGET_CHARS = 1400;
const CHUNK_OVERLAP_CHARS = 180;
const MAX_PDF_PAGES = 120;

const docCache = new Map<string, CacheEntry>();
const docIdToCacheKey = new Map<string, string>();

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'and', 'a', 'an', 'in', 'to', 'of', 'for', 'with',
  'as', 'by', 'that', 'this', 'it', 'from', 'or', 'be', 'are', 'was', 'were', 'been',
  'have', 'has', 'had', 'do', 'does', 'did', 'but', 'not', 'what', 'all', 'can', 'will',
  'about', 'into', 'than', 'them', 'then', 'there', 'their', 'they', 'we', 'you', 'your',
  'our', 'me', 'my', 'how', 'why', 'when', 'where', 'who', 'please', 'explain', 'tell',
  'give', 'document', 'pdf', 'file', 'page', 'say', 'says', 'mean', 'means',
]);

function tokenizeForSearch(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return new Set(words);
}

function splitTextIntoChunks(fullText: string, pageCount: number): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  if (!fullText.trim()) return chunks;

  // Prefer page-aware splitting when [Page N] markers are present
  const pageRegex = /\[Page (\d+)\]\s*/g;
  const markers: Array<{ page: number; start: number; contentStart: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = pageRegex.exec(fullText)) !== null) {
    markers.push({
      page: Number(match[1]),
      start: match.index,
      contentStart: match.index + match[0].length,
    });
  }

  if (markers.length > 0) {
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const end = i + 1 < markers.length ? markers[i + 1].start : fullText.length;
      const pageBody = fullText.slice(m.contentStart, end).trim();
      if (!pageBody) continue;

      if (pageBody.length <= CHUNK_TARGET_CHARS) {
        const labeled = `[Page ${m.page}]\n${pageBody}`;
        chunks.push({
          index: chunks.length,
          pageNumber: m.page,
          text: labeled,
          normalizedTokens: tokenizeForSearch(pageBody),
        });
      } else {
        let offset = 0;
        while (offset < pageBody.length) {
          const sliceEnd = Math.min(offset + CHUNK_TARGET_CHARS, pageBody.length);
          const part = pageBody.slice(offset, sliceEnd).trim();
          if (part) {
            const labeled = `[Page ${m.page}]\n${part}`;
            chunks.push({
              index: chunks.length,
              pageNumber: m.page,
              text: labeled,
              normalizedTokens: tokenizeForSearch(part),
            });
          }
          if (sliceEnd >= pageBody.length) break;
          offset = sliceEnd - CHUNK_OVERLAP_CHARS;
        }
      }
    }
    return chunks;
  }

  // Fallback for DOCX/TXT without page markers
  let offset = 0;
  while (offset < fullText.length) {
    const sliceEnd = Math.min(offset + CHUNK_TARGET_CHARS, fullText.length);
    const part = fullText.slice(offset, sliceEnd).trim();
    if (part) {
      chunks.push({
        index: chunks.length,
        pageNumber: pageCount === 1 ? 1 : undefined,
        text: part,
        normalizedTokens: tokenizeForSearch(part),
      });
    }
    if (sliceEnd >= fullText.length) break;
    offset = sliceEnd - CHUNK_OVERLAP_CHARS;
  }
  return chunks;
}

function pruneCache() {
  const now = Date.now();
  for (const [key, entry] of docCache.entries()) {
    if (entry.expiresAt <= now) {
      docCache.delete(key);
      docIdToCacheKey.delete(entry.doc.documentId);
    }
  }
  while (docCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = docCache.keys().next().value;
    if (!oldestKey) break;
    const oldEntry = docCache.get(oldestKey);
    if (oldEntry) docIdToCacheKey.delete(oldEntry.doc.documentId);
    docCache.delete(oldestKey);
  }
}

function computeContentHash(source: SourcePayloadInput): string {
  const h = crypto.createHash('sha256');
  h.update(source.mimeType);
  h.update(':');
  if (source.base64Data) {
    // Hash length + full content for exact identity without false hits
    h.update(String(source.base64Data.length));
    h.update(source.base64Data);
  } else if (source.textContent) {
    h.update(source.textContent);
  } else {
    h.update(source.fileName);
  }
  return h.digest('hex');
}

export function getCachedDocumentById(documentId: string, ownerUid: string): ProcessedDocument | null {
  pruneCache();
  const key = docIdToCacheKey.get(documentId);
  if (!key) return null;
  const entry = docCache.get(key);
  if (!entry || entry.ownerUid !== ownerUid || entry.expiresAt <= Date.now()) {
    return null;
  }
  // Refresh LRU position
  docCache.delete(key);
  entry.expiresAt = Date.now() + CACHE_TTL_MS;
  docCache.set(key, entry);
  return { ...entry.doc, cacheHit: true };
}

export function cacheProcessedDocument(ownerUid: string, contentHash: string, doc: ProcessedDocument): void {
  pruneCache();
  const key = `${ownerUid}:${contentHash}`;
  docCache.set(key, {
    doc,
    expiresAt: Date.now() + CACHE_TTL_MS,
    ownerUid,
  });
  docIdToCacheKey.set(doc.documentId, key);
}

/**
 * Extracts text page-by-page from a PDF buffer locally using pdfjs-dist (no Gemini upload!).
 * Detects scanned/image-only PDFs cleanly so callers only hit Gemini OCR when actually necessary.
 */
export async function extractPdfTextLocally(buffer: Buffer): Promise<{
  pageCount: number;
  fullText: string;
  isScannedPdf: boolean;
  extractionMs: number;
}> {
  const startedAt = Date.now();
  const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  // Suppress noisy pdfjs font warnings on server console
  const loadingTask = pdfjsLib.getDocument({
    data: uint8,
    verbosity: 0,
    useSystemFonts: true,
    disableFontFace: true,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const pageTexts: string[] = [];
    let totalChars = 0;

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      if (totalChars >= MAX_EXTRACTED_CHARS) break;
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const str = item.str;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = str;
        } else {
          currentLine = currentLine ? `${currentLine} ${str}` : str;
        }
        lastY = y;
      }
      if (currentLine.trim()) lines.push(currentLine.trim());

      const cleaned = lines.join('\n').replace(/[ \t]{2,}/g, ' ').trim();
      if (cleaned) {
        pageTexts.push(`[Page ${pageNum}]\n${cleaned}`);
        totalChars += cleaned.length;
      }
      page.cleanup?.();
    }

    const fullText = pageTexts.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
    const avgCharsPerPage = pagesToRead > 0 ? totalChars / pagesToRead : 0;
    // Consider scanned only when text is absent or almost empty across pages
    const isScannedPdf = totalChars < 60 || (pagesToRead >= 2 && avgCharsPerPage < 30);

    return {
      pageCount: totalPages,
      fullText,
      isScannedPdf,
      extractionMs: Date.now() - startedAt,
    };
  } catch (err) {
    // Let callers decide whether to fall back to Gemini PDF reader
    const message = err instanceof Error ? err.message : String(err);
    if (message.toLowerCase().includes('password')) {
      const pwErr = new Error('This PDF is password-protected. Please unlock it before uploading.');
      (pwErr as Error & { statusCode?: number }).statusCode = 400;
      throw pwErr;
    }
    return {
      pageCount: 0,
      fullText: '',
      isScannedPdf: true,
      extractionMs: Date.now() - startedAt,
    };
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Unified, cached document processor for PDF, DOCX, and TXT.
 * Avoids sending multi-MB text-based PDFs directly to Gemini.
 */
export async function processDocumentSource(
  source: SourcePayloadInput,
  ownerUid = 'anonymous',
): Promise<ProcessedDocument> {
  const startedAt = Date.now();
  const contentHash = computeContentHash(source);
  const cacheKey = `${ownerUid}:${contentHash}`;

  pruneCache();
  const cached = docCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    docCache.delete(cacheKey);
    cached.expiresAt = Date.now() + CACHE_TTL_MS;
    docCache.set(cacheKey, cached);
    return { ...cached.doc, cacheHit: true };
  }

  const documentId = `doc_${crypto.createHash('sha256').update(cacheKey).digest('hex').slice(0, 16)}`;

  if (source.kind === 'image') {
    const doc: ProcessedDocument = {
      documentId,
      fileName: source.fileName,
      mimeType: source.mimeType,
      extractionMethod: 'image',
      pageCount: 1,
      fullText: '',
      chunks: [],
      isScannedPdf: false,
      extractionMs: Date.now() - startedAt,
      cacheHit: false,
      createdAt: Date.now(),
    };
    return doc;
  }

  if (source.kind === 'document' && source.mimeType === 'application/pdf' && source.base64Data) {
    const buffer = Buffer.from(source.base64Data, 'base64');
    const pdfResult = await extractPdfTextLocally(buffer);
    const chunks = pdfResult.isScannedPdf
      ? []
      : splitTextIntoChunks(pdfResult.fullText, pdfResult.pageCount);

    const doc: ProcessedDocument = {
      documentId,
      fileName: source.fileName,
      mimeType: source.mimeType,
      extractionMethod: pdfResult.isScannedPdf ? 'scanned-pdf-fallback' : 'pdfjs',
      pageCount: Math.max(pdfResult.pageCount, 1),
      fullText: pdfResult.fullText,
      chunks,
      isScannedPdf: pdfResult.isScannedPdf,
      extractionMs: pdfResult.extractionMs,
      cacheHit: false,
      createdAt: Date.now(),
    };
    if (!doc.isScannedPdf) {
      cacheProcessedDocument(ownerUid, contentHash, doc);
    }
    return doc;
  }

  if (
    source.kind === 'document' &&
    source.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' &&
    source.base64Data
  ) {
    const buffer = Buffer.from(source.base64Data, 'base64');
    const extracted = (await mammoth.extractRawText({ buffer })).value
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, MAX_EXTRACTED_CHARS);
    if (!extracted) {
      const err = new Error(`Could not extract readable text from "${source.fileName}".`);
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }
    const chunks = splitTextIntoChunks(extracted, 1);
    const doc: ProcessedDocument = {
      documentId,
      fileName: source.fileName,
      mimeType: source.mimeType,
      extractionMethod: 'mammoth',
      pageCount: Math.max(1, Math.ceil(extracted.length / 2800)),
      fullText: extracted,
      chunks,
      isScannedPdf: false,
      extractionMs: Date.now() - startedAt,
      cacheHit: false,
      createdAt: Date.now(),
    };
    cacheProcessedDocument(ownerUid, contentHash, doc);
    return doc;
  }

  let textBody = source.textContent ?? '';
  if (!textBody && source.base64Data) {
    textBody = Buffer.from(source.base64Data, 'base64').toString('utf8');
  }
  textBody = textBody.trim().slice(0, MAX_EXTRACTED_CHARS);
  if (!textBody) {
    const err = new Error(`No readable text found in "${source.fileName}".`);
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }
  const chunks = splitTextIntoChunks(textBody, 1);
  const doc: ProcessedDocument = {
    documentId,
    fileName: source.fileName,
    mimeType: source.mimeType || 'text/plain',
    extractionMethod: 'text',
    pageCount: Math.max(1, Math.ceil(textBody.length / 2800)),
    fullText: textBody,
    chunks,
    isScannedPdf: false,
    extractionMs: Date.now() - startedAt,
    cacheHit: false,
    createdAt: Date.now(),
  };
  cacheProcessedDocument(ownerUid, contentHash, doc);
  return doc;
}

/**
 * Selects the most relevant page-labeled passages from extracted text for a question.
 * Keeps prompt size small (~6–10 KB) for sub-2s TTFT while preserving accurate [Page N] citations.
 */
export function retrieveRelevantPassages(
  fullText: string,
  query: string,
  maxChars = 9000,
  precomputedChunks?: DocumentChunk[],
): string {
  const cleaned = fullText.trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;

  const chunks =
    precomputedChunks && precomputedChunks.length > 0
      ? precomputedChunks
      : splitTextIntoChunks(cleaned, 1);

  if (chunks.length <= 4) {
    return chunks
      .map((c) => c.text)
      .join('\n\n')
      .slice(0, maxChars);
  }

  const queryTokens = tokenizeForSearch(query);
  const queryLower = query.toLowerCase();

  // Check if user explicitly asks about a specific page number (e.g., "page 5")
  const mentionedPageMatch = queryLower.match(/\bpage\s+(\d+)\b/);
  const mentionedPage = mentionedPageMatch ? Number(mentionedPageMatch[1]) : null;

  // For broad summary/overview questions, return evenly spaced passages + opening
  const isOverviewQuery =
    /\b(summary|summarize|overview|main points|key points|what is this|about this|entire|whole|all pages)\b/.test(
      queryLower,
    );

  if (isOverviewQuery || queryTokens.size === 0) {
    const picked = new Set<number>([0, 1]);
    const step = Math.max(1, Math.floor((chunks.length - 1) / 4));
    for (let i = step; i < chunks.length; i += step) {
      picked.add(i);
    }
    picked.add(chunks.length - 1);
    const ordered = [...picked].sort((a, b) => a - b);
    let out = '';
    for (const idx of ordered) {
      const piece = chunks[idx].text;
      if (out.length + piece.length + 2 > maxChars) break;
      out += (out ? '\n\n' : '') + piece;
    }
    return out || cleaned.slice(0, maxChars);
  }

  const scored = chunks.map((chunk) => {
    let score = 0;
    if (mentionedPage !== null && chunk.pageNumber === mentionedPage) {
      score += 50;
    }
    for (const qt of queryTokens) {
      if (chunk.normalizedTokens.has(qt)) {
        score += 3;
      } else if (chunk.text.toLowerCase().includes(qt)) {
        score += 1;
      }
    }
    // Slight preference for opening context when tied
    if (chunk.index === 0) score += 0.5;
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index);

  const selected: DocumentChunk[] = [];
  let usedChars = 0;
  for (const item of scored) {
    if (selected.length > 0 && item.score === 0) break;
    if (usedChars + item.chunk.text.length + 2 > maxChars) {
      if (selected.length === 0) {
        selected.push({
          ...item.chunk,
          text: item.chunk.text.slice(0, maxChars),
        });
      }
      break;
    }
    selected.push(item.chunk);
    usedChars += item.chunk.text.length + 2;
    if (selected.length >= 7) break;
  }

  // Re-order by document order so context reads naturally
  selected.sort((a, b) => a.index - b.index);
  return selected.map((c) => c.text).join('\n\n');
}

/**
 * Shared smart source-to-content-blocks builder used across all UnderstandMe AI tools.
 * Extracts text locally for PDFs/DOCX/TXT and falls back to raw PDF bytes ONLY for scanned PDFs.
 */
export async function buildOptimizedSourceBlocks(
  source: SourcePayloadInput,
  label: string,
  opts?: { ownerUid?: string; maxTextChars?: number },
): Promise<{
  blocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string }
  >;
  processed: ProcessedDocument;
}> {
  const maxTextChars = opts?.maxTextChars ?? 36_000;
  const processed = await processDocumentSource(source, opts?.ownerUid);

  if (source.kind === 'image' && source.base64Data) {
    return {
      blocks: [
        { type: 'image', mime_type: source.mimeType, data: source.base64Data },
        { type: 'text', text: `${label}: "${source.fileName}" (image attached above).` },
      ],
      processed,
    };
  }

  if (processed.isScannedPdf && source.base64Data) {
    return {
      blocks: [
        { type: 'document', mime_type: 'application/pdf', data: source.base64Data },
        {
          type: 'text',
          text: `${label}: "${source.fileName}" (scanned/image-based PDF attached above).`,
        },
      ],
      processed,
    };
  }

  const trimmed = processed.fullText.slice(0, maxTextChars);
  const metaNote =
    processed.fullText.length > maxTextChars
      ? ` (Showing first ${maxTextChars.toLocaleString()} of ${processed.fullText.length.toLocaleString()} extracted characters across ${processed.pageCount} pages.)`
      : processed.extractionMethod === 'pdfjs'
        ? ` (${processed.pageCount} page(s) extracted locally.)`
        : '';

  return {
    blocks: [
      {
        type: 'text',
        text: `${label}: "${source.fileName}"${metaNote}\n${trimmed}`,
      },
    ],
    processed,
  };
}
