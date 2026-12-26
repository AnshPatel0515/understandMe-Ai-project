import { FAST_CHAT_MODEL, parseJsonFromModelOutput } from './aiService.ts';
import {
  getSharedGeminiClient,
  REASONING_MODEL,
  recordAiTiming,
  streamTextInteraction,
  withTransientRetry,
} from './aiCore.ts';
import { buildOptimizedSourceBlocks } from './documentProcessor.ts';
import { fetchPublicWebsiteHtml, htmlToReadableText, type SourcePayload } from './toolsService.ts';

function getClient() {
  return getSharedGeminiClient();
}

const BASE_SYSTEM = `You are UnderstandMe, a clear, accurate, multilingual AI understanding and learning platform.
Rules:
1. Always respond strictly in the user's selected language unless preserving original code, formulas, or quotes.
2. Use simple, plain, everyday wording.
3. Never invent facts, dates, URLs, citations, numbers, or video content not present in the provided input.
4. Clearly distinguish confirmed facts from interpretations and explicitly flag uncertainty or missing information.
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
      route: 'advancedTools.structuredJson',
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
    route: 'advancedTools.structuredJson',
    model,
    ok: true,
    totalMs: Date.now() - startedAt,
  });
  return parseJsonFromModelOutput<T>(raw);
}

// ---------- 1. Voice AI Assistant (streaming short conversational reply) ----------

export async function streamVoiceAssistantReply(
  payload: {
    question: string;
    targetLanguage: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const convo = payload.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 1200)}`)
    .join('\n');

  const prompt = convo
    ? `Recent voice conversation:\n${convo}\n\nUser: ${payload.question}`
    : payload.question;

  await streamTextInteraction({
    model: FAST_CHAT_MODEL,
    thinkingLevel: 'minimal',
    maxOutputTokens: 420,
    systemInstruction: `${BASE_SYSTEM}
This is a spoken Voice AI Assistant conversation.
- Respond strictly in ${payload.targetLanguage}.
- Keep replies concise, natural, and easy to read aloud (2–5 short sentences unless the user asks for detail).
- Avoid markdown tables, code fences, or heavy symbols.`,
    input: prompt,
    onChunk,
    signal,
    routeLabel: '/api/ai/voice-assistant/stream',
  });
}

// ---------- 2. YouTube Video Explainer (strictly honest transcript fetch) ----------

function extractYouTubeVideoId(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
      return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
    }
  }
  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\\u0026/g, '&')
    .replace(/\\n/g, ' ');
}

function parseCaptionXml(xml: string): string {
  const texts: string[] = [];
  const regex = /<text[^>]*>([\s\S]*?)<\/text>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const line = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (line) texts.push(line);
  }
  return texts.join(' ').trim();
}

