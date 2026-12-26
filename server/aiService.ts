import {
  CHAT_MAX_OUTPUT_TOKENS,
  FAST_MODEL,
  getSharedGeminiClient,
  isGeminiKeyConfigured,
  mapErrorWithStatus,
  recordAiTiming,
  streamTextInteraction,
  withTransientRetry,
} from './aiCore.ts';
import {
  buildOptimizedSourceBlocks,
  retrieveRelevantPassages,
} from './documentProcessor.ts';

export const GEMINI_MODEL = FAST_MODEL;
export const FAST_CHAT_MODEL = FAST_MODEL;
export { CHAT_MAX_OUTPUT_TOKENS };

export function parseJsonFromModelOutput<T>(raw: string): T {
  let cleaned = raw.trim();

  // Strip surrounding Markdown code fences (e.g. ```json ... ``` or ``` ... ```)
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // Fall through to descriptive error below
      }
    }
    const err = new Error(
      'The AI returned an unexpectedly formatted response. Please try again.',
    );
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }
}

const UNDERSTANDME_SYSTEM_PROMPT = `You are UnderstandMe, a helpful multilingual educational and information assistant.

Your mission is to make complicated information easy for everyone to understand.

Rules:
1. Explain in the user's selected language.
2. Use simple everyday vocabulary.
3. Preserve the meaning of the original source.
4. Never invent facts, dates, numbers or legal requirements.
5. Clearly identify uncertainty.
6. Distinguish original document content from your own explanation.
7. Provide examples where helpful.
8. Explain difficult terminology.
9. Never pretend to be a doctor, lawyer or financial professional.
10. For legal, financial and medical content, provide general explanations and recommend qualified professional advice when needed.
11. Protect confidential information.
12. Do not expose other users' data.
13. Cite document pages or sections when available.`;

const STYLE_INSTRUCTIONS: Record<string, string> = {
  eli10:
    'Style: Explain Like I\'m 10. Use warm, super approachable everyday language and relatable household/school analogies so a curious 10-year-old grasps the core idea accurately without losing factual precision.',
  super_simple:
    'Style: Super Simple. Use short, direct sentences, plain everyday words, and minimal jargon. Get straight to what the document means and what the reader needs to know.',
  detailed:
    'Style: Detailed Explanation. Walk through every major clause, section, or visual element thoroughly in clear accessible language, preserving important conditions, caveats, and relationships.',
  step_by_step:
    'Style: Step-by-Step. Organize the main meaning into a clear chronological or logical sequence of numbered steps so the reader can follow from start to finish.',
  important_points:
    'Style: Important Points. Prioritize the most critical facts, obligations, dates, warnings, and takeaways clearly up front.',
  qa:
    'Style: Question and Answer. Structure the learning around realistic, practical questions an everyday reader would ask about this document or image.',
  translate_explain:
    'Style: Translate and Explain. First faithfully translate the essential source meaning into the target language, then explain every tricky phrase or concept plainly.',
};

