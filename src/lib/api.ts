import { auth } from './firebase';
import { formatLocalDateKey } from '../../shared/plans';
import type {
  AiHealthStatus,
  ChatMessage,
  ExplanationResult,
  ExplanationStyleId,
  SubscriptionStatusResponse,
} from '../types';

export const QUOTA_UPDATED_EVENT = 'understandme:quota-updated';

export function notifyQuotaUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUOTA_UPDATED_EVENT));
  }
}

export async function getAuthRequestHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-User-Date': formatLocalDateKey(new Date()),
    ...extra,
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Let backend respond cleanly with 401 if token retrieval fails
    }
  }
  return headers;
}

export async function fetchSubscriptionStatus(): Promise<SubscriptionStatusResponse | null> {
  if (!auth.currentUser) return null;
  const headers = await getAuthRequestHeaders();
  const res = await fetch('/api/subscription/status', { headers });
  if (!res.ok) return null;
  const data = (await res.json()) as { subscription?: SubscriptionStatusResponse };
  return data?.subscription ?? null;
}

export async function fetchAiHealth(): Promise<AiHealthStatus> {
  const res = await fetch('/api/ai/health');
  if (!res.ok) {
    throw new Error('Unable to check service health.');
  }
  return res.json();
}

export interface ExplainApiInput {
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
  targetLanguage: string;
  style: ExplanationStyleId;
  userGoal?: string;
}

export function describeHttpError(status: number, rawBody: string, fallback = 'Request failed.'): string {
  const trimmed = rawBody.trim();
  const looksLikeHtml = trimmed.startsWith('<') || /<html|<!doctype/i.test(trimmed);
  if (trimmed && !looksLikeHtml) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: string; message?: string };
      if (parsed?.error) return String(parsed.error);
      if (parsed?.message) return String(parsed.message);
    } catch {
      if (trimmed.length <= 220) {
        return trimmed;
      }
    }
  }
  switch (status) {
    case 400:
      return 'The request could not be processed. Please check your input and try again.';
    case 401:
      return 'Please sign in to start your 7-day free trial and use UnderstandMe AI tools.';
    case 403:
      return 'This feature is not available on your current plan or your trial has expired. Please visit Pricing to view plans.';
    case 413:
      return 'The uploaded file is too large. Please upload a file under 12 MB.';
    case 429:
      return 'Daily AI request limit reached. Please check your Dashboard or Pricing page.';
    case 502:
    case 504:
      return 'The server took too long to respond or encountered a gateway error. Please retry.';
    case 503:
      return 'The AI service is temporarily unavailable. Please verify configuration and try again.';
    default:
      return `${fallback} (HTTP ${status})`;
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  body: unknown,
  fallbackError: string,
  timeoutMs = 55000,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    const headers = await getAuthRequestHeaders({ 'Content-Type': 'application/json' });
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The request timed out before finishing. Please try again.');
    }
    throw new Error('Could not reach the server. Please check your connection and try again.');
  } finally {
    window.clearTimeout(timer);
  }

  const rawBody = await res.text();
  notifyQuotaUpdated();
  if (!res.ok) {
    throw new Error(describeHttpError(res.status, rawBody, fallbackError));
  }
  try {
    return JSON.parse(rawBody) as T;
  } catch {
    throw new Error('The server returned an unreadable response. Please try again.');
  }
}

export async function requestExplanation(input: ExplainApiInput): Promise<ExplanationResult> {
  const data = await fetchJsonWithTimeout<{ result?: ExplanationResult }>(
    '/api/ai/explain',
    input,
    'Could not generate an explanation',
    55000,
  );
  if (!data?.result) {
    throw new Error('The AI service returned an incomplete response. Please try again.');
  }
  return data.result;
}