async function tryFetchPublicYouTubeCaptions(videoId: string): Promise<{
  title: string;
  transcript: string;
} | null> {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}&hl=en`;
  let html = '';
  try {
    const res = await fetch(watchUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; UnderstandMeReader/1.0)',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return null;
    html = (await res.text()).slice(0, 2_000_000);
  } catch {
    return null;
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s*-\s*YouTube\s*$/i, '').replace(/\s+/g, ' ').trim())
    : '';

  const tracksMatch = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])/);
  if (!tracksMatch) return null;

  let tracks: Array<{ baseUrl?: string; languageCode?: string; kind?: string }> = [];
  try {
    tracks = JSON.parse(tracksMatch[1]) as typeof tracks;
  } catch {
    return null;
  }
  if (!Array.isArray(tracks) || tracks.length === 0) return null;

  const preferred =
    tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ??
    tracks.find((t) => t.languageCode?.startsWith('en')) ??
    tracks[0];
  if (!preferred?.baseUrl) return null;

  let captionUrl: URL;
  try {
    captionUrl = new URL(decodeHtmlEntities(preferred.baseUrl));
  } catch {
    return null;
  }
  if (captionUrl.protocol !== 'https:' || !captionUrl.hostname.endsWith('.youtube.com')) {
    return null;
  }

  try {
    const capRes = await fetch(captionUrl.toString(), { signal: AbortSignal.timeout(7000) });
    if (!capRes.ok) return null;
    const xml = await capRes.text();
    const transcript = parseCaptionXml(xml);
    if (transcript.length < 40) return null;
    return { title: rawTitle, transcript: transcript.slice(0, 50000) };
  } catch {
    return null;
  }
}

export async function explainYouTubeVideo(payload: {
  url: string;
  targetLanguage: string;
  manualTranscript?: string;
}) {
  const videoId = extractYouTubeVideoId(payload.url);
  if (!videoId) {
    const err = new Error('Please enter a valid YouTube video URL (youtube.com/watch?v=... or youtu.be/...).');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const manual = (payload.manualTranscript ?? '').trim();
  let transcript = '';
  let transcriptSource: 'manual' | 'public_captions' | 'unavailable' = 'unavailable';
  let videoTitle = '';

  if (manual.length >= 30) {
    transcript = manual.slice(0, 50000);
    transcriptSource = 'manual';
  } else {
    const fetched = await tryFetchPublicYouTubeCaptions(videoId);
    if (fetched && fetched.transcript.length >= 40) {
      transcript = fetched.transcript;
      videoTitle = fetched.title;
      transcriptSource = 'public_captions';
    }
  }

  if (!transcript) {
    return {
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      transcriptAvailable: false,
      transcriptSource: 'unavailable' as const,
      title: 'Transcript unavailable automatically',
      summary: '',
      keyTopics: [] as string[],
      studyQuestions: [] as Array<{ question: string; answer: string }>,
      revisionNotes: [] as string[],
      limitationNote:
        'Public captions/transcripts could not be fetched for this video (it may have captions disabled, be private, or block automated requests). UnderstandMe never invents video content — please paste the video transcript below to generate a real explanation.',
    };
  }

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      keyTopics: { type: 'array', items: { type: 'string' } },
      studyQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
          },
          required: ['question', 'answer'],
        },
      },
      revisionNotes: { type: 'array', items: { type: 'string' } },
      limitationNote: { type: 'string' },
    },
    required: ['title', 'summary', 'keyTopics', 'studyQuestions', 'revisionNotes', 'limitationNote'],
  };

  const result = await runStructuredJson<{
    title: string;
    summary: string;
    keyTopics: string[];
    studyQuestions: Array<{ question: string; answer: string }>;
    revisionNotes: string[];
    limitationNote: string;
  }>(
    `Explain this YouTube video transcript strictly in ${payload.targetLanguage}.\nVideo ID: ${videoId}\nKnown Title: ${videoTitle || 'Not provided'}\nTranscript Source: ${transcriptSource}\n\n--- TRANSCRIPT ---\n${transcript}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );

  return {
    ...result,
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    transcriptAvailable: true,
    transcriptSource,
  };
}

// ---------- 3. URL Explainer (reuses SSRF-safe fetcher from toolsService.ts) ----------