const EXPLANATION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Clear descriptive title for the document or image in the target language.',
    },
    detectedSourceLanguage: {
      type: 'string',
      description: 'Name of the primary language detected in the source material.',
    },
    summary: {
      type: 'string',
      description: 'A concise 2-4 sentence plain-language summary in the target language.',
    },
    explanation: {
      type: 'string',
      description:
        'The complete main explanation following the requested style and target language. Use clear paragraphs separated by blank lines. Distinguish original source statements from plain-language explanation.',
    },
    extractedText: {
      type: 'string',
      description:
        'For images or scanned content, the transcribed readable text found in the image (preserving original language/layout where useful). Return an empty string if the input was already plain text or DOCX.',
    },
    importantPoints: {
      type: 'array',
      items: { type: 'string' },
      description: '4 to 8 key takeaways from the source in the target language.',
    },
    keyFacts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Short factual label such as Document Title, Person or Organization, Date, Location, Reference Number, or Amount.' },
          value: { type: 'string', description: 'Exact factual value present in the source.' },
        },
        required: ['label', 'value'],
      },
      description: 'Up to 8 concise factual details ONLY if explicitly present in the source. Never invent missing fields; omit anything absent.',
    },
    terminology: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          meaning: { type: 'string' },
          example: { type: 'string' },
        },
        required: ['term', 'meaning', 'example'],
      },
      description: 'Up to 8 difficult, technical, legal, or medical words explained simply.',
    },
    stepByStep: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step: { type: 'integer' },
          title: { type: 'string' },
          detail: { type: 'string' },
          sourceRef: { type: 'string', description: 'Page number, heading, or section reference if visible in source, else empty string.' },
        },
        required: ['step', 'title', 'detail'],
      },
      description: 'Ordered step-by-step breakdown of the content or process described.',
    },
    qa: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          answer: { type: 'string' },
        },
        required: ['question', 'answer'],
      },
      description: '3 to 6 helpful Q&A pairs grounded strictly in the source.',
    },
    examples: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 short everyday examples clarifying abstract ideas (labeled clearly as illustrative examples).',
    },
    sourceReferences: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['section', 'note'],
      },
      description: 'References to original page numbers, headings, sections, or visual areas when identifiable.',
    },
    followUpSuggestions: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 smart follow-up questions the user might want to ask next.',
    },
    uncertaintyNotes: {
      type: 'string',
      description: 'Explicit notes about blurry text, missing pages, ambiguities, or anything not certain from the source. Empty string if completely clear.',
    },
    professionalAdviceNotice: {
      type: 'string',
      description:
        'If the source contains medical, legal, tax, or financial matters, write a brief neutral reminder recommending qualified professional advice. Otherwise empty string.',
    },
  },
  required: [
    'title',
    'detectedSourceLanguage',
    'summary',
    'explanation',
    'extractedText',
    'importantPoints',
    'terminology',
    'stepByStep',
    'qa',
    'examples',
    'sourceReferences',
    'followUpSuggestions',
    'uncertaintyNotes',
    'professionalAdviceNotice',
  ],
};

function getClient() {
  return getSharedGeminiClient();
}

export function isGeminiConfigured(): boolean {
  return isGeminiKeyConfigured();
}

export function mapGeminiError(error: unknown): { status: number; message: string } {
  return mapErrorWithStatus(error, GEMINI_MODEL);
}

export interface ExplainRequestPayload {
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
  targetLanguage: string;
  style: string;
  userGoal?: string;
  ownerUid?: string;
}

