import dns from 'node:dns/promises';
import net from 'node:net';
import {
  CHAT_MAX_OUTPUT_TOKENS,
  FAST_CHAT_MODEL,
  GEMINI_MODEL,
  parseJsonFromModelOutput,
} from './aiService.ts';
import {
  getSharedGeminiClient,
  recordAiTiming,
  streamTextInteraction,
  withTransientRetry,
} from './aiCore.ts';
import {
  buildOptimizedSourceBlocks,
  retrieveRelevantPassages,
} from './documentProcessor.ts';

function getClient() {
  return getSharedGeminiClient();
}

const BASE_SYSTEM = `You are UnderstandMe, a clear, accurate, multilingual educational assistant.
Rules:
1. Always respond strictly in the user's selected target language.
2. Use simple, plain, everyday wording.
3. Stick strictly to facts present in the source material. Never invent dates, numbers, qualifications, or rules.
4. Clearly note when information is missing or uncertain.
5. Never claim to be a doctor, lawyer, or financial advisor.`;

export interface SourcePayload {
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}

type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'video'; mime_type: string; data: string };

async function sourceToBlocks(source: SourcePayload, label: string): Promise<ContentBlock[]> {
  const { blocks } = await buildOptimizedSourceBlocks(source, label, { maxTextChars: 34_000 });
  return blocks;
}

async function runStructuredJson<T>(
  input: ContentBlock[] | string,
  systemInstruction: string,
  schema: Record<string, unknown>,
  thinkingLevel: 'minimal' | 'low' = 'minimal',
  model: string = GEMINI_MODEL,
): Promise<T> {
  const startedAt = Date.now();
  const ai = getClient();
  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model,
      input,
      system_instruction: `${systemInstruction}\nReturn ONLY valid JSON matching the requested schema. Do not wrap JSON in Markdown code fences or add extra commentary.`,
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
      route: 'toolsService.structuredJson',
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
    route: 'toolsService.structuredJson',
    model,
    ok: true,
    totalMs: Date.now() - startedAt,
  });
  return parseJsonFromModelOutput<T>(raw);
}

export interface StandaloneChatPayload {
  question: string;
  targetLanguage: string;
  documentContext?: {
    title: string;
    summary?: string;
    explanation?: string;
    extractedText?: string;
  };
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}

function buildStandaloneChatRequest(payload: StandaloneChatPayload) {
  const ctxParts: string[] = [];
  if (payload.documentContext) {
    ctxParts.push(`Title: ${payload.documentContext.title}`);
    if (payload.documentContext.summary) {
      ctxParts.push(`Summary: ${payload.documentContext.summary}`);
    }
    if (payload.documentContext.explanation) {
      ctxParts.push(`Explanation: ${payload.documentContext.explanation.slice(0, 6000)}`);
    }
    if (payload.documentContext.extractedText) {
      const relevant = retrieveRelevantPassages(
        payload.documentContext.extractedText,
        payload.question,
        4200,
      );
      ctxParts.push(`Relevant Text: ${relevant}`);
    }
  }

  const hasDocument = ctxParts.length > 0;
  const systemInstruction = hasDocument
    ? `${BASE_SYSTEM}
Reply strictly in ${payload.targetLanguage}.
Be short, clear, and direct: default to 2–4 plain sentences or up to 5 concise bullets (under ~150 words unless the user explicitly asks for more detail).
Avoid filler intros, repeated points, and excessive markdown formatting.

SELECTED DOCUMENT CONTEXT (ground answers strictly in this source when relevant; say briefly if a detail is missing):
${ctxParts.join('\n')}`
    : `You are UnderstandMe, a clear, accurate, multilingual educational assistant.
Reply strictly in ${payload.targetLanguage}.
Use simple, plain, everyday wording.
Be short, clear, and direct: default to 2–4 plain sentences or up to 5 concise bullets (under ~150 words unless the user explicitly asks for more detail).
Avoid filler intros, repeated points, and excessive markdown formatting.
Never invent specific facts or claim to be a doctor, lawyer, or financial advisor.`;

  const turns = payload.history.slice(-6).map((m) => ({
    type: (m.role === 'user' ? 'user_input' : 'model_output') as 'user_input' | 'model_output',
    content: [{ type: 'text' as const, text: m.content.slice(0, 1500) }],
  }));
  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: payload.question.slice(0, 2500) }],
  });

  return { systemInstruction, turns };
}

