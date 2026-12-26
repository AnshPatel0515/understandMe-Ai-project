import {
  consumeSseStream,
  describeHttpError,
  fileToBase64,
  getAuthRequestHeaders,
  notifyQuotaUpdated,
} from './api';
import { ALLOWED_EXTENSIONS, FIELD_LIMITS } from './constants';

export interface SourcePayload {
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}

export function inferSafeMimeType(file: File): string {
  if (file.type === 'image/jpg') return 'image/jpeg';
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'txt':
      return 'text/plain';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    default:
      return 'application/octet-stream';
  }
}

export function validateToolFile(file: File): string | null {
  const ext = '.' + (file.name.split('.').pop()?.toLowerCase() ?? '');
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return 'Unsupported file type. Upload PDF, DOCX, TXT, JPG, JPEG, PNG, or WEBP.';
  }
  if (file.size > 12 * 1024 * 1024) {
    return 'File is larger than 12 MB. Please select a smaller file.';
  }
  return null;
}

export async function buildSourcePayload(opts: {
  mode: 'file' | 'text';
  file: File | null;
  text: string;
  fallbackTitle: string;
}): Promise<SourcePayload> {
  if (opts.mode === 'file') {
    if (!opts.file) throw new Error('Please upload a file first.');
    const mimeType = inferSafeMimeType(opts.file);
    const kind: SourcePayload['kind'] = mimeType.startsWith('image/') ? 'image' : 'document';
    const base64Data = await fileToBase64(opts.file);
    return { kind, fileName: opts.file.name, mimeType, base64Data };
  }
  const trimmed = opts.text.trim();
  if (!trimmed) throw new Error('Please paste some text first.');
  return {
    kind: 'text',
    fileName: opts.fallbackTitle,
    mimeType: 'text/plain',
    textContent: trimmed.slice(0, FIELD_LIMITS.PASTED_TEXT_MAX),
  };
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 55000): Promise<T> {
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
    throw new Error(describeHttpError(res.status, rawBody));
  }

  try {
    return JSON.parse(rawBody) as T;
  } catch {
    throw new Error('The server returned an unreadable response. Please try again.');
  }
}