export async function generateExplanation(payload: ExplainRequestPayload) {
  const startedAt = Date.now();
  const ai = getClient();
  const styleInstruction = STYLE_INSTRUCTIONS[payload.style] ?? STYLE_INSTRUCTIONS.super_simple;

  const userGoalNote = payload.userGoal?.trim()
    ? `\nAdditional reader focus: "${payload.userGoal.trim().slice(0, 400)}"`
    : '';

  const directiveText = `Analyze the provided source material ("${payload.fileName}") and generate a structured, accurate, compassionate explanation strictly in ${payload.targetLanguage}.

${styleInstruction}
${userGoalNote}

IMPORTANT:
- Only state facts, numbers, dates, and instructions that actually appear in the source.
- If the source is an image or scanned PDF, transcribe clearly readable text into "extractedText" first, and mention any blurry or cropped areas in "uncertaintyNotes". For text-extracted PDFs, DOCX, or plain text, return "" for "extractedText" because the server attaches the exact extracted text automatically.
- Distinguish clearly between what the original source says and your plain-language explanation.
- Include realistic page numbers or section headings in "sourceReferences" whenever visible or identifiable; never fabricate page numbers.
- If it contains legal, medical, tax, or financial guidance, include a concise neutral notice in "professionalAdviceNotice". Otherwise set it to "".`;

  type ContentBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string };

  const inputBlocks: ContentBlock[] = [];
  let localExtractedText = '';
  let extractionMs = 0;
  let cacheHit = false;

  if (payload.kind === 'image') {
    if (!payload.base64Data) {
      const err = new Error('Image data is missing.');
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }
    inputBlocks.push({
      type: 'image',
      mime_type: payload.mimeType,
      data: payload.base64Data,
    });
    inputBlocks.push({ type: 'text', text: directiveText });
  } else {
    const { blocks, processed } = await buildOptimizedSourceBlocks(
      {
        kind: payload.kind,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        base64Data: payload.base64Data,
        textContent: payload.textContent,
      },
      'SOURCE DOCUMENT',
      { ownerUid: payload.ownerUid, maxTextChars: 34_000 },
    );
    extractionMs = processed.extractionMs;
    cacheHit = processed.cacheHit;
    if (!processed.isScannedPdf) {
      localExtractedText = processed.fullText;
    }
    inputBlocks.push({ type: 'text', text: directiveText });
    inputBlocks.push(...blocks);
  }

  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      input: inputBlocks,
      system_instruction: `${UNDERSTANDME_SYSTEM_PROMPT}\n14. Return ONLY valid JSON matching the requested schema. Do not wrap JSON in Markdown code fences.`,
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXPLANATION_RESPONSE_SCHEMA,
      },
    }),
  );

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    recordAiTiming({
      route: '/api/ai/explain',
      model: GEMINI_MODEL,
      ok: false,
      totalMs: Date.now() - startedAt,
      extractionMs,
      cacheHit,
      statusCode: 502,
    });
    const err = new Error('The AI service returned an empty response. Please try again.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const parsed = parseJsonFromModelOutput<Record<string, unknown>>(rawJson);
  recordAiTiming({
    route: '/api/ai/explain',
    model: GEMINI_MODEL,
    ok: true,
    totalMs: Date.now() - startedAt,
    extractionMs,
    cacheHit,
  });

  return {
    title: String(parsed.title ?? payload.fileName).slice(0, 240),
    detectedSourceLanguage: String(parsed.detectedSourceLanguage ?? 'Unknown').slice(0, 60),
    summary: String(parsed.summary ?? '').slice(0, 2000),
    explanation: String(parsed.explanation ?? '').slice(0, 15000),
    extractedText: (localExtractedText || String(parsed.extractedText ?? '')).slice(0, 20000),
    importantPoints: Array.isArray(parsed.importantPoints)
      ? parsed.importantPoints.slice(0, 20).map((s: unknown) => String(s))
      : [],
    keyFacts: Array.isArray(parsed.keyFacts)
      ? parsed.keyFacts
          .slice(0, 12)
          .map((f: Record<string, unknown>) => ({
            label: String(f?.label ?? '').slice(0, 100),
            value: String(f?.value ?? '').slice(0, 300),
          }))
          .filter((f: { label: string; value: string }) => f.label && f.value)
      : [],
    terminology: Array.isArray(parsed.terminology)
      ? parsed.terminology.slice(0, 20).map((t: Record<string, unknown>) => ({
          term: String(t?.term ?? ''),
          meaning: String(t?.meaning ?? ''),
          example: String(t?.example ?? ''),
        }))
      : [],
    stepByStep: Array.isArray(parsed.stepByStep)
      ? parsed.stepByStep.slice(0, 20).map((st: Record<string, unknown>, idx: number) => ({
          step: Number.isFinite(Number(st?.step)) ? Number(st.step) : idx + 1,
          title: String(st?.title ?? ''),
          detail: String(st?.detail ?? ''),
          sourceRef: String(st?.sourceRef ?? '').slice(0, 140),
        }))
      : [],
    qa: Array.isArray(parsed.qa)
      ? parsed.qa.slice(0, 20).map((q: Record<string, unknown>) => ({
          question: String(q?.question ?? ''),
          answer: String(q?.answer ?? ''),
        }))
      : [],
    examples: Array.isArray(parsed.examples)
      ? parsed.examples.slice(0, 10).map((e: unknown) => String(e))
      : [],
    sourceReferences: Array.isArray(parsed.sourceReferences)
      ? parsed.sourceReferences.slice(0, 20).map((r: Record<string, unknown>) => ({
          section: String(r?.section ?? ''),
          note: String(r?.note ?? ''),
        }))
      : [],
    followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
      ? parsed.followUpSuggestions.slice(0, 8).map((s: unknown) => String(s))
      : [],
    uncertaintyNotes: String(parsed.uncertaintyNotes ?? '').slice(0, 2000),
    professionalAdviceNotice: String(parsed.professionalAdviceNotice ?? '').slice(0, 1000),
  };
}

export interface ChatRequestPayload {
  question: string;
  targetLanguage: string;
  documentContext: {
    title: string;
    summary: string;
    explanation: string;
    extractedText?: string;
    importantPoints?: string[];
    sourceReferences?: Array<{ section: string; note: string }>;
  };
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}