export async function consumeSseStream(
  res: Response,
  onChunk: (text: string) => void,
): Promise<string> {
  notifyQuotaUpdated();
  if (!res.ok) {
    const rawBody = await res.text();
    throw new Error(describeHttpError(res.status, rawBody, 'Unable to answer your question right now'));
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Streaming is not supported in this browser.');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  const processEventBlock = (rawBlock: string): boolean => {
    const lines = rawBlock.split(/\r?\n/);
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      if (payload === '[DONE]') return true;
      let parsed: { text?: string; error?: string };
      try {
        parsed = JSON.parse(payload) as { text?: string; error?: string };
      } catch {
        continue;
      }
      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.text) {
        fullText += parsed.text;
        onChunk(parsed.text);
      }
    }
    return false;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex = buffer.indexOf('\n\n');
    while (sepIndex !== -1) {
      const rawBlock = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      if (processEventBlock(rawBlock)) {
        return fullText;
      }
      sepIndex = buffer.indexOf('\n\n');
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    processEventBlock(buffer);
  }
  return fullText;
}

export async function requestChatReply(params: {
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
  history: ChatMessage[];
}): Promise<string> {
  const headers = await getAuthRequestHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      question: params.question,
      targetLanguage: params.targetLanguage,
      documentContext: params.documentContext,
      history: params.history.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    }),
  });
  notifyQuotaUpdated();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to answer your question right now.');
  }
  return String(data?.reply ?? '');
}

export async function streamChatReply(
  params: {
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
    history: ChatMessage[];
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const headers = await getAuthRequestHeaders({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  const res = await fetch('/api/ai/chat/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      question: params.question,
      targetLanguage: params.targetLanguage,
      documentContext: params.documentContext,
      history: params.history.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    }),
    signal,
  });

  return consumeSseStream(res, onChunk);
}

export async function requestTranslation(text: string, targetLanguage: string): Promise<string> {
  const data = await fetchJsonWithTimeout<{ translated?: string }>(
    '/api/ai/translate',
    { text, targetLanguage },
    'Translation request failed',
    45000,
  );
  return String(data?.translated ?? '');
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function formatExplanationAsText(
  result: ExplanationResult,
  meta: { fileName: string; targetLanguage: string; styleLabel: string },
): string {
  const lines: string[] = [
    `UNDERSTANDME — EXPLANATION EXPORT`,
    `================================`,
    `Title: ${result.title}`,
    `Source: ${meta.fileName}`,
    `Detected Source Language: ${result.detectedSourceLanguage}`,
    `Output Language: ${meta.targetLanguage}`,
    `Explanation Style: ${meta.styleLabel}`,
    '',
  ];

  if (result.professionalAdviceNotice) {
    lines.push('NOTE:', result.professionalAdviceNotice, '');
  }

  lines.push('SUMMARY', '-------', result.summary, '');
  lines.push('MAIN EXPLANATION', '----------------', result.explanation, '');

  if (result.extractedText) {
    lines.push('EXTRACTED TEXT', '--------------', result.extractedText, '');
  }

  if (result.importantPoints.length > 0) {
    lines.push('IMPORTANT POINTS', '----------------');
    result.importantPoints.forEach((pt, i) => lines.push(`${i + 1}. ${pt}`));
    lines.push('');
  }

  if (result.terminology.length > 0) {
    lines.push('KEY WORDS & MEANINGS', '--------------------');
    result.terminology.forEach((t) => {
      lines.push(`- ${t.term}: ${t.meaning}${t.example ? ` (Example: ${t.example})` : ''}`);
    });
    lines.push('');
  }

  if (result.stepByStep.length > 0) {
    lines.push('STEP-BY-STEP BREAKDOWN', '----------------------');
    result.stepByStep.forEach((st) => lines.push(`${st.step}. ${st.title} — ${st.detail}`));
    lines.push('');
  }

  if (result.qa.length > 0) {
    lines.push('QUESTIONS & ANSWERS', '-------------------');
    result.qa.forEach((q) => {
      lines.push(`Q: ${q.question}`);
      lines.push(`A: ${q.answer}`, '');
    });
  }

  if (result.sourceReferences.length > 0) {
    lines.push('SOURCE REFERENCES', '-----------------');
    result.sourceReferences.forEach((r) => lines.push(`- ${r.section}: ${r.note}`));
    lines.push('');
  }

  if (result.uncertaintyNotes) {
    lines.push('UNCERTAINTY NOTES', '-----------------', result.uncertaintyNotes, '');
  }

  return lines.join('\n');
}
