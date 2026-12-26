import { GoogleGenAI } from '@google/genai';

export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const REASONING_MODEL = 'gemini-helium';
export const CHAT_MAX_OUTPUT_TOKENS = 600;
export const DOC_QA_MAX_OUTPUT_TOKENS = 750;
export const TUTOR_MAX_OUTPUT_TOKENS = 750;

let sharedClient: GoogleGenAI | null = null;
let sharedClientKey: string | null = null;

/**
 * Returns a reused singleton GoogleGenAI client instance.
 * Recreates only if process.env.GEMINI_API_KEY changes at runtime.
 */
export function getSharedGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets and restart the server.',
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  if (sharedClient && sharedClientKey === apiKey) {
    return sharedClient;
  }
  sharedClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  sharedClientKey = apiKey;
  return sharedClient;
}

export function isGeminiKeyConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 0 && key !== 'MY_GEMINI_API_KEY');
}

function getHttpStatus(error: unknown): number | undefined {
  const e = error as { statusCode?: number; status?: number; response?: { status?: number } };
  if (typeof e?.statusCode === 'number') return e.statusCode;
  if (typeof e?.status === 'number') return e.status;
  if (typeof e?.response?.status === 'number') return e.response.status;
  const msg = error instanceof Error ? error.message : String(error);
  if (/\b429\b|RESOURCE_EXHAUSTED/i.test(msg)) return 429;
  if (/\b503\b|UNAVAILABLE/i.test(msg)) return 503;
  if (/\b504\b|DEADLINE_EXCEEDED/i.test(msg)) return 504;
  if (/\b400\b|INVALID_ARGUMENT/i.test(msg)) return 400;
  if (/\b401\b|UNAUTHENTICATED/i.test(msg)) return 401;
  if (/\b403\b|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) return 403;
  if (/\b404\b|NOT_FOUND/i.test(msg)) return 404;
  return undefined;
}

function isTransientError(error: unknown): boolean {
  const status = getHttpStatus(error);
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return false;
  }
  if (status === 429 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('socket hang up') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted')
  );
}

/**
 * Retries transient Gemini API/network failures (429, 502, 503, 504, socket drops)
 * with short exponential backoff + jitter. Never retries client/auth errors (400/401/403/404).
 */