export async function requestStandaloneChat(payload: {
  question: string;
  targetLanguage: string;
  documentContext?: {
    title: string;
    summary?: string;
    explanation?: string;
    extractedText?: string;
  };
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<string> {
  const data = await postJson<{ reply: string }>('/api/ai/assistant-chat', {
    ...payload,
    history: payload.history.slice(-6),
  });
  return data.reply;
}

export async function streamStandaloneChat(
  payload: {
    question: string;
    targetLanguage: string;
    documentContext?: {
      title: string;
      summary?: string;
      explanation?: string;
      extractedText?: string;
    };
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const headers = await getAuthRequestHeaders({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  const res = await fetch('/api/ai/assistant-chat/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...payload,
      history: payload.history.slice(-6),
    }),
    signal,
  });
  return consumeSseStream(res, onChunk);
}

export interface QuizQuestion {
  id: number;
  type: 'mcq' | 'true_false' | 'short';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface QuizResponse {
  title: string;
  questions: QuizQuestion[];
}

export async function requestQuiz(payload: {
  source: SourcePayload;
  targetLanguage: string;
  questionCount: number;
  difficulty: 'easy' | 'medium' | 'hard';
}): Promise<QuizResponse> {
  const data = await postJson<{ quiz?: QuizResponse }>('/api/ai/quiz', payload, 55000);
  if (!data?.quiz || !Array.isArray(data.quiz.questions) || data.quiz.questions.length === 0) {
    throw new Error('No quiz questions were returned. Please try again with clearer source content.');
  }
  return data.quiz;
}

export interface PresentationSlide {
  slideNumber: number;
  title: string;
  bullets: string[];
  speakerNotes: string;
}

export interface PresentationDeck {
  deckTitle: string;
  subtitle: string;
  slides: PresentationSlide[];
}

export async function requestPresentation(payload: {
  source?: SourcePayload;
  topic?: string;
  targetLanguage: string;
  slideCount: number;
}): Promise<PresentationDeck> {
  const data = await postJson<{ deck: PresentationDeck }>('/api/ai/presentation', payload);
  return data.deck;
}

export interface ResumeAnalysis {
  summary: string;
  strengths: string[];
  improvements: Array<{ area: string; suggestion: string; exampleRewrite: string }>;
  interviewQuestions: Array<{ question: string; whyAsked: string }>;
  missingDetailsToConsider: string[];
}

export async function requestResumeAnalysis(payload: {
  source: SourcePayload;
  targetRole?: string;
  targetLanguage: string;
}): Promise<ResumeAnalysis> {
  const data = await postJson<{ analysis: ResumeAnalysis }>('/api/ai/resume', payload);
  return data.analysis;
}

export interface ComparisonResult {
  overview: string;
  commonPoints: string[];
  differences: Array<{ topic: string; documentA: string; documentB: string }>;
  changedSections: Array<{ section: string; changeSummary: string }>;
  importantChanges: string[];
}

export async function requestDocumentComparison(payload: {
  docA: SourcePayload;
  docB: SourcePayload;
  targetLanguage: string;
}): Promise<ComparisonResult> {
  const data = await postJson<{ comparison: ComparisonResult }>('/api/ai/compare', payload);
  return data.comparison;
}

export interface MindMapData {
  centralTopic: string;
  summary: string;
  branches: Array<{ title: string; note: string; children: string[] }>;
}

export async function requestMindMap(payload: {
  source: SourcePayload;
  targetLanguage: string;
}): Promise<MindMapData> {
  const data = await postJson<{ mindMap: MindMapData }>('/api/ai/mindmap', payload);
  return data.mindMap;
}

export interface VideoResult {
  title: string;
  summary: string;
  topics: string[];
  keyPoints: string[];
  timestamps: Array<{ time: string; topic: string }>;
  notes: string;
}

export async function requestVideoExplanation(payload: {
  mode: 'upload' | 'transcript';
  fileName: string;
  mimeType?: string;
  base64Data?: string;
  transcript?: string;
  targetLanguage: string;
}): Promise<VideoResult> {
  const data = await postJson<{ videoResult: VideoResult }>('/api/ai/video', payload);
  return data.videoResult;
}

export interface WebsiteResult {
  url: string;
  originalTitle: string;
  title: string;
  summary: string;
  explanation: string;
  keyPoints: string[];
  difficultTerms: Array<{ term: string; meaning: string }>;
  uncertaintyNotes: string;
}

export async function requestWebsiteExplanation(payload: {
  url: string;
  targetLanguage: string;
}): Promise<WebsiteResult> {
  const data = await postJson<{ websiteResult: WebsiteResult }>('/api/ai/website', payload);
  return data.websiteResult;
}

export interface FormGuideResult {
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
}

export async function requestFormAnalysis(payload: {
  source: SourcePayload;
  targetLanguage: string;
}): Promise<FormGuideResult> {
  const data = await postJson<{ formGuide: FormGuideResult }>('/api/ai/form', payload);
  return data.formGuide;
}

export interface StudyGuideSection {
  heading: string;
  explanation: string;
  keyPoints: string[];
}

export interface StudyGuideResult {
  title: string;
  overview: string;
  quickSummary: string;
  sections: StudyGuideSection[];
  keyConcepts: Array<{ term: string; definition: string }>;
  studyNotes: string[];
  followUpSuggestions: string[];
}

export async function requestStudyGuide(payload: {
  source?: SourcePayload;
  topic?: string;
  targetLanguage: string;
}): Promise<StudyGuideResult> {
  const data = await postJson<{ studyGuide?: StudyGuideResult }>(
    '/api/ai/study-mode',
    payload,
    55000,
  );
  if (!data?.studyGuide) {
    throw new Error('No study guide was returned. Please try again.');
  }
  return data.studyGuide;
}

// ---------- 10 New AI Platform Upgrade Client APIs ----------

export interface AskDocIngestResult {
  documentId?: string;
  title: string;
  detectedLanguage: string;
  pageCountLabel: string;
  summary: string;
  suggestedQuestions: string[];
  fullText: string;
  extractionMethod?: string;
}

export async function requestAskDocIngest(payload: {
  source: SourcePayload;
  targetLanguage: string;
}): Promise<AskDocIngestResult> {
  const data = await postJson<{ document: AskDocIngestResult }>(
    '/api/ai/ask-document/ingest',
    payload,
    60000,
  );
  return data.document;
}

export async function streamAskDocument(
  payload: {
    question: string;
    targetLanguage: string;
    documentId?: string;
    documentTitle: string;
    documentText?: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const headers = await getAuthRequestHeaders({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  const res = await fetch('/api/ai/ask-document/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...payload, history: payload.history.slice(-6) }),
    signal,
  });
  return consumeSseStream(res, onChunk);
}

export interface GeneratedFlashcardDeck {
  title: string;
  cards: Array<{ id: string; question: string; answer: string; hint: string; learned: boolean }>;
}

export async function requestFlashcards(payload: {
  source: SourcePayload;
  targetLanguage: string;
  cardCount: number;
}): Promise<GeneratedFlashcardDeck> {
  const data = await postJson<{ deck: GeneratedFlashcardDeck }>('/api/ai/flashcards', payload, 55000);
  return data.deck;
}

export interface ExamPaperResponse {
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questions: QuizQuestion[];
}

export async function requestExamPaper(payload: {
  source: SourcePayload;
  targetLanguage: string;
  questionCount: number;
  difficulty: 'easy' | 'medium' | 'hard';
  includeTypes: Array<'mcq' | 'true_false' | 'short'>;
}): Promise<ExamPaperResponse> {
  const data = await postJson<{ exam: ExamPaperResponse }>('/api/ai/exam/generate', payload, 60000);
  return data.exam;
}

export async function requestGradeShortAnswers(payload: {
  targetLanguage: string;
  items: Array<{ id: number; question: string; correctAnswer: string; userAnswer: string }>;
}): Promise<Array<{ id: number; isCorrect: boolean; feedback: string }>> {
  const data = await postJson<{ grades: Array<{ id: number; isCorrect: boolean; feedback: string }> }>(
    '/api/ai/exam/grade-short',
    payload,
    45000,
  );
  return data.grades || [];
}

export interface DocumentTranslationResult {
  title: string;
  detectedSourceLanguage: string;
  targetLanguage: string;
  originalText: string;
  translatedText: string;
  sections: Array<{ heading: string; original: string; translated: string }>;
  notes: string;
}

export async function requestDocumentTranslation(payload: {
  source: SourcePayload;
  sourceLanguage: string;
  targetLanguage: string;
}): Promise<DocumentTranslationResult> {
  const data = await postJson<{ translation: DocumentTranslationResult }>(
    '/api/ai/document-translate',
    payload,
    70000,
  );
  return data.translation;
}

export interface WritingHelperResult {
  improvedText: string;
  summaryOfChanges: string;
  corrections: Array<{ original: string; corrected: string; reason: string }>;
  readabilityTips: string[];
}

export async function requestWritingHelper(payload: {
  text: string;
  task: 'grammar' | 'structure' | 'rewrite' | 'simplify';
  tone: 'professional' | 'friendly' | 'formal' | 'simple';
  targetLanguage: string;
}): Promise<WritingHelperResult> {
  const data = await postJson<{ result: WritingHelperResult }>('/api/ai/writing-helper', payload, 45000);
  return data.result;
}

export interface OcrScanResult {
  detectedScriptOrLanguage: string;
  contentType: string;
  confidenceLevel: 'high' | 'medium' | 'low';
  confidenceNote: string;
  extractedText: string;
  uncertainSegments: Array<{ excerpt: string; reason: string }>;
}

export async function requestOcrScan(payload: {
  source: SourcePayload;
  targetLanguage: string;
}): Promise<OcrScanResult> {
  const data = await postJson<{ ocr: OcrScanResult }>('/api/ai/ocr', payload, 55000);
  return data.ocr;
}

export type SmartSummaryMode =
  | '30_sec'
  | '1_min'
  | 'short'
  | 'detailed'
  | 'bullet_points'
  | 'beginner';

export interface SmartSummaryResult {
  title: string;
  summaryText: string;
  keyTakeaways: string[];
  estimatedReadTime: string;
}

export async function requestSmartSummary(payload: {
  source: SourcePayload;
  mode: SmartSummaryMode;
  targetLanguage: string;
}): Promise<SmartSummaryResult> {
  const data = await postJson<{ summary: SmartSummaryResult }>('/api/ai/smart-summary', payload, 55000);
  return data.summary;
}

export async function streamAiTutor(
  payload: {
    question: string;
    targetLanguage: string;
    level: 'beginner' | 'school' | 'college' | 'professional';
    subject?: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const headers = await getAuthRequestHeaders({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  const res = await fetch('/api/ai/tutor/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...payload, history: payload.history.slice(-10) }),
    signal,
  });
  return consumeSseStream(res, onChunk);
}

// ---------- 15 New Advanced AI Capabilities Client APIs ----------

export async function streamVoiceAssistant(
  payload: {
    question: string;
    targetLanguage: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const headers = await getAuthRequestHeaders({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });
  const res = await fetch('/api/ai/voice-assistant/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...payload, history: payload.history.slice(-8) }),
    signal,
  });
  return consumeSseStream(res, onChunk);
}

export interface YouTubeExplainerResult {
  videoId: string;
  url: string;
  transcriptAvailable: boolean;
  transcriptSource: 'manual' | 'public_captions' | 'unavailable';
  title: string;
  summary: string;
  keyTopics: string[];
  studyQuestions: Array<{ question: string; answer: string }>;
  revisionNotes: string[];
  limitationNote: string;
}

export async function requestYouTubeExplain(payload: {
  url: string;
  targetLanguage: string;
  manualTranscript?: string;
}): Promise<YouTubeExplainerResult> {
  const data = await postJson<{ result: YouTubeExplainerResult }>('/api/ai/youtube-explainer', payload, 60000);
  return data.result;
}

export interface UrlExplainerResult {
  url: string;
  originalTitle: string;
  title: string;
  summary: string;
  difficultSections: Array<{ section: string; simpleExplanation: string }>;
  keyTakeaways: string[];
  actionPoints: string[];
  uncertaintyNotes: string;
}

export async function requestUrlExplain(payload: {
  url: string;
  targetLanguage: string;
}): Promise<UrlExplainerResult> {
  const data = await postJson<{ result: UrlExplainerResult }>('/api/ai/url-explainer', payload, 55000);
  return data.result;
}

export interface MathSolverResult {
  problemStatement: string;
  topic: string;
  finalAnswer: string;
  steps: Array<{ stepNumber: number; title: string; work: string; explanation: string }>;
  formulasUsed: Array<{ formula: string; meaning: string }>;
  verificationNote: string;
  commonMistakes: string[];
}

export async function requestMathSolver(payload: {
  problemText?: string;
  source?: SourcePayload;
  targetLanguage: string;
  detailLevel: 'concise' | 'step_by_step' | 'beginner';
}): Promise<MathSolverResult> {
  const data = await postJson<{ solution: MathSolverResult }>('/api/ai/math-solver', payload, 60000);
  return data.solution;
}

export interface CodeExplainerResult {
  detectedLanguage: string;
  summary: string;
  walkthrough: Array<{ part: string; explanation: string }>;
  bugsAndIssues: Array<{ severity: 'high' | 'medium' | 'low'; issue: string; fix: string }>;
  improvements: string[];
  algorithmNotes: string;
  exampleSnippet: string;
}

export async function requestCodeExplainer(payload: {
  code: string;
  language: string;
  mode: 'explain' | 'bugs' | 'improve' | 'algorithm' | 'examples';
  targetLanguage: string;
}): Promise<CodeExplainerResult> {
  const data = await postJson<{ result: CodeExplainerResult }>('/api/ai/code-explainer', payload, 55000);
  return data.result;
}

export interface EmailWriterResult {
  subject: string;
  salutation: string;
  body: string;
  closing: string;
  alternatives: string[];
  tips: string[];
}

export async function requestEmailWriter(payload: {
  type: 'professional_email' | 'job_application' | 'business_letter' | 'formal_letter' | 'personal_message';
  tone: 'formal' | 'professional' | 'polite' | 'friendly' | 'concise';
  recipient: string;
  senderName: string;
  purpose: string;
  keyPoints?: string;
  targetLanguage: string;
}): Promise<EmailWriterResult> {
  const data = await postJson<{ result: EmailWriterResult }>('/api/ai/email-writer', payload, 45000);
  return data.result;
}

export interface KnowledgeGraphResult {
  topic: string;
  summary: string;
  nodes: Array<{ id: string; label: string; group: string; description: string; keyFact: string }>;
  edges: Array<{ source: string; target: string; label: string }>;
}

export async function requestKnowledgeGraph(payload: {
  topicOrText: string;
  source?: SourcePayload;
  targetLanguage: string;
  maxNodes: number;
}): Promise<KnowledgeGraphResult> {
  const data = await postJson<{ graph: KnowledgeGraphResult }>('/api/ai/knowledge-graph', payload, 55000);
  return data.graph;
}

export interface GeneratedStudyPlan {
  title: string;
  overview: string;
  revisionTips: string[];
  days: Array<{
    id: string;
    dayNumber: number;
    dateLabel: string;
    focus: string;
    tasks: Array<{ id: string; topic: string; durationMinutes: number; completed: boolean; notes?: string }>;
  }>;
}

export async function requestStudyPlan(payload: {
  title: string;
  syllabus: string;
  examDate: string;
  hoursPerDay: number;
  daysCount: number;
  targetLanguage: string;
}): Promise<GeneratedStudyPlan> {
  const data = await postJson<{ plan: GeneratedStudyPlan }>('/api/ai/study-planner', payload, 55000);
  return data.plan;
}

export interface InterviewQuestionItem {
  id: number;
  category: string;
  question: string;
  whatInterviewerChecks: string;
  sampleAnswer: string;
}

export interface InterviewPrepResult {
  roleSummary: string;
  questions: InterviewQuestionItem[];
  preparationTips: string[];
}

export async function requestInterviewQuestions(payload: {
  role: string;
  level: 'fresher' | 'mid' | 'senior' | 'executive';
  focus: 'mixed' | 'behavioral' | 'technical' | 'hr';
  count: number;
  jobDescription?: string;
  targetLanguage: string;
}): Promise<InterviewPrepResult> {
  const data = await postJson<{ result: InterviewPrepResult }>('/api/ai/interview/questions', payload, 55000);
  return data.result;
}

export interface InterviewEvaluationResult {
  score: number;
  verdict: string;
  strengths: string[];
  improvements: string[];
  sampleAnswer: string;
}

export async function requestInterviewEvaluation(payload: {
  role: string;
  level: string;
  question: string;
  userAnswer: string;
  targetLanguage: string;
}): Promise<InterviewEvaluationResult> {
  const data = await postJson<{ evaluation: InterviewEvaluationResult }>(
    '/api/ai/interview/evaluate',
    payload,
    45000,
  );
  return data.evaluation;
}

export interface BusinessAnalysisResult {
  documentType: string;
  title: string;
  executiveSummary: string;
  extractedFacts: Array<{ label: string; value: string; sourceLocation: string }>;
  aiInterpretations: Array<{ point: string; reasoning: string }>;
  unusualOrMissingInfo: Array<{ severity: 'high' | 'medium' | 'low'; item: string; whyItMatters: string }>;
  suggestedNextActions: string[];
  disclaimer: string;
}

export async function requestBusinessAnalysis(payload: {
  source: SourcePayload;
  docCategory: 'auto' | 'invoice' | 'contract' | 'financial_report' | 'proposal' | 'policy';
  targetLanguage: string;
}): Promise<BusinessAnalysisResult> {
  const data = await postJson<{ analysis: BusinessAnalysisResult }>('/api/ai/business-analyzer', payload, 65000);
  return data.analysis;
}

export interface GeneratedNotesResult {
  title: string;
  summary: string;
  sections: Array<{ heading: string; bullets: string[] }>;
  keyConcepts: string[];
  revisionPoints: string[];
}

export async function requestStructuredNotes(payload: {
  subject: string;
  source?: SourcePayload;
  topicOrText?: string;
  style: 'structured' | 'chapter_summary' | 'revision_sheet' | 'key_concepts';
  targetLanguage: string;
}): Promise<GeneratedNotesResult> {
  const data = await postJson<{ notes: GeneratedNotesResult }>('/api/ai/notes-generator', payload, 55000);
  return data.notes;
}

export interface LanguagePracticeResult {
  title: string;
  overview: string;
  vocabulary: Array<{ word: string; pronunciationHint: string; meaning: string; example: string }>;
  exercises: Array<{ prompt: string; hint: string; answer: string; explanation: string }>;
  dialogueLines: Array<{ speaker: string; line: string; translation: string }>;
}

export async function requestLanguagePractice(payload: {
  practiceLanguage: string;
  supportLanguage: string;
  mode: 'vocabulary' | 'grammar' | 'conversation';
  level: 'beginner' | 'intermediate' | 'advanced';
  topic: string;
}): Promise<LanguagePracticeResult> {
  const data = await postJson<{ practice: LanguagePracticeResult }>('/api/ai/language-practice', payload, 50000);
  return data.practice;
}

export interface LanguageCheckResult {
  isNatural: boolean;
  correctedSentence: string;
  explanation: string;
  mistakes: Array<{ original: string; correction: string; reason: string }>;
  betterAlternatives: string[];
}

export async function requestLanguageCheck(payload: {
  practiceLanguage: string;
  supportLanguage: string;
  userSentence: string;
}): Promise<LanguageCheckResult> {
  const data = await postJson<{ feedback: LanguageCheckResult }>('/api/ai/language-practice/check', payload, 45000);
  return data.feedback;
}

export interface FactCheckResult {
  webSearchUsed: boolean;
  overallSummary: string;
  claims: Array<{
    claim: string;
    verdict: 'verified' | 'disputed' | 'unverified';
    explanation: string;
    evidenceNote: string;
  }>;
  sources: Array<{ url: string; title?: string }>;
  limitationNote: string;
  rawReport: string;
}

export async function requestFactCheck(payload: {
  text: string;
  targetLanguage: string;
}): Promise<FactCheckResult> {
  const data = await postJson<{ result: FactCheckResult }>('/api/ai/fact-checker', payload, 65000);
  return data.result;
}

export interface PersonalizationResult {
  headline: string;
  explanationStyleTip: string;
  recommendedTools: Array<{ route: string; title: string; reason: string }>;
  suggestedActivities: string[];
  revisionTopics: string[];
}

export async function requestPersonalization(payload: {
  targetLanguage: string;
  preferredComplexity: 'simple' | 'standard' | 'advanced';
  learningGoal: string;
  recentTools: string[];
  favoriteTools: string[];
  examCount: number;
  avgExamScore: number | null;
  historyCount: number;
}): Promise<PersonalizationResult> {
  const data = await postJson<{ recommendations: PersonalizationResult }>(
    '/api/ai/personalization',
    payload,
    45000,
  );
  return data.recommendations;
}



