import {
  FAST_CHAT_MODEL,
  GEMINI_MODEL,
  parseJsonFromModelOutput,
} from './aiService.ts';
import {
  DOC_QA_MAX_OUTPUT_TOKENS,
  getSharedGeminiClient,
  REASONING_MODEL,
  recordAiTiming,
  streamTextInteraction,
  TUTOR_MAX_OUTPUT_TOKENS,
  withTransientRetry,
} from './aiCore.ts';
import {
  buildOptimizedSourceBlocks,
  getCachedDocumentById,
  processDocumentSource,
  retrieveRelevantPassages,
} from './documentProcessor.ts';
import type { SourcePayload } from './toolsService.ts';

function getClient() {
  return getSharedGeminiClient();
}

const BASE_SYSTEM = `You are UnderstandMe, a clear, accurate, multilingual AI understanding and learning platform.
Rules:
1. Always respond strictly in the user's selected language unless asked to preserve original source text.
2. Use simple, plain, everyday wording.
3. Never invent facts, dates, numbers, quotes, or page numbers not present in the source.
4. Clearly state uncertainty or missing information.
5. Never claim to be a doctor, lawyer, or financial advisor.`;

type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

async function sourceToBlocks(source: SourcePayload, label: string): Promise<ContentBlock[]> {
  const { blocks } = await buildOptimizedSourceBlocks(source, label, { maxTextChars: 34_000 });
  return blocks;
}