export async function explainWebpageSafe(payload: { url: string; targetLanguage: string }) {
  const { finalUrl, html } = await fetchPublicWebsiteHtml(payload.url);
  const { pageTitle, text } = htmlToReadableText(html);

  if (text.length < 80) {
    const err = new Error(
      'This webpage did not expose enough readable text (it may rely heavily on JavaScript or require sign-in). Try copying the page text into Document Explainer instead.',
    );
    (err as Error & { statusCode?: number }).statusCode = 422;
    throw err;
  }

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      difficultSections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            section: { type: 'string' },
            simpleExplanation: { type: 'string' },
          },
          required: ['section', 'simpleExplanation'],
        },
      },
      keyTakeaways: { type: 'array', items: { type: 'string' } },
      actionPoints: { type: 'array', items: { type: 'string' } },
      uncertaintyNotes: { type: 'string' },
    },
    required: ['title', 'summary', 'difficultSections', 'keyTakeaways', 'actionPoints', 'uncertaintyNotes'],
  };

  const result = await runStructuredJson<{
    title: string;
    summary: string;
    difficultSections: Array<{ section: string; simpleExplanation: string }>;
    keyTakeaways: string[];
    actionPoints: string[];
    uncertaintyNotes: string;
  }>(
    `Summarize and explain the difficult sections of this public webpage strictly in ${payload.targetLanguage}.\nURL: ${finalUrl}\nOriginal Title: ${pageTitle || 'Untitled'}\n\n--- WEBPAGE TEXT ---\n${text}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );

  return { ...result, url: finalUrl, originalTitle: pageTitle };
}

// ---------- 4. Math Problem Solver (text + optional image) ----------

export async function solveMathProblem(payload: {
  problemText?: string;
  source?: SourcePayload;
  targetLanguage: string;
  detailLevel: 'concise' | 'step_by_step' | 'beginner';
}) {
  const blocks: ContentBlock[] = [];
  if (payload.source) {
    blocks.push(...(await sourceToBlocks(payload.source, 'Math problem attachment')));
  }
  const textPart = (payload.problemText ?? '').trim();
  if (textPart) {
    blocks.push({ type: 'text', text: `Math problem:\n${textPart.slice(0, 8000)}` });
  }
  if (!blocks.length) {
    const err = new Error('Please type a math problem or upload a clear photo of the problem.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  blocks.push({
    type: 'text',
    text: `Solve carefully and double-check every arithmetic and algebraic step. Explain strictly in ${payload.targetLanguage} at a "${payload.detailLevel}" level. If the problem is ambiguous or illegible, state that clearly instead of guessing.`,
  });

  const schema = {
    type: 'object',
    properties: {
      problemStatement: { type: 'string' },
      topic: { type: 'string' },
      finalAnswer: { type: 'string' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            stepNumber: { type: 'number' },
            title: { type: 'string' },
            work: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['stepNumber', 'title', 'work', 'explanation'],
        },
      },
      formulasUsed: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            formula: { type: 'string' },
            meaning: { type: 'string' },
          },
          required: ['formula', 'meaning'],
        },
      },
      verificationNote: { type: 'string' },
      commonMistakes: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'problemStatement',
      'topic',
      'finalAnswer',
      'steps',
      'formulasUsed',
      'verificationNote',
      'commonMistakes',
    ],
  };

  return runStructuredJson<{
    problemStatement: string;
    topic: string;
    finalAnswer: string;
    steps: Array<{ stepNumber: number; title: string; work: string; explanation: string }>;
    formulasUsed: Array<{ formula: string; meaning: string }>;
    verificationNote: string;
    commonMistakes: string[];
  }>(blocks, `${BASE_SYSTEM}\nNever skip intermediate arithmetic checks. Verify your final answer by substituting back when possible.`, schema, FAST_CHAT_MODEL, 'minimal');
}

// ---------- 5. Code Explainer (pure static analysis; NEVER executes code) ----------

export async function explainCodeSnippet(payload: {
  code: string;
  language: string;
  mode: 'explain' | 'bugs' | 'improve' | 'algorithm' | 'examples';
  targetLanguage: string;
}) {
  const schema = {
    type: 'object',
    properties: {
      detectedLanguage: { type: 'string' },
      summary: { type: 'string' },
      walkthrough: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            part: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['part', 'explanation'],
        },
      },
      bugsAndIssues: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            severity: { type: 'string', enum: ['high', 'medium', 'low'] },
            issue: { type: 'string' },
            fix: { type: 'string' },
          },
          required: ['severity', 'issue', 'fix'],
        },
      },
      improvements: { type: 'array', items: { type: 'string' } },
      algorithmNotes: { type: 'string' },
      exampleSnippet: { type: 'string' },
    },
    required: [
      'detectedLanguage',
      'summary',
      'walkthrough',
      'bugsAndIssues',
      'improvements',
      'algorithmNotes',
      'exampleSnippet',
    ],
  };

  return runStructuredJson(
    `Analyze the following code STATICALLY (do not assume execution results unless logically certain).
Declared language: ${payload.language}
Primary focus: ${payload.mode}
Explanation language: ${payload.targetLanguage}

\`\`\`
${payload.code.slice(0, 20000)}
\`\`\``,
    `${BASE_SYSTEM}\nProvide accurate static code explanation, bug detection, time/space complexity when applicable, and safe improved examples.`,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

// ---------- 6. Email & Letter Writer ----------

export async function writeEmailOrLetter(payload: {
  type: 'professional_email' | 'job_application' | 'business_letter' | 'formal_letter' | 'personal_message';
  tone: 'formal' | 'professional' | 'polite' | 'friendly' | 'concise';
  recipient: string;
  senderName: string;
  purpose: string;
  keyPoints?: string;
  targetLanguage: string;
}) {
  const schema = {
    type: 'object',
    properties: {
      subject: { type: 'string' },
      salutation: { type: 'string' },
      body: { type: 'string' },
      closing: { type: 'string' },
      alternatives: { type: 'array', items: { type: 'string' } },
      tips: { type: 'array', items: { type: 'string' } },
    },
    required: ['subject', 'salutation', 'body', 'closing', 'alternatives', 'tips'],
  };

  return runStructuredJson(
    `Write a ${payload.type.replace(/_/g, ' ')} strictly in ${payload.targetLanguage}.
Tone: ${payload.tone}
Recipient: ${payload.recipient || 'Not specified'}
Sender: ${payload.senderName || 'Not specified'}
Purpose: ${payload.purpose}
Key details to include: ${payload.keyPoints || 'None extra'}
Use placeholders like [Date] or [Company] ONLY when essential details are missing.`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

// ---------- 7. Knowledge Graph ----------

export async function generateKnowledgeGraph(payload: {
  topicOrText: string;
  source?: SourcePayload;
  targetLanguage: string;
  maxNodes: number;
}) {
  const blocks: ContentBlock[] = [];
  if (payload.source) {
    blocks.push(...(await sourceToBlocks(payload.source, 'Knowledge source')));
  }
  if (payload.topicOrText.trim()) {
    blocks.push({ type: 'text', text: payload.topicOrText.slice(0, 25000) });
  }
  if (!blocks.length) {
    const err = new Error('Please enter a topic or upload a document to map.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const maxNodes = Math.min(Math.max(payload.maxNodes || 10, 5), 16);
  blocks.push({
    type: 'text',
    text: `Create a connected concept knowledge graph with 6 to ${maxNodes} clear nodes and meaningful directional edges strictly in ${payload.targetLanguage}. Ensure every edge source and target matches an existing node id.`,
  });

  const schema = {
    type: 'object',
    properties: {
      topic: { type: 'string' },
      summary: { type: 'string' },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            label: { type: 'string' },
            group: { type: 'string', enum: ['core', 'concept', 'process', 'example', 'outcome'] },
            description: { type: 'string' },
            keyFact: { type: 'string' },
          },
          required: ['id', 'label', 'group', 'description', 'keyFact'],
        },
      },
      edges: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            source: { type: 'string' },
            target: { type: 'string' },
            label: { type: 'string' },
          },
          required: ['source', 'target', 'label'],
        },
      },
    },
    required: ['topic', 'summary', 'nodes', 'edges'],
  };

  const raw = await runStructuredJson<{
    topic: string;
    summary: string;
    nodes: Array<{ id: string; label: string; group: string; description: string; keyFact: string }>;
    edges: Array<{ source: string; target: string; label: string }>;
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');

  const nodeIds = new Set(raw.nodes.map((n) => n.id));
  const cleanEdges = raw.edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target);
  return { ...raw, edges: cleanEdges };
}