export async function withTransientRetry<T>(
  operation: () => Promise<T>,
  opts?: { maxRetries?: number; baseDelayMs?: number; signal?: AbortSignal },
): Promise<T> {
  const maxRetries = opts?.maxRetries ?? 1;
  const baseDelayMs = opts?.baseDelayMs ?? 350;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (opts?.signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries || !isTransientError(error) || opts?.signal?.aborted) {
        throw error;
      }
      const jitter = Math.floor(Math.random() * 180);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export interface AiTimingRecord {
  route: string;
  model: string;
  ok: boolean;
  ttftMs?: number;
  totalMs: number;
  extractionMs?: number;
  cacheHit?: boolean;
  statusCode?: number;
  at: string;
}

const MAX_TIMING_RECORDS = 150;
const recentTimings: AiTimingRecord[] = [];

/**
 * Logs safe performance timing metrics (zero API keys, zero tokens, zero document content, zero PII).
 */
export function recordAiTiming(entry: Omit<AiTimingRecord, 'at'>): void {
  const record: AiTimingRecord = {
    ...entry,
    at: new Date().toISOString(),
  };
  recentTimings.push(record);
  if (recentTimings.length > MAX_TIMING_RECORDS) {
    recentTimings.shift();
  }
  if (process.env.NODE_ENV !== 'test') {
    const parts = [
      `[AI] ${record.route}`,
      `model=${record.model}`,
      `ok=${record.ok}`,
      `total=${record.totalMs}ms`,
    ];
    if (typeof record.ttftMs === 'number') parts.push(`ttft=${record.ttftMs}ms`);
    if (typeof record.extractionMs === 'number') parts.push(`extract=${record.extractionMs}ms`);
    if (record.cacheHit) parts.push('cache=HIT');
    if (record.statusCode) parts.push(`status=${record.statusCode}`);
    console.log(parts.join(' '));
  }
}

export function getRecentAiTimings(): {
  count: number;
  avgTotalMs: number;
  avgTtftMs: number | null;
  recent: AiTimingRecord[];
} {
  const okItems = recentTimings.filter((r) => r.ok);
  const avgTotalMs = okItems.length
    ? Math.round(okItems.reduce((sum, r) => sum + r.totalMs, 0) / okItems.length)
    : 0;
  const ttftItems = okItems.filter((r) => typeof r.ttftMs === 'number');
  const avgTtftMs = ttftItems.length
    ? Math.round(ttftItems.reduce((sum, r) => sum + (r.ttftMs ?? 0), 0) / ttftItems.length)
    : null;
  return {
    count: recentTimings.length,
    avgTotalMs,
    avgTtftMs,
    recent: [...recentTimings].slice(-40).reverse(),
  };
}

export interface StreamTextOptions {
  model?: string;
  thinkingLevel?: 'minimal' | 'low';
  maxOutputTokens?: number;
  systemInstruction: string;
  input:
    | string
    | Array<{
        type: 'user_input' | 'model_output';
        content: Array<{ type: 'text'; text: string }>;
      }>;
  onChunk: (text: string) => void;
  signal?: AbortSignal;
  routeLabel?: string;
  fallbackText?: string;
}

/**
 * Shared low-latency SSE text streamer using Interactions API (`step.delta` + `store: false`).
 * Tracks Time To First Token (TTFT) and handles transient retries before first emitted token.
 */
export async function streamTextInteraction(opts: StreamTextOptions): Promise<{
  ttftMs: number;
  totalMs: number;
  emittedChars: number;
}> {
  const model = opts.model ?? FAST_MODEL;
  const startedAt = Date.now();
  let ttftMs = 0;
  let emittedChars = 0;
  const ai = getSharedGeminiClient();

  try {
    const stream = await withTransientRetry(
      () =>
        ai.interactions.create({
          model,
          input: opts.input,
          system_instruction: opts.systemInstruction,
          store: false,
          stream: true,
          generation_config: {
            thinking_level: opts.thinkingLevel ?? 'minimal',
            ...(opts.maxOutputTokens ? { max_output_tokens: opts.maxOutputTokens } : {}),
          },
        }),
      { maxRetries: 1, baseDelayMs: 300, signal: opts.signal },
    );

    for await (const event of stream) {
      if (opts.signal?.aborted) break;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        if (!ttftMs) ttftMs = Date.now() - startedAt;
        emittedChars += event.delta.text.length;
        opts.onChunk(event.delta.text);
      }
    }

    if (!emittedChars && !opts.signal?.aborted && opts.fallbackText) {
      if (!ttftMs) ttftMs = Date.now() - startedAt;
      emittedChars = opts.fallbackText.length;
      opts.onChunk(opts.fallbackText);
    }

    const totalMs = Date.now() - startedAt;
    if (opts.routeLabel) {
      recordAiTiming({
        route: opts.routeLabel,
        model,
        ok: true,
        ttftMs: ttftMs || totalMs,
        totalMs,
      });
    }
    return { ttftMs: ttftMs || totalMs, totalMs, emittedChars };
  } catch (error) {
    const totalMs = Date.now() - startedAt;
    if (opts.routeLabel && !opts.signal?.aborted) {
      recordAiTiming({
        route: opts.routeLabel,
        model,
        ok: false,
        ttftMs: ttftMs || undefined,
        totalMs,
        statusCode: getHttpStatus(error),
      });
    }
    throw error;
  }
}

export function mapErrorWithStatus(error: unknown, defaultModel: string = FAST_MODEL): {
  status: number;
  message: string;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const status = getHttpStatus(error);

  if (status === 503 && raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message:
        'Gemini API is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets to enable AI features.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || status === 403) {
    return {
      status: 403,
      message:
        'The configured Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'AI usage limit reached temporarily. Please wait a moment and try again.',
    };
  }
  if (raw.includes('NOT_FOUND') || status === 404) {
    return {
      status: 404,
      message: `The requested AI model (${defaultModel}) was not found by the API endpoint.`,
    };
  }
  if (
    raw.includes('ABORT') ||
    raw.toLowerCase().includes('timeout') ||
    raw.toLowerCase().includes('timed out') ||
    status === 504
  ) {
    return {
      status: 504,
      message: 'The AI service took too long to respond. Please try again.',
    };
  }
  if (error instanceof SyntaxError || raw.includes('unexpectedly formatted')) {
    return {
      status: 502,
      message: 'The AI returned an unexpectedly formatted response. Please try again.',
    };
  }
  return {
    status: status && status >= 400 && status < 600 ? status : 500,
    message: 'AI request failed. Please try again in a moment.',
  };
}