async function runStructuredJson<T>(
  input: ContentBlock[] | string,
  systemInstruction: string,
  schema: Record<string, unknown>,
  model: string = FAST_CHAT_MODEL,
  thinkingLevel: 'minimal' | 'low' = 'minimal',
): Promise<T> {
  const startedAt = Date.now();
  const ai = getClient();
  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model,
      input,
      system_instruction: `${systemInstruction}\nReturn ONLY valid JSON matching the requested schema. Do not wrap JSON in Markdown code fences.`,
      store: false,
      generation_config: { thinking_level: thinkingLevel },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    }),
  );
  const raw = interaction.output_text?.trim();
  if (!raw) {
    recordAiTiming({
      route: 'upgradeTools.structuredJson',
      model,
      ok: false,
      totalMs: Date.now() - startedAt,
      statusCode: 502,
    });
    const err = new Error('The AI service returned an empty response. Please try again.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }
  recordAiTiming({
    route: 'upgradeTools.structuredJson',
    model,
    ok: true,
    totalMs: Date.now() - startedAt,
  });
  return parseJsonFromModelOutput<T>(raw);
}

// ---------- Feature 1: Ask Your Document ----------
export async function ingestDocumentForQA(payload: {
  source: SourcePayload;
  targetLanguage: string;
  ownerUid?: string;
}) {
  const startedAt = Date.now();
  const processed = await processDocumentSource(payload.source, payload.ownerUid);

  // Scanned/image-only fallback: only then ask Gemini to transcribe readable text
  if (processed.isScannedPdf || payload.source.kind === 'image') {
    const blocks: ContentBlock[] =
      payload.source.kind === 'image' && payload.source.base64Data
        ? [
            { type: 'image', mime_type: payload.source.mimeType, data: payload.source.base64Data },
            { type: 'text', text: `UPLOADED DOCUMENT: "${payload.source.fileName}" (image attached above).` },
          ]
        : [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: payload.source.base64Data ?? '',
            },
            {
              type: 'text',
              text: `UPLOADED DOCUMENT: "${payload.source.fileName}" (scanned/image-based PDF attached above).`,
            },
          ];

    blocks.push({
      type: 'text',
      text: `Read this scanned document/image and prepare it for grounded Q&A.
Return JSON in ${payload.targetLanguage} (except "fullText" which must preserve original readable text with [Page 1] style markers when visible):
- title: clear document title
- detectedLanguage: detected source language
- pageCountLabel: e.g. "3 pages" if visible, else "1 page"
- summary: concise 2-3 sentence overview
- suggestedQuestions: 4 realistic starter questions strictly answerable from this document
- fullText: readable text extracted from the document (up to 18000 chars).`,
    });

    const scannedSchema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        detectedLanguage: { type: 'string' },
        pageCountLabel: { type: 'string' },
        summary: { type: 'string' },
        suggestedQuestions: { type: 'array', items: { type: 'string' } },
        fullText: { type: 'string' },
      },
      required: ['title', 'detectedLanguage', 'pageCountLabel', 'summary', 'suggestedQuestions', 'fullText'],
    };

    const result = await runStructuredJson<{
      title?: string;
      detectedLanguage?: string;
      pageCountLabel?: string;
      summary?: string;
      suggestedQuestions?: unknown;
      fullText?: string;
    }>(blocks, BASE_SYSTEM, scannedSchema, GEMINI_MODEL, 'minimal');

    const fullText = String(result?.fullText ?? '').trim();
    if (!fullText && !result?.summary?.trim()) {
      const err = new Error('Could not extract readable text from this document. Try a clearer file or paste the text directly.');
      (err as Error & { statusCode?: number }).statusCode = 422;
      throw err;
    }

    recordAiTiming({
      route: '/api/ai/ask-document/ingest',
      model: GEMINI_MODEL,
      ok: true,
      totalMs: Date.now() - startedAt,
      extractionMs: processed.extractionMs,
      cacheHit: processed.cacheHit,
    });

    return {
      documentId: processed.documentId,
      title: String(result.title ?? '').trim() || payload.source.fileName,
      detectedLanguage: String(result.detectedLanguage ?? 'Unknown').trim(),
      pageCountLabel: String(result.pageCountLabel ?? '1 page').trim(),
      summary: String(result.summary ?? '').trim(),
      suggestedQuestions: Array.isArray(result.suggestedQuestions)
        ? result.suggestedQuestions.map((q) => String(q ?? '').trim()).filter(Boolean).slice(0, 6)
        : [],
      fullText: fullText.slice(0, 50000),
      extractionMethod: processed.extractionMethod,
    };
  }

  // Fast path: text-based PDF, DOCX, or TXT already extracted locally in milliseconds!
  // Only ask Gemini for the compact metadata (~250 tokens) instead of echoing 45,000 chars.
  const overviewSample = retrieveRelevantPassages(
    processed.fullText,
    'summary overview main points title',
    12_000,
    processed.chunks,
  );

  const metaSchema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      detectedLanguage: { type: 'string' },
      summary: { type: 'string' },
      suggestedQuestions: { type: 'array', items: { type: 'string' } },
    },
    required: ['title', 'detectedLanguage', 'summary', 'suggestedQuestions'],
  };

  const result = await runStructuredJson<{
    title?: string;
    detectedLanguage?: string;
    summary?: string;
    suggestedQuestions?: unknown;
  }>(
    [
      {
        type: 'text',
        text: `DOCUMENT: "${payload.source.fileName}" (${processed.pageCount} page(s), ${processed.fullText.length.toLocaleString()} characters extracted locally)

SAMPLE PASSAGES:
${overviewSample}

Return JSON strictly in ${payload.targetLanguage}:
- title: concise clear document title
- detectedLanguage: primary language detected in the document
- summary: concise 2-3 sentence overview grounded strictly in the passages above
- suggestedQuestions: 4 realistic starter questions strictly answerable from this document`,
      },
    ],
    BASE_SYSTEM,
    metaSchema,
    GEMINI_MODEL,
    'minimal',
  );

  const pageCountLabel =
    processed.pageCount === 1 ? '1 page' : `${processed.pageCount} pages`;

  recordAiTiming({
    route: '/api/ai/ask-document/ingest',
    model: GEMINI_MODEL,
    ok: true,
    totalMs: Date.now() - startedAt,
    extractionMs: processed.extractionMs,
    cacheHit: processed.cacheHit,
  });

  return {
    documentId: processed.documentId,
    title: String(result.title ?? '').trim() || payload.source.fileName,
    detectedLanguage: String(result.detectedLanguage ?? 'Unknown').trim(),
    pageCountLabel,
    summary: String(result.summary ?? '').trim(),
    suggestedQuestions: Array.isArray(result.suggestedQuestions)
      ? result.suggestedQuestions.map((q) => String(q ?? '').trim()).filter(Boolean).slice(0, 6)
      : [],
    fullText: processed.fullText.slice(0, 50000),
    extractionMethod: processed.extractionMethod,
  };
}