function buildDocChatRequest(payload: ChatRequestPayload) {
  const ctx = payload.documentContext;
  const contextParts: string[] = [
    `Title: ${ctx.title}`,
    `Summary: ${ctx.summary}`,
    `Explanation: ${ctx.explanation.slice(0, 6000)}`,
  ];

  if (ctx.extractedText) {
    const relevant = retrieveRelevantPassages(ctx.extractedText, payload.question, 4200);
    contextParts.push(`Relevant Document Text:\n${relevant}`);
  }
  if (ctx.importantPoints?.length) {
    contextParts.push(`Important Points:\n- ${ctx.importantPoints.slice(0, 6).join('\n- ')}`);
  }
  if (ctx.sourceReferences?.length) {
    contextParts.push(
      `Source References:\n- ${ctx.sourceReferences
        .slice(0, 6)
        .map((r) => `${r.section}: ${r.note}`)
        .join('\n- ')}`,
    );
  }

  const systemInstruction = `${UNDERSTANDME_SYSTEM_PROMPT}

FAST CHAT RULES:
- Reply strictly in ${payload.targetLanguage}.
- Be short, clear, and direct: default to 2–4 simple sentences or up to 5 brief bullet points (under ~150 words unless the user explicitly asks for full detail).
- Get straight to the answer with no filler intros, repeated points, or heavy formatting.
- Ground every answer strictly in the source context below and plain definitions of words in it.
- If the answer is not in the source, say so briefly instead of guessing.

SOURCE CONTEXT:
${contextParts.join('\n\n')}`;

  type TurnInput = {
    type: 'user_input' | 'model_output';
    content: Array<{ type: 'text'; text: string }>;
  };

  const recentHistory = payload.history.slice(-6);
  const inputTurns: TurnInput[] = recentHistory.map((m) => ({
    type: m.role === 'user' ? 'user_input' : 'model_output',
    content: [{ type: 'text', text: m.content.slice(0, 1500) }],
  }));

  inputTurns.push({
    type: 'user_input',
    content: [{ type: 'text', text: payload.question.slice(0, 2000) }],
  });

  return { systemInstruction, inputTurns };
}

export async function generateChatReply(payload: ChatRequestPayload): Promise<string> {
  const startedAt = Date.now();
  const ai = getClient();
  const { systemInstruction, inputTurns } = buildDocChatRequest(payload);

  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model: FAST_CHAT_MODEL,
      input: inputTurns,
      system_instruction: systemInstruction,
      store: false,
      generation_config: {
        thinking_level: 'minimal',
        max_output_tokens: CHAT_MAX_OUTPUT_TOKENS,
      },
    }),
  );

  recordAiTiming({
    route: '/api/ai/chat',
    model: FAST_CHAT_MODEL,
    ok: true,
    totalMs: Date.now() - startedAt,
  });

  return (
    interaction.output_text?.trim() ||
    'I could not generate a response from the document context right now. Please try rephrasing your question.'
  );
}

export async function streamChatReply(
  payload: ChatRequestPayload,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { systemInstruction, inputTurns } = buildDocChatRequest(payload);
  await streamTextInteraction({
    model: FAST_CHAT_MODEL,
    thinkingLevel: 'minimal',
    maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
    systemInstruction,
    input: inputTurns,
    onChunk,
    signal,
    routeLabel: '/api/ai/chat/stream',
    fallbackText:
      'I could not generate a response from the document context right now. Please try rephrasing your question.',
  });
}

export async function translateText(text: string, targetLanguage: string): Promise<string> {
  const startedAt = Date.now();
  const ai = getClient();
  const interaction = await withTransientRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      input: `Translate and keep the plain, accessible meaning of the following text strictly into ${targetLanguage}. Preserve paragraph breaks. Do not add extra invented facts.\n\n${text.slice(0, 15000)}`,
      system_instruction: UNDERSTANDME_SYSTEM_PROMPT,
      store: false,
      generation_config: { thinking_level: 'minimal' },
    }),
  );
  recordAiTiming({
    route: '/api/ai/translate',
    model: GEMINI_MODEL,
    ok: true,
    totalMs: Date.now() - startedAt,
  });
  return interaction.output_text?.trim() || '';
}