// ---------- 8. AI Study Planner ----------

export async function generateStudyPlan(payload: {
  title: string;
  syllabus: string;
  examDate: string;
  hoursPerDay: number;
  daysCount: number;
  targetLanguage: string;
}) {
  const daysCount = Math.min(Math.max(Math.round(payload.daysCount || 7), 1), 21);
  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      overview: { type: 'string' },
      days: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            dayNumber: { type: 'number' },
            dateLabel: { type: 'string' },
            focus: { type: 'string' },
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  topic: { type: 'string' },
                  durationMinutes: { type: 'number' },
                  notes: { type: 'string' },
                },
                required: ['topic', 'durationMinutes', 'notes'],
              },
            },
          },
          required: ['dayNumber', 'dateLabel', 'focus', 'tasks'],
        },
      },
      revisionTips: { type: 'array', items: { type: 'string' } },
    },
    required: ['title', 'overview', 'days', 'revisionTips'],
  };

  const result = await runStructuredJson<{
    title: string;
    overview: string;
    days: Array<{
      dayNumber: number;
      dateLabel: string;
      focus: string;
      tasks: Array<{ topic: string; durationMinutes: number; notes: string }>;
    }>;
    revisionTips: string[];
  }>(
    `Build a realistic ${daysCount}-day daily study schedule strictly in ${payload.targetLanguage}.
Goal / Exam Title: ${payload.title}
Exam Date: ${payload.examDate}
Available study time per day: ${payload.hoursPerDay} hour(s)
Include revision days near the end.

--- SYLLABUS / TOPICS ---
${payload.syllabus.slice(0, 20000)}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );

  return {
    title: result.title,
    overview: result.overview,
    revisionTips: result.revisionTips,
    days: result.days.map((d, dIdx) => ({
      id: `day_${dIdx + 1}`,
      dayNumber: d.dayNumber || dIdx + 1,
      dateLabel: d.dateLabel,
      focus: d.focus,
      tasks: (d.tasks || []).map((t, tIdx) => ({
        id: `task_${dIdx + 1}_${tIdx + 1}`,
        topic: t.topic,
        durationMinutes: Math.max(10, Math.min(240, Math.round(t.durationMinutes || 30))),
        completed: false,
        notes: t.notes || '',
      })),
    })),
  };
}

// ---------- 9. Interview Preparation ----------

export async function generateInterviewQuestions(payload: {
  role: string;
  level: 'fresher' | 'mid' | 'senior' | 'executive';
  focus: 'mixed' | 'behavioral' | 'technical' | 'hr';
  count: number;
  jobDescription?: string;
  targetLanguage: string;
}) {
  const count = Math.min(Math.max(Math.round(payload.count || 6), 3), 12);
  const schema = {
    type: 'object',
    properties: {
      roleSummary: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'number' },
            category: { type: 'string' },
            question: { type: 'string' },
            whatInterviewerChecks: { type: 'string' },
            sampleAnswer: { type: 'string' },
          },
          required: ['id', 'category', 'question', 'whatInterviewerChecks', 'sampleAnswer'],
        },
      },
      preparationTips: { type: 'array', items: { type: 'string' } },
    },
    required: ['roleSummary', 'questions', 'preparationTips'],
  };

  return runStructuredJson(
    `Generate ${count} realistic ${payload.focus} interview questions strictly in ${payload.targetLanguage} for:
Role: ${payload.role}
Experience Level: ${payload.level}
${payload.jobDescription ? `Job Description:\n${payload.jobDescription.slice(0, 8000)}` : ''}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

export async function evaluateInterviewAnswer(payload: {
  role: string;
  level: string;
  question: string;
  userAnswer: string;
  targetLanguage: string;
}) {
  const schema = {
    type: 'object',
    properties: {
      score: { type: 'number' },
      verdict: { type: 'string' },
      strengths: { type: 'array', items: { type: 'string' } },
      improvements: { type: 'array', items: { type: 'string' } },
      sampleAnswer: { type: 'string' },
    },
    required: ['score', 'verdict', 'strengths', 'improvements', 'sampleAnswer'],
  };

  return runStructuredJson<{
    score: number;
    verdict: string;
    strengths: string[];
    improvements: string[];
    sampleAnswer: string;
  }>(
    `Evaluate this mock interview answer strictly in ${payload.targetLanguage}. Give a fair score out of 10.
Role: ${payload.role} (${payload.level})
Question: ${payload.question}
Candidate Answer: ${payload.userAnswer.slice(0, 6000)}`,
    `${BASE_SYSTEM}\nBe honest, constructive, and specific. Avoid inflated scores for vague answers.`,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

// ---------- 10. Business Document Analyzer (Facts vs Interpretations separated) ----------

export async function analyzeBusinessDocument(payload: {
  source: SourcePayload;
  docCategory: 'auto' | 'invoice' | 'contract' | 'financial_report' | 'proposal' | 'policy';
  targetLanguage: string;
}) {
  const blocks = await sourceToBlocks(payload.source, 'Business document');
  blocks.push({
    type: 'text',
    text: `Analyze this business document (category hint: ${payload.docCategory}) strictly in ${payload.targetLanguage}.
CRITICAL: Separate explicitly stated FACTS in the document from your AI INTERPRETATIONS/RISKS. Never invent amounts, dates, or clauses that do not appear in the document.`,
  });

  const schema = {
    type: 'object',
    properties: {
      documentType: { type: 'string' },
      title: { type: 'string' },
      executiveSummary: { type: 'string' },
      extractedFacts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            value: { type: 'string' },
            sourceLocation: { type: 'string' },
          },
          required: ['label', 'value', 'sourceLocation'],
        },
      },
      aiInterpretations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            point: { type: 'string' },
            reasoning: { type: 'string' },
          },
          required: ['point', 'reasoning'],
        },
      },
      unusualOrMissingInfo: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            severity: { type: 'string', enum: ['high', 'medium', 'low'] },
            item: { type: 'string' },
            whyItMatters: { type: 'string' },
          },
          required: ['severity', 'item', 'whyItMatters'],
        },
      },
      suggestedNextActions: { type: 'array', items: { type: 'string' } },
      disclaimer: { type: 'string' },
    },
    required: [
      'documentType',
      'title',
      'executiveSummary',
      'extractedFacts',
      'aiInterpretations',
      'unusualOrMissingInfo',
      'suggestedNextActions',
      'disclaimer',
    ],
  };

  return runStructuredJson(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');
}