export async function streamAskDocumentReply(
  payload: {
    question: string;
    targetLanguage: string;
    documentId?: string;
    documentTitle: string;
    documentText?: string;
    ownerUid?: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  // Prefer full cached server-side text + precomputed chunks when documentId matches
  const cachedDoc =
    payload.documentId && payload.ownerUid
      ? getCachedDocumentById(payload.documentId, payload.ownerUid)
      : null;

  const sourceText = cachedDoc?.fullText || payload.documentText || '';
  if (!sourceText.trim()) {
    onChunk('Please upload or paste a document first so I can answer questions from it.');
    return;
  }

  const relevantPassages = retrieveRelevantPassages(
    sourceText,
    payload.question,
    9500,
    cachedDoc?.chunks,
  );

  const systemInstruction = `${BASE_SYSTEM}

DOCUMENT Q&A GROUNDING RULES:
- Answer strictly in ${payload.targetLanguage}.
- Base EVERY claim exclusively on the relevant document passages below.
- When answering, cite the relevant page marker (e.g., [Page 2]) or section heading if present in the text. Never fabricate page numbers.
- If the answer is NOT present in the provided passages, clearly say: "This information is not mentioned in the uploaded document." (translated naturally into ${payload.targetLanguage}) and do NOT guess or invent external facts.
- Keep answers clear, direct, and well-structured.

DOCUMENT TITLE: ${payload.documentTitle}
RELEVANT DOCUMENT PASSAGES:
${relevantPassages}`;

  const turns = payload.history.slice(-6).map((m) => ({
    type: (m.role === 'user' ? 'user_input' : 'model_output') as 'user_input' | 'model_output',
    content: [{ type: 'text' as const, text: m.content.slice(0, 1800) }],
  }));
  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: payload.question.slice(0, 2500) }],
  });

  await streamTextInteraction({
    model: FAST_CHAT_MODEL,
    thinkingLevel: 'minimal',
    maxOutputTokens: DOC_QA_MAX_OUTPUT_TOKENS,
    systemInstruction,
    input: turns,
    onChunk,
    signal,
    routeLabel: '/api/ai/ask-document/stream',
    fallbackText:
      'I could not answer that from the uploaded document. Please try rephrasing your question.',
  });
}