export async function generateStandaloneChat(payload: StandaloneChatPayload): Promise<string> {
  const startedAt = Date.now();
  const ai = getClient();
  const { systemInstruction, turns } = buildStandaloneChatRequest(payload);

  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model: FAST_CHAT_MODEL,
      input: turns,
      system_instruction: systemInstruction,
      store: false,
      generation_config: {
        thinking_level: 'minimal',
        max_output_tokens: CHAT_MAX_OUTPUT_TOKENS,
      },
    }),
  );

  recordAiTiming({
    route: '/api/ai/assistant-chat',
    model: FAST_CHAT_MODEL,
    ok: true,
    totalMs: Date.now() - startedAt,
  });

  return interaction.output_text?.trim() || 'Could not generate a response right now.';
}

export async function streamStandaloneChat(
  payload: StandaloneChatPayload,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { systemInstruction, turns } = buildStandaloneChatRequest(payload);
  await streamTextInteraction({
    model: FAST_CHAT_MODEL,
    thinkingLevel: 'minimal',
    maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
    systemInstruction,
    input: turns,
    onChunk,
    signal,
    routeLabel: '/api/ai/assistant-chat/stream',
    fallbackText: 'Could not generate a response right now.',
  });
}

// ---------- 2. Quiz Generator ----------
export async function generateQuizFromSource(payload: {
  source: SourcePayload;
  targetLanguage: string;
  questionCount: number;
  difficulty: 'easy' | 'medium' | 'hard';
}) {
  const blocks = await sourceToBlocks(payload.source, 'SOURCE MATERIAL');
  const count = Math.min(Math.max(payload.questionCount, 3), 15);
  blocks.push({
    type: 'text',
    text: `Create a study quiz strictly grounded in the source material above, written in ${payload.targetLanguage} at ${payload.difficulty} difficulty.
Include a balanced mix of:
- Multiple-choice questions ("mcq") with exactly 4 options
- True or False questions ("true_false") with options ["True", "False"] (localized naturally)
- Short-answer questions ("short") with empty options []
Total questions: ${count}.
For every question, provide the exact correctAnswer and a concise plain-language explanation grounded in the source. Do not invent facts outside the source.`,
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

  const rawQuiz = await runStructuredJson<{
    title?: string;
    questions?: Array<{
      id?: number;
      type?: string;
      question?: string;
      options?: unknown;
      correctAnswer?: string;
      explanation?: string;
    }>;
  }>(
    blocks,
    `${BASE_SYSTEM}\n6. Return ONLY valid JSON matching the requested schema. Do not wrap JSON in Markdown code fences or add extra commentary.`,
    schema,
    'minimal',
    FAST_CHAT_MODEL,
  );

  if (!Array.isArray(rawQuiz?.questions) || rawQuiz.questions.length === 0) {
    const err = new Error(
      'Could not generate quiz questions from this source. Please try again with clearer or more detailed text.',
    );
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const normalizedQuestions = rawQuiz.questions
    .slice(0, count)
    .map((q, idx) => {
      const rawType = String(q?.type ?? '').toLowerCase();
      const type: 'mcq' | 'true_false' | 'short' =
        rawType === 'true_false' ? 'true_false' : rawType === 'short' ? 'short' : 'mcq';

      const question = String(q?.question ?? '').trim();
      const explanation = String(q?.explanation ?? '').trim();
      let options = Array.isArray(q?.options)
        ? q.options.map((opt) => String(opt ?? '').trim()).filter(Boolean)
        : [];
      let correctAnswer = String(q?.correctAnswer ?? '').trim();

      if (type === 'true_false') {
        if (options.length < 2) {
          options = ['True', 'False'];
        }
        if (!correctAnswer) {
          correctAnswer = options[0];
        }
      } else if (type === 'short') {
        options = [];
      } else if (type === 'mcq') {
        // Deduplicate accidental repeated options while keeping order
        options = options.filter((opt, i, arr) => arr.indexOf(opt) === i).slice(0, 4);
        if (correctAnswer && options.length > 0) {
          const exactMatch = options.find(
            (opt) => opt.toLowerCase() === correctAnswer.toLowerCase(),
          );
          if (exactMatch) {
            correctAnswer = exactMatch;
          }
        }
      }

      return {
        id: idx + 1,
        type,
        question,
        options,
        correctAnswer,
        explanation: explanation || 'Check the source material for more detail on this answer.',
      };
    })
    .filter((q) => q.question.length > 0 && q.correctAnswer.length > 0);

  if (normalizedQuestions.length === 0) {
    const err = new Error(
      'Generated quiz questions were incomplete. Please try again with a clearer source.',
    );
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    title: String(rawQuiz.title ?? '').trim() || `${payload.source.fileName} Quiz`,
    questions: normalizedQuestions,
  };
}

// ---------- 3. Presentation Maker ----------
export async function generatePresentationDeck(payload: {
  source?: SourcePayload;
  topic?: string;
  targetLanguage: string;
  slideCount: number;
}) {
  const slideCount = Math.min(Math.max(payload.slideCount, 3), 12);
  let blocks: ContentBlock[] = [];
  if (payload.source) {
    blocks = await sourceToBlocks(payload.source, 'SOURCE MATERIAL');
  } else if (payload.topic?.trim()) {
    blocks.push({ type: 'text', text: `PRESENTATION TOPIC: ${payload.topic.trim().slice(0, 1000)}` });
  } else {
    const err = new Error('Provide either a source document or a presentation topic.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  blocks.push({
    type: 'text',
    text: `Create a clean, well-paced ${slideCount}-slide presentation outline in ${payload.targetLanguage}.
Slide 1 should introduce the title and main focus. The final slide should summarize key takeaways.
Keep 3 to 5 short, scannable bullet points per slide and concise speaker notes. Never invent unverified statistics or fake quotes.`,
  });

  const schema = {
    type: 'object',
    properties: {
      deckTitle: { type: 'string' },
      subtitle: { type: 'string' },
      slides: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            slideNumber: { type: 'integer' },
            title: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' } },
            speakerNotes: { type: 'string' },
          },
          required: ['slideNumber', 'title', 'bullets', 'speakerNotes'],
        },
      },
    },
    required: ['deckTitle', 'subtitle', 'slides'],
  };

  const deck = await runStructuredJson<{
    deckTitle?: string;
    subtitle?: string;
    slides?: Array<{
      slideNumber?: number;
      title?: string;
      bullets?: unknown;
      speakerNotes?: string;
    }>;
  }>(blocks, BASE_SYSTEM, schema);

  const slides = Array.isArray(deck?.slides)
    ? deck.slides
        .slice(0, slideCount)
        .map((s, idx) => ({
          slideNumber: idx + 1,
          title: String(s?.title ?? '').trim() || `Slide ${idx + 1}`,
          bullets: Array.isArray(s?.bullets)
            ? s.bullets.map((b) => String(b ?? '').trim()).filter(Boolean)
            : [],
          speakerNotes: String(s?.speakerNotes ?? '').trim(),
        }))
        .filter((s) => s.title || s.bullets.length > 0)
    : [];

  if (slides.length === 0) {
    const err = new Error('Could not build presentation slides from this input. Please try again.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    deckTitle: String(deck?.deckTitle ?? '').trim() || 'Presentation',
    subtitle: String(deck?.subtitle ?? '').trim(),
    slides,
  };
}

// ---------- 4. Resume Helper ----------
export async function analyzeResumeContent(payload: {
  source: SourcePayload;
  targetRole?: string;
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'RESUME');
  blocks.push({
    type: 'text',
    text: `Review the resume above and respond in ${payload.targetLanguage}.${
      payload.targetRole?.trim() ? ` Target role context: ${payload.targetRole.trim().slice(0, 200)}.` : ''
    }
CRITICAL: Never invent qualifications, degrees, companies, dates, metrics, or skills that are not already in the resume. Suggest wording improvements using placeholders like [add measurable result] when the user should supply real numbers.`,
  });

  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      strengths: { type: 'array', items: { type: 'string' } },
      improvements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            area: { type: 'string' },
            suggestion: { type: 'string' },
            exampleRewrite: { type: 'string' },
          },
          required: ['area', 'suggestion', 'exampleRewrite'],
        },
      },
      interviewQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            whyAsked: { type: 'string' },
          },
          required: ['question', 'whyAsked'],
        },
      },
      missingDetailsToConsider: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'strengths', 'improvements', 'interviewQuestions', 'missingDetailsToConsider'],
  };

  return runStructuredJson<{
    summary: string;
    strengths: string[];
    improvements: Array<{ area: string; suggestion: string; exampleRewrite: string }>;
    interviewQuestions: Array<{ question: string; whyAsked: string }>;
    missingDetailsToConsider: string[];
  }>(blocks, BASE_SYSTEM, schema);
}