// ---------- 11. AI Notes Generator ----------

export async function generateStructuredNotes(payload: {
  subject: string;
  source?: SourcePayload;
  topicOrText?: string;
  style: 'structured' | 'chapter_summary' | 'revision_sheet' | 'key_concepts';
  targetLanguage: string;
}) {
  const blocks: ContentBlock[] = [];
  if (payload.source) {
    blocks.push(...(await sourceToBlocks(payload.source, 'Study material')));
  }
  if ((payload.topicOrText ?? '').trim()) {
    blocks.push({ type: 'text', text: payload.topicOrText!.slice(0, 35000) });
  }
  if (!blocks.length) {
    const err = new Error('Please enter a topic/notes text or upload a file.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  blocks.push({
    type: 'text',
    text: `Generate clean, exam-ready "${payload.style.replace(/_/g, ' ')}" notes for subject "${payload.subject || 'General'}" strictly in ${payload.targetLanguage}.`,
  });

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' } },
          },
          required: ['heading', 'bullets'],
        },
      },
      keyConcepts: { type: 'array', items: { type: 'string' } },
      revisionPoints: { type: 'array', items: { type: 'string' } },
    },
    required: ['title', 'summary', 'sections', 'keyConcepts', 'revisionPoints'],
  };

  return runStructuredJson<{
    title: string;
    summary: string;
    sections: Array<{ heading: string; bullets: string[] }>;
    keyConcepts: string[];
    revisionPoints: string[];
  }>(blocks, BASE_SYSTEM, schema, FAST_CHAT_MODEL, 'minimal');
}