// ---------- Feature 2: AI Flashcard Generator ----------
export async function generateFlashcardDeck(payload: {
  source: SourcePayload;
  targetLanguage: string;
  cardCount: number;
}) {
  const blocks = await sourceToBlocks(payload.source, 'SOURCE MATERIAL');
  const count = Math.min(Math.max(payload.cardCount, 4), 24);
  blocks.push({
    type: 'text',
    text: `Generate exactly ${count} high-quality study flashcards strictly grounded in the source material above, written in ${payload.targetLanguage}.
Each card must have:
- question: clear, focused prompt on the front
- answer: concise, accurate answer on the back
- hint: short helpful hint without giving away the entire answer
Never invent facts missing from the source.`,
  });

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      cards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
            hint: { type: 'string' },
          },
          required: ['question', 'answer', 'hint'],
        },
      },
    },
    required: ['title', 'cards'],
  };

  const raw = await runStructuredJson<{
    title?: string;
    cards?: Array<{ question?: string; answer?: string; hint?: string }>;
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');

  const cards = Array.isArray(raw?.cards)
    ? raw.cards
        .slice(0, count)
        .map((c, idx) => ({
          id: `card_${idx + 1}`,
          question: String(c?.question ?? '').trim(),
          answer: String(c?.answer ?? '').trim(),
          hint: String(c?.hint ?? '').trim(),
          learned: false,
        }))
        .filter((c) => c.question && c.answer)
    : [];

  if (cards.length === 0) {
    const err = new Error('Could not generate flashcards from this content. Please try clearer or longer text.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    title: String(raw.title ?? '').trim() || `${payload.source.fileName} Flashcards`,
    cards,
  };
}

// ---------- Feature 3: Exam Preparation Mode ----------
export async function generateExamPaper(payload: {
  source: SourcePayload;
  targetLanguage: string;
  questionCount: number;
  difficulty: 'easy' | 'medium' | 'hard';
  includeTypes: Array<'mcq' | 'true_false' | 'short'>;
}) {
  const blocks = await sourceToBlocks(payload.source, 'EXAM SOURCE MATERIAL');
  const count = Math.min(Math.max(payload.questionCount, 3), 20);
  const typeList = payload.includeTypes.length > 0 ? payload.includeTypes : ['mcq', 'true_false', 'short'];

  blocks.push({
    type: 'text',
    text: `Create a rigorous ${payload.difficulty}-difficulty practice exam strictly grounded in the source material above, written in ${payload.targetLanguage}.
Total questions: ${count}.
Allowed question types ONLY: ${typeList.join(', ')}.
Distribute them evenly across the allowed types:
- "mcq": exactly 4 distinct options, "correctAnswer" MUST match one option verbatim.
- "true_false": options ["True", "False"] (localized naturally), "correctAnswer" matches one option verbatim.
- "short": options [] (empty array), "correctAnswer" is the concise model answer.
For every question provide a helpful plain-language "explanation" describing WHY the correct answer is right based strictly on the source.`,
  });

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            type: { type: 'string', enum: ['mcq', 'true_false', 'short'] },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctAnswer: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['id', 'type', 'question', 'options', 'correctAnswer', 'explanation'],
        },
      },
    },
    required: ['title', 'questions'],
  };

  const raw = await runStructuredJson<{
    title?: string;
    questions?: Array<{
      id?: number;
      type?: string;
      question?: string;
      options?: unknown;
      correctAnswer?: string;
      explanation?: string;
    }>;
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');

  const questions = Array.isArray(raw?.questions)
    ? raw.questions
        .slice(0, count)
        .map((q, idx) => {
          const tRaw = String(q?.type ?? '').toLowerCase();
          const type: 'mcq' | 'true_false' | 'short' =
            tRaw === 'true_false' ? 'true_false' : tRaw === 'short' ? 'short' : 'mcq';
          let options = Array.isArray(q?.options)
            ? q.options.map((o) => String(o ?? '').trim()).filter(Boolean)
            : [];
          let correctAnswer = String(q?.correctAnswer ?? '').trim();

          if (type === 'true_false') {
            if (options.length < 2) options = ['True', 'False'];
            if (!correctAnswer) correctAnswer = options[0];
          } else if (type === 'short') {
            options = [];
          } else {
            options = options.filter((o, i, arr) => arr.indexOf(o) === i).slice(0, 4);
            const matched = options.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
            if (matched) correctAnswer = matched;
          }

          return {
            id: idx + 1,
            type,
            question: String(q?.question ?? '').trim(),
            options,
            correctAnswer,
            explanation: String(q?.explanation ?? '').trim() || 'Review the source section for this answer.',
          };
        })
        .filter((q) => q.question && q.correctAnswer)
    : [];

  if (questions.length === 0) {
    const err = new Error('Could not generate exam questions from this material. Please try again with clearer text.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    title: String(raw.title ?? '').trim() || `${payload.source.fileName} Practice Exam`,
    difficulty: payload.difficulty,
    questions,
  };
}

export async function gradeExamShortAnswers(payload: {
  targetLanguage: string;
  items: Array<{
    id: number;
    question: string;
    correctAnswer: string;
    userAnswer: string;
  }>;
}) {
  if (payload.items.length === 0) return { grades: [] };

  const schema = {
    type: 'object',
    properties: {
      grades: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            isCorrect: { type: 'boolean' },
            feedback: { type: 'string' },
          },
          required: ['id', 'isCorrect', 'feedback'],
        },
      },
    },
    required: ['grades'],
  };

  return runStructuredJson<{
    grades: Array<{ id: number; isCorrect: boolean; feedback: string }>;
  }>(
    `Grade these short-answer exam responses fairly in ${payload.targetLanguage}. Accept accurate paraphrases; mark empty or factually wrong responses false and briefly explain the mistake.\n\n${JSON.stringify(payload.items)}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

// ---------- Feature 4: Document Translator ----------
export async function translateDocumentSource(payload: {
  source: SourcePayload;
  sourceLanguage: string;
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'SOURCE TO TRANSLATE');
  const fromLabel =
    payload.sourceLanguage === 'Auto-detect'
      ? 'the automatically detected source language'
      : payload.sourceLanguage;

  blocks.push({
    type: 'text',
    text: `Translate the ENTIRE source document faithfully from ${fromLabel} into ${payload.targetLanguage}.
CRITICAL RULES:
- Preserve ALL headings, lists, paragraph breaks, tables, numbers, dates, and names.
- NEVER silently skip, summarize, or omit any section of the source.
- Return JSON with:
  - title: translated document title
  - detectedSourceLanguage: actual detected source language
  - originalText: complete readable original source text (preserving headings/line breaks)
  - translatedText: complete faithful translation into ${payload.targetLanguage} (preserving Markdown-style headings/line breaks/lists)
  - sections: array of aligned { heading, original, translated } segments so the reader can compare section by section
  - notes: any ambiguity, untranslatable proper nouns, or blurry/incomplete parts (empty string if none).`,
  });

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      detectedSourceLanguage: { type: 'string' },
      originalText: { type: 'string' },
      translatedText: { type: 'string' },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            original: { type: 'string' },
            translated: { type: 'string' },
          },
          required: ['heading', 'original', 'translated'],
        },
      },
      notes: { type: 'string' },
    },
    required: ['title', 'detectedSourceLanguage', 'originalText', 'translatedText', 'sections', 'notes'],
  };

  const raw = await runStructuredJson<{
    title?: string;
    detectedSourceLanguage?: string;
    originalText?: string;
    translatedText?: string;
    sections?: Array<{ heading?: string; original?: string; translated?: string }>;
    notes?: string;
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');

  const translatedText = String(raw?.translatedText ?? '').trim();
  if (!translatedText) {
    const err = new Error('Translation returned empty output. Please try a shorter section or clearer file.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    title: String(raw.title ?? '').trim() || payload.source.fileName,
    detectedSourceLanguage: String(raw.detectedSourceLanguage ?? 'Unknown').trim(),
    targetLanguage: payload.targetLanguage,
    originalText: String(raw.originalText ?? '').trim(),
    translatedText,
    sections: Array.isArray(raw.sections)
      ? raw.sections.map((s) => ({
          heading: String(s?.heading ?? '').trim(),
          original: String(s?.original ?? '').trim(),
          translated: String(s?.translated ?? '').trim(),
        }))
      : [],
    notes: String(raw.notes ?? '').trim(),
  };
}

// ---------- Feature 5: Writing and Grammar Helper ----------
export async function improveWritingContent(payload: {
  text: string;
  task: 'grammar' | 'structure' | 'rewrite' | 'simplify';
  tone: 'professional' | 'friendly' | 'formal' | 'simple';
  targetLanguage: string;
}) {
  const taskDirective: Record<typeof payload.task, string> = {
    grammar: 'Fix all spelling, grammar, punctuation, and tense errors while preserving the author’s meaning.',
    structure: 'Improve sentence flow, clarity, readability, and paragraph structure.',
    rewrite: `Rewrite the text cleanly in a ${payload.tone} tone while keeping every factual detail accurate.`,
    simplify: 'Simplify difficult words and complex sentences into plain, everyday language.',
  };

  const schema = {
    type: 'object',
    properties: {
      improvedText: { type: 'string' },
      summaryOfChanges: { type: 'string' },
      corrections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            original: { type: 'string' },
            corrected: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['original', 'corrected', 'reason'],
        },
      },
      readabilityTips: { type: 'array', items: { type: 'string' } },
    },
    required: ['improvedText', 'summaryOfChanges', 'corrections', 'readabilityTips'],
  };

  return runStructuredJson<{
    improvedText: string;
    summaryOfChanges: string;
    corrections: Array<{ original: string; corrected: string; reason: string }>;
    readabilityTips: string[];
  }>(
    `Output language: ${payload.targetLanguage}.\nTask: ${taskDirective[payload.task]}\nDesired tone: ${payload.tone}.\n\nORIGINAL TEXT:\n${payload.text.slice(0, 25000)}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

// ---------- Feature 8: OCR Scanner ----------
export async function scanDocumentOcr(payload: {
  source: SourcePayload;
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'IMAGE OR SCANNED PDF');
  blocks.push({
    type: 'text',
    text: `Perform careful Optical Character Recognition (OCR) on the image or scanned PDF above.
Support both printed text and handwriting when readable.
CRITICAL:
- Preserve original wording, layout, line breaks, and numbers accurately in "extractedText". Do NOT silently alter or fabricate unreadable text.
- Whenever a word, digit, signature, or handwritten line is blurry, faded, cropped, or uncertain, mark it inline like [unclear] AND list it in "uncertainSegments" with an honest explanation.
- Write "summary", "confidenceNote", and explanations inside "uncertainSegments" in ${payload.targetLanguage}.`,
  });

  const schema = {
    type: 'object',
    properties: {
      detectedScriptOrLanguage: { type: 'string' },
      contentType: { type: 'string', description: 'e.g., Printed document, Handwritten note, Mixed print & handwriting, Receipt/Form' },
      confidenceLevel: { type: 'string', enum: ['high', 'medium', 'low'] },
      confidenceNote: { type: 'string' },
      extractedText: { type: 'string' },
      uncertainSegments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            excerpt: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['excerpt', 'reason'],
        },
      },
    },
    required: [
      'detectedScriptOrLanguage',
      'contentType',
      'confidenceLevel',
      'confidenceNote',
      'extractedText',
      'uncertainSegments',
    ],
  };

  return runStructuredJson<{
    detectedScriptOrLanguage: string;
    contentType: string;
    confidenceLevel: 'high' | 'medium' | 'low';
    confidenceNote: string;
    extractedText: string;
    uncertainSegments: Array<{ excerpt: string; reason: string }>;
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');
}