// ---------- 5. Document Comparison ----------
export async function compareTwoDocuments(payload: {
  docA: SourcePayload;
  docB: SourcePayload;
  targetLanguage: string;
}) {
  const blocksA = await sourceToBlocks(payload.docA, 'DOCUMENT A');
  const blocksB = await sourceToBlocks(payload.docB, 'DOCUMENT B');
  const blocks: ContentBlock[] = [
    ...blocksA,
    ...blocksB,
    {
      type: 'text',
      text: `Compare Document A ("${payload.docA.fileName}") and Document B ("${payload.docB.fileName}") accurately in ${payload.targetLanguage}.
Highlight:
- overview: concise summary of how the two compare
- commonPoints: key facts or terms present in both
- differences: clear side-by-side differences
- changedSections: specific topics or sections where wording, amounts, dates, or obligations changed
- importantChanges: the most critical changes the reader should pay attention to
Never invent differences or facts absent from the documents.`,
    },
  ];

  const schema = {
    type: 'object',
    properties: {
      overview: { type: 'string' },
      commonPoints: { type: 'array', items: { type: 'string' } },
      differences: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            documentA: { type: 'string' },
            documentB: { type: 'string' },
          },
          required: ['topic', 'documentA', 'documentB'],
        },
      },
      changedSections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            section: { type: 'string' },
            changeSummary: { type: 'string' },
          },
          required: ['section', 'changeSummary'],
        },
      },
      importantChanges: { type: 'array', items: { type: 'string' } },
    },
    required: ['overview', 'commonPoints', 'differences', 'changedSections', 'importantChanges'],
  };

  return runStructuredJson<{
    overview: string;
    commonPoints: string[];
    differences: Array<{ topic: string; documentA: string; documentB: string }>;
    changedSections: Array<{ section: string; changeSummary: string }>;
    importantChanges: string[];
  }>(blocks, BASE_SYSTEM, schema);
}