// ---------- 12. Language Practice ----------

export async function generateLanguagePractice(payload: {
  practiceLanguage: string;
  supportLanguage: string;
  mode: 'vocabulary' | 'grammar' | 'conversation';
  level: 'beginner' | 'intermediate' | 'advanced';
  topic: string;
}) {
  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      overview: { type: 'string' },
      vocabulary: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            word: { type: 'string' },
            pronunciationHint: { type: 'string' },
            meaning: { type: 'string' },
            example: { type: 'string' },
          },
          required: ['word', 'pronunciationHint', 'meaning', 'example'],
        },
      },
      exercises: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            prompt: { type: 'string' },
            hint: { type: 'string' },
            answer: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['prompt', 'hint', 'answer', 'explanation'],
        },
      },
      dialogueLines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            speaker: { type: 'string' },
            line: { type: 'string' },
            translation: { type: 'string' },
          },
          required: ['speaker', 'line', 'translation'],
        },
      },
    },
    required: ['title', 'overview', 'vocabulary', 'exercises', 'dialogueLines'],
  };

  return runStructuredJson(
    `Create a "${payload.mode}" practice session for a ${payload.level} learner practicing ${payload.practiceLanguage}.
Explain meanings and tips in ${payload.supportLanguage}.
Topic: ${payload.topic || 'Daily Conversation'}.`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

export async function evaluateLanguagePractice(payload: {
  practiceLanguage: string;
  supportLanguage: string;
  userSentence: string;
}) {
  const schema = {
    type: 'object',
    properties: {
      isNatural: { type: 'boolean' },
      correctedSentence: { type: 'string' },
      explanation: { type: 'string' },
      mistakes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            original: { type: 'string' },
            correction: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['original', 'correction', 'reason'],
        },
      },
      betterAlternatives: { type: 'array', items: { type: 'string' } },
    },
    required: ['isNatural', 'correctedSentence', 'explanation', 'mistakes', 'betterAlternatives'],
  };

  return runStructuredJson(
    `Check this ${payload.practiceLanguage} sentence from a learner and explain corrections in ${payload.supportLanguage}:
"${payload.userSentence.slice(0, 2000)}"`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}