// ---------- Feature 9: Smart Summary Length ----------
export type SummaryMode =
  | '30_sec'
  | '1_min'
  | 'short'
  | 'detailed'
  | 'bullet_points'
  | 'beginner';

const SUMMARY_MODE_DIRECTIVES: Record<SummaryMode, string> = {
  '30_sec': 'Produce an ultra-crisp 30-second summary (~60–80 words) capturing only the single most essential message and key takeaway.',
  '1_min': 'Produce a balanced 1-minute summary (~130–170 words) covering main ideas, context, and outcome clearly.',
  short: 'Produce a short 1-paragraph summary (3–5 clear sentences).',
  detailed: 'Produce a thorough multi-paragraph detailed summary covering every major section, date, condition, and nuance present in the source.',
  bullet_points: 'Produce a structured bullet-point summary with crisp, scannable takeaways grouped logically.',
  beginner: 'Produce a warm, beginner-friendly explanation using simple everyday vocabulary and short sentences so someone completely new to the topic understands easily.',
};

export async function generateSmartSummary(payload: {
  source: SourcePayload;
  mode: SummaryMode;
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'SOURCE TO SUMMARIZE');
  blocks.push({
    type: 'text',
    text: `Summarize the source material above strictly in ${payload.targetLanguage}.\nMode: ${SUMMARY_MODE_DIRECTIVES[payload.mode]}\nNever invent facts, numbers, or rules absent from the source.`,
  });

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summaryText: { type: 'string' },
      keyTakeaways: { type: 'array', items: { type: 'string' } },
      estimatedReadTime: { type: 'string' },
    },
    required: ['title', 'summaryText', 'keyTakeaways', 'estimatedReadTime'],
  };

  return runStructuredJson<{
    title: string;
    summaryText: string;
    keyTakeaways: string[];
    estimatedReadTime: string;
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');
}