// ---------- 6. Mind Map ----------
export async function generateMindMapTree(payload: {
  source: SourcePayload;
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'SOURCE MATERIAL');
  blocks.push({
    type: 'text',
    text: `Organize the key ideas of the source material above into a clean visual mind map tree in ${payload.targetLanguage}.
Return 1 centralTopic, and 3 to 6 main branches. Each branch must have 2 to 4 concise child points (short phrases, 3-8 words each). Stick strictly to ideas actually present in the source.`,
  });

  const schema = {
    type: 'object',
    properties: {
      centralTopic: { type: 'string' },
      summary: { type: 'string' },
      branches: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            note: { type: 'string' },
            children: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'note', 'children'],
        },
      },
    },
    required: ['centralTopic', 'summary', 'branches'],
  };

  const raw = await runStructuredJson<{
    centralTopic?: string;
    summary?: string;
    branches?: Array<{ title?: string; note?: string; children?: unknown }>;
  }>(blocks, BASE_SYSTEM, schema);

  const branches = Array.isArray(raw?.branches)
    ? raw.branches
        .slice(0, 8)
        .map((b) => ({
          title: String(b?.title ?? '').trim(),
          note: String(b?.note ?? '').trim(),
          children: Array.isArray(b?.children)
            ? b.children.map((c) => String(c ?? '').trim()).filter(Boolean)
            : [],
        }))
        .filter((b) => b.title.length > 0)
    : [];

  if (branches.length === 0) {
    const err = new Error('Could not extract mind map branches from this source. Please try clearer text.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    centralTopic: String(raw?.centralTopic ?? '').trim() || payload.source.fileName,
    summary: String(raw?.summary ?? '').trim(),
    branches,
  };
}