// ---------- 13. AI Fact Checker (Google Search grounding + honest unverified fallback) ----------

export interface FactCheckClaim {
  claim: string;
  verdict: 'verified' | 'disputed' | 'unverified';
  explanation: string;
  evidenceNote: string;
}

export async function factCheckText(payload: { text: string; targetLanguage: string }) {
  const ai = getClient();
  const sourcesMap = new Map<string, { url: string; title?: string }>();
  let webSearchUsed = false;
  let reportMarkdown = '';

  const basePrompt = `Identify up to 6 key factual claims in the text below.
Verify each claim carefully using live web search when available.
Classify EVERY claim strictly as one of:
- VERIFIED (strong authoritative source evidence found)
- DISPUTED (conflicting, outdated, or misleading compared to reliable sources)
- UNVERIFIED (insufficient reliable evidence found)

Respond strictly in ${payload.targetLanguage} using clear sections for each claim with:
1. Claim
2. Status: VERIFIED / DISPUTED / UNVERIFIED
3. Explanation and dates if found
4. Uncertainty note

Never invent source URLs or claim verification without evidence.

--- TEXT TO CHECK ---
${payload.text.slice(0, 15000)}`;

  try {
    const interaction = await ai.interactions.create({
      model: FAST_CHAT_MODEL,
      input: basePrompt,
      system_instruction: BASE_SYSTEM,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    reportMarkdown = interaction.output_text?.trim() ?? '';

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                sourcesMap.set(ann.url, { url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }
    webSearchUsed = sourcesMap.size > 0;
  } catch {
    webSearchUsed = false;
    reportMarkdown = '';
  }

  const sources = Array.from(sourcesMap.values());

  // Parse the grounded report into structured buckets WITHOUT letting the model fabricate verdicts.
  const schema = {
    type: 'object',
    properties: {
      overallSummary: { type: 'string' },
      claims: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            claim: { type: 'string' },
            verdict: { type: 'string', enum: ['verified', 'disputed', 'unverified'] },
            explanation: { type: 'string' },
            evidenceNote: { type: 'string' },
          },
          required: ['claim', 'verdict', 'explanation', 'evidenceNote'],
        },
      },
      limitationNote: { type: 'string' },
    },
    required: ['overallSummary', 'claims', 'limitationNote'],
  };

  if (!webSearchUsed) {
    // Honest fallback: extract claims only and mark ALL as unverified.
    const extracted = await runStructuredJson<{
      overallSummary: string;
      claims: Array<{ claim: string; explanation: string }>;
    }>(
      `List up to 6 factual claims found in this text strictly in ${payload.targetLanguage} and briefly explain what kind of primary source would verify each claim. Do NOT claim any item is true or false because live web verification was unavailable.\n\n${payload.text.slice(0, 12000)}`,
      BASE_SYSTEM,
      {
        type: 'object',
        properties: {
          overallSummary: { type: 'string' },
          claims: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                claim: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['claim', 'explanation'],
            },
          },
        },
        required: ['overallSummary', 'claims'],
      },
      FAST_CHAT_MODEL,
      'minimal',
    );

    return {
      webSearchUsed: false,
      overallSummary: extracted.overallSummary,
      claims: extracted.claims.map((c) => ({
        claim: c.claim,
        verdict: 'unverified' as const,
        explanation: c.explanation,
        evidenceNote: 'Web search grounding unavailable — could not verify against live sources.',
      })),
      sources: [] as Array<{ url: string; title?: string }>,
      limitationNote:
        'Live web search verification was unavailable for this request, so all claims are honestly marked as Unverified. Confirm important facts with primary sources.',
      rawReport: '',
    };
  }

  const parsed = await runStructuredJson<{
    overallSummary: string;
    claims: FactCheckClaim[];
    limitationNote: string;
  }>(
    `Structure the following web-grounded fact-check report into JSON strictly in ${payload.targetLanguage}. Preserve exact verdicts (verified, disputed, unverified) from the report — do not promote unverified claims to verified.\n\n${reportMarkdown}`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );

  return {
    webSearchUsed: true,
    overallSummary: parsed.overallSummary,
    claims: parsed.claims,
    sources,
    limitationNote: parsed.limitationNote,
    rawReport: reportMarkdown,
  };
}