// ---------- Feature 10: Personal AI Tutor ----------
export async function streamAiTutorReply(
  payload: {
    question: string;
    targetLanguage: string;
    level: 'beginner' | 'school' | 'college' | 'professional';
    subject?: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const ai = getClient();
  const levelGuide: Record<typeof payload.level, string> = {
    beginner: 'Complete beginner — use very simple words, short sentences, and everyday home/life analogies.',
    school: 'School student — clear explanations with relatable examples, step-by-step logic, and gentle checks.',
    college: 'College student — thorough concepts, structured reasoning, accurate terminology explained clearly.',
    professional: 'Working professional — concise, practical, applied insight with real-world examples.',
  };

  const systemInstruction = `You are UnderstandMe's Personal AI Tutor — a warm, patient, encouraging teacher.
Rules:
1. Reply strictly in ${payload.targetLanguage} (supports English, Hindi, Gujarati, and more naturally).
2. Learning level: ${levelGuide[payload.level]}
${payload.subject?.trim() ? `3. Current study subject/topic: ${payload.subject.trim().slice(0, 120)}` : ''}
4. Break difficult concepts into bite-sized steps with concrete examples or analogies.
5. If the student made a mistake in their answer, gently praise their effort, clearly explain WHY it was wrong, and guide them to the right idea.
6. Whenever helpful at the end of an explanation, include 1 short practice question to check understanding.
7. Never invent unverified statistics or claim to be a medical, legal, or financial professional.`;

  const turns = payload.history.slice(-6).map((m) => ({
    type: (m.role === 'user' ? 'user_input' : 'model_output') as 'user_input' | 'model_output',
    content: [{ type: 'text' as const, text: m.content.slice(0, 1800) }],
  }));
  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: payload.question.slice(0, 2500) }],
  });

  await streamTextInteraction({
    model: FAST_CHAT_MODEL,
    thinkingLevel: 'minimal',
    maxOutputTokens: TUTOR_MAX_OUTPUT_TOKENS,
    systemInstruction,
    input: turns,
    onChunk,
    signal,
    routeLabel: '/api/ai/tutor/stream',
    fallbackText: 'Let’s try that again! Could you tell me which part you’d like me to explain?',
  });
}