// ---------- 7. Video Explainer ----------
export async function explainVideoSource(payload: {
  mode: 'upload' | 'transcript';
  fileName: string;
  mimeType?: string;
  base64Data?: string;
  transcript?: string;
  targetLanguage: string;
}) {
  const blocks: ContentBlock[] = [];
  if (payload.mode === 'upload' && payload.base64Data && payload.mimeType) {
    blocks.push({
      type: 'video',
      mime_type: payload.mimeType,
      data: payload.base64Data,
    });
    blocks.push({
      type: 'text',
      text: `Analyze this video ("${payload.fileName}") and explain it clearly in ${payload.targetLanguage}. Include timestamps ONLY where clearly identifiable; never invent timestamps.`,
    });
  } else if (payload.transcript?.trim()) {
    blocks.push({
      type: 'text',
      text: `Explain this video transcript/notes ("${payload.fileName}") clearly in ${payload.targetLanguage}. Include timestamps ONLY if they appear in the transcript; otherwise leave the timestamp list empty.\n\n--- TRANSCRIPT ---\n${payload.transcript.slice(0, 50000)}`,
    });
  } else {
    const err = new Error('Please upload a supported video file or paste a transcript.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      topics: { type: 'array', items: { type: 'string' } },
      keyPoints: { type: 'array', items: { type: 'string' } },
      timestamps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            time: { type: 'string' },
            topic: { type: 'string' },
          },
          required: ['time', 'topic'],
        },
      },
      notes: { type: 'string' },
    },
    required: ['title', 'summary', 'topics', 'keyPoints', 'timestamps', 'notes'],
  };

  return runStructuredJson<{
    title: string;
    summary: string;
    topics: string[];
    keyPoints: string[];
    timestamps: Array<{ time: string; topic: string }>;
    notes: string;
  }>(blocks, BASE_SYSTEM, schema);
}

// ---------- 8. Website Explainer (SSRF-Safe Fetch + Gemini Explanation) ----------
function isBlockedIpAddress(ip: string): boolean {
  const clean = ip.toLowerCase();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe80') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) return true;
    if (clean.startsWith('ff')) return true;
    if (clean.startsWith('::ffff:')) {
      return isBlockedIpAddress(clean.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    const err = new Error('Please enter a valid URL starting with https:// or http://.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    const err = new Error('Only public http:// and https:// URLs are supported.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    const err = new Error('That address is not a public website and cannot be fetched.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  if (net.isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      const err = new Error('Private or local network addresses cannot be accessed.');
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }
    return parsed;
  }

  let lookups: Array<{ address: string }>;
  try {
    lookups = await dns.lookup(hostname, { all: true });
  } catch {
    const err = new Error('Could not resolve that domain name. Please check the URL and try again.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  if (!lookups.length || lookups.some((entry) => isBlockedIpAddress(entry.address))) {
    const err = new Error('This domain resolves to a restricted network address and cannot be fetched.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  return parsed;
}

export function htmlToReadableText(html: string): { pageTitle: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 200)
    : '';

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { pageTitle, text: stripped.slice(0, 45000) };
}

export async function fetchPublicWebsiteHtml(rawUrl: string): Promise<{ finalUrl: string; html: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const valid = await validatePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    let response: Response;
    try {
      response = await fetch(valid.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'UnderstandMeBot/1.0 (Readable Page Explainer)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8',
        },
      });
    } catch {
      const err = new Error('This website could not be reached or timed out.');
      (err as Error & { statusCode?: number }).statusCode = 502;
      throw err;
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, valid).toString();
      continue;
    }

    if (!response.ok) {
      const err = new Error(
        `This website returned HTTP ${response.status} and could not be explained automatically. It may block automated readers or require login.`,
      );
      (err as Error & { statusCode?: number }).statusCode = 422;
      throw err;
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('text/plain') && !contentType.includes('xhtml')) {
      const err = new Error('That URL does not point to a readable web page or text document.');
      (err as Error & { statusCode?: number }).statusCode = 415;
      throw err;
    }

    const rawText = await response.text();
    return { finalUrl: valid.toString(), html: rawText.slice(0, 1_500_000) };
  }

  const err = new Error('Too many redirects while trying to access that website.');
  (err as Error & { statusCode?: number }).statusCode = 422;
  throw err;
}