// ---------- 14. AI Personalization Recommendations ----------

export async function generatePersonalizationRecommendations(payload: {
  targetLanguage: string;
  preferredComplexity: 'simple' | 'standard' | 'advanced';
  learningGoal: string;
  recentTools: string[];
  favoriteTools: string[];
  examCount: number;
  avgExamScore: number | null;
  historyCount: number;
}) {
  const schema = {
    type: 'object',
    properties: {
      headline: { type: 'string' },
      explanationStyleTip: { type: 'string' },
      recommendedTools: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            route: {
              type: 'string',
              enum: [
                '/explainer',
                '/ask-document',
                '/flashcards',
                '/exam-preparation',
                '/study-planner',
                '/ai-tutor',
                '/notes-generator',
                '/knowledge-graph',
                '/math-solver',
                '/code-explainer',
                '/language-practice',
                '/interview-preparation',
                '/business-analyzer',
                '/writing-helper',
                '/fact-checker',
                '/voice-assistant',
                '/smart-summary',
              ],
            },
            title: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['route', 'title', 'reason'],
        },
      },
      suggestedActivities: { type: 'array', items: { type: 'string' } },
      revisionTopics: { type: 'array', items: { type: 'string' } },
    },
    required: ['headline', 'explanationStyleTip', 'recommendedTools', 'suggestedActivities', 'revisionTopics'],
  };

  return runStructuredJson(
    `Provide personalized learning recommendations strictly in ${payload.targetLanguage} based ONLY on the user's real activity below:
Learning goal: ${payload.learningGoal || 'General learning & understanding'}
Preferred complexity: ${payload.preferredComplexity}
Recently used tools: ${payload.recentTools.join(', ') || 'None yet'}
Favorite tools: ${payload.favoriteTools.join(', ') || 'None yet'}
Saved history items: ${payload.historyCount}
Completed exams: ${payload.examCount}${payload.avgExamScore !== null ? `, Average score: ${payload.avgExamScore}%` : ''}

Recommend 4 genuinely useful UnderstandMe tools and 3 practical next study activities.`,
    BASE_SYSTEM,
    schema,
    FAST_CHAT_MODEL,
    'minimal',
  );
}