export async function explainWebsiteUrl(payload: { url: string; targetLanguage: string }) {
  const { finalUrl, html } = await fetchPublicWebsiteHtml(payload.url);
  const { pageTitle, text } = htmlToReadableText(html);

  if (text.length < 80) {
    const err = new Error(
      'This website did not expose enough readable text (it may require JavaScript or sign-in). Try copying the page text into Document Explainer instead.',
    );
    (err as Error & { statusCode?: number }).statusCode = 422;
    throw err;
  }

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      explanation: { type: 'string' },
      keyPoints: { type: 'array', items: { type: 'string' } },
      difficultTerms: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            term: { type: 'string' },
            meaning: { type: 'string' },
          },
          required: ['term', 'meaning'],
        },
      },
      uncertaintyNotes: { type: 'string' },
    },
    required: ['title', 'summary', 'explanation', 'keyPoints', 'difficultTerms', 'uncertaintyNotes'],
  };

  const result = await runStructuredJson<{
    title: string;
    summary: string;
    explanation: string;
    keyPoints: string[];
    difficultTerms: Array<{ term: string; meaning: string }>;
    uncertaintyNotes: string;
  }>(
    `Explain the following public web page content strictly in ${payload.targetLanguage}.\nURL: ${finalUrl}\nPage Title: ${pageTitle || 'Untitled'}\n\n--- ACCESSIBLE TEXT ---\n${text}`,
    BASE_SYSTEM,
    schema,
  );

  return { ...result, url: finalUrl, originalTitle: pageTitle };
}

// ---------- 9. Smart Form Assistant ----------
export async function analyzeFormDocument(payload: {
  source: SourcePayload;
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'FORM SOURCE');
  blocks.push({
    type: 'text',
    text: `Analyze this form carefully in ${payload.targetLanguage}. Explain what the form is for, then list each visible field or section explaining:
- label: exact field or section label
- required: "required", "optional", or "unclear" (never guess!)
- whatToEnter: plain-language guide on what information belongs there
- tip: common mistake to avoid or helpful formatting hint
Remember: never claim to submit forms automatically.`,
  });

  const schema = {
    type: 'object',
    properties: {
      formTitle: { type: 'string' },
      purpose: { type: 'string' },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            required: { type: 'string', enum: ['required', 'optional', 'unclear'] },
            whatToEnter: { type: 'string' },
            tip: { type: 'string' },
          },
          required: ['label', 'required', 'whatToEnter', 'tip'],
        },
      },
      generalTips: { type: 'array', items: { type: 'string' } },
      documentsYouMayNeed: { type: 'array', items: { type: 'string' } },
    },
    required: ['formTitle', 'purpose', 'fields', 'generalTips', 'documentsYouMayNeed'],
  };

  return runStructuredJson<{
    formTitle: string;
    purpose: string;
    fields: Array<{
      label: string;
      required: 'required' | 'optional' | 'unclear';
      whatToEnter: string;
      tip: string;
    }>;
    generalTips: string[];
    documentsYouMayNeed: string[];
  }>(blocks, BASE_SYSTEM, schema);
}

// ---------- 10. AI Study Mode ----------
export async function generateStudyGuide(payload: {
  source?: SourcePayload;
  topic?: string;
  targetLanguage: string;
}) {
  let blocks: ContentBlock[] = [];
  if (payload.source) {
    blocks = await sourceToBlocks(payload.source, 'STUDY MATERIAL');
  } else if (payload.topic?.trim()) {
    blocks.push({
      type: 'text',
      text: `STUDY TOPIC: ${payload.topic.trim().slice(0, 1500)}`,
    });
  } else {
    const err = new Error('Please enter a study topic or upload/paste study material.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  blocks.push({
    type: 'text',
    text: `Create a clear, structured, easy-to-learn study guide strictly in ${payload.targetLanguage}.
If source material is provided, stick faithfully to it and explain complex ideas in plain, everyday words.
If only a topic is provided, give accurate, well-established educational fundamentals without inventing doubtful statistics.
Include:
- title: clear study guide title
- overview: friendly plain-language introduction (2-3 short sentences)
- quickSummary: concise takeaway recap (2-3 sentences)
- sections: 3 to 6 organized sections, each with heading, clear plain-language explanation, and 2 to 4 concise keyPoints
- keyConcepts: 4 to 8 important terms/concepts with simple, memorable definitions
- studyNotes: 4 to 8 crisp bullet-style revision notes for quick memorization
- followUpSuggestions: 3 to 4 short, relevant follow-up questions a student would ask next (under 12 words each)`,
  });

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      overview: { type: 'string' },
      quickSummary: { type: 'string' },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            explanation: { type: 'string' },
            keyPoints: { type: 'array', items: { type: 'string' } },
          },
          required: ['heading', 'explanation', 'keyPoints'],
        },
      },
      keyConcepts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            term: { type: 'string' },
            definition: { type: 'string' },
          },
          required: ['term', 'definition'],
        },
      },
      studyNotes: { type: 'array', items: { type: 'string' } },
      followUpSuggestions: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'title',
      'overview',
      'quickSummary',
      'sections',
      'keyConcepts',
      'studyNotes',
      'followUpSuggestions',
    ],
  };

  const raw = await runStructuredJson<{
    title?: string;
    overview?: string;
    quickSummary?: string;
    sections?: Array<{ heading?: string; explanation?: string; keyPoints?: unknown }>;
    keyConcepts?: Array<{ term?: string; definition?: string }>;
    studyNotes?: unknown;
    followUpSuggestions?: unknown;
  }>(blocks, BASE_SYSTEM, schema, 'minimal', FAST_CHAT_MODEL);

  const sections = Array.isArray(raw?.sections)
    ? raw.sections
        .map((s) => ({
          heading: String(s?.heading ?? '').trim(),
          explanation: String(s?.explanation ?? '').trim(),
          keyPoints: Array.isArray(s?.keyPoints)
            ? s.keyPoints.map((p) => String(p ?? '').trim()).filter(Boolean)
            : [],
        }))
        .filter((s) => s.heading || s.explanation)
    : [];

  const keyConcepts = Array.isArray(raw?.keyConcepts)
    ? raw.keyConcepts
        .map((c) => ({
          term: String(c?.term ?? '').trim(),
          definition: String(c?.definition ?? '').trim(),
        }))
        .filter((c) => c.term && c.definition)
    : [];

  const studyNotes = Array.isArray(raw?.studyNotes)
    ? raw.studyNotes.map((n) => String(n ?? '').trim()).filter(Boolean)
    : [];

  const followUpSuggestions = Array.isArray(raw?.followUpSuggestions)
    ? raw.followUpSuggestions.map((q) => String(q ?? '').trim()).filter(Boolean).slice(0, 5)
    : [];

  if (sections.length === 0 && !raw?.overview?.trim()) {
    const err = new Error('Could not generate a study guide from this input. Please try again.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    title: String(raw?.title ?? '').trim() || payload.topic?.trim() || payload.source?.fileName || 'Study Guide',
    overview: String(raw?.overview ?? '').trim(),
    quickSummary: String(raw?.quickSummary ?? '').trim(),
    sections,
    keyConcepts,
    studyNotes,
    followUpSuggestions,
  };
}

