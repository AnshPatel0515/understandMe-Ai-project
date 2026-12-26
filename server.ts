import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import {
  GEMINI_MODEL,
  generateChatReply,
  generateExplanation,
  isGeminiConfigured,
  mapGeminiError,
  streamChatReply,
  translateText,
} from './server/aiService.ts';
import { getRecentAiTimings } from './server/aiCore.ts';
import {
  analyzeFormDocument,
  analyzeResumeContent,
  compareTwoDocuments,
  explainVideoSource,
  explainWebsiteUrl,
  generateMindMapTree,
  generatePresentationDeck,
  generateQuizFromSource,
  generateStandaloneChat,
  generateStudyGuide,
  streamStandaloneChat,
} from './server/toolsService.ts';
import {
  generateExamPaper,
  generateFlashcardDeck,
  generateSmartSummary,
  gradeExamShortAnswers,
  improveWritingContent,
  ingestDocumentForQA,
  scanDocumentOcr,
  streamAiTutorReply,
  streamAskDocumentReply,
  translateDocumentSource,
} from './server/upgradeToolsService.ts';
import {
  analyzeBusinessDocument,
  evaluateInterviewAnswer,
  evaluateLanguagePractice,
  explainCodeSnippet,
  explainWebpageSafe,
  explainYouTubeVideo,
  factCheckText,
  generateInterviewQuestions,
  generateKnowledgeGraph,
  generateLanguagePractice,
  generatePersonalizationRecommendations,
  generateStructuredNotes,
  generateStudyPlan,
  solveMathProblem,
  streamVoiceAssistantReply,
  writeEmailOrLetter,
} from './server/advancedToolsService.ts';
import {
  adminSetFreeAccess,
  adminSetSuspension,
  adminUpdateUserPlan,
  getAdminOverview,
  getAdminUpiConfig,
  getPlatformPricingConfig,
  getPublicUpiConfig,
  getSubscriptionStatusForRequest,
  listAdminUsers,
  listAllUpiPayments,
  listUserUpiPayments,
  maybeRefundOnServerError,
  requireAiAccess,
  requireAuthenticatedUser,
  requireOwner,
  submitManualUpiPayment,
  updatePlatformPricingConfig,
  updateUpiConfig,
  verifyUpiPayment,
  type VerifiedAuthUser,
} from './server/subscriptionService.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '22mb' }));

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests in a short time. Please wait a minute before trying again.',
  },
});

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_BYTES = 12 * 1024 * 1024;

const sourceSchema = z.object({
  kind: z.enum(['document', 'image', 'text']),
  fileName: z.string().min(1).max(240),
  mimeType: z.string().min(1).max(120),
  base64Data: z.string().optional(),
  textContent: z.string().max(60000).optional(),
});

const explainSchema = sourceSchema.extend({
  targetLanguage: z.string().min(2).max(60),
  style: z.enum([
    'eli10',
    'super_simple',
    'detailed',
    'step_by_step',
    'important_points',
    'qa',
    'translate_explain',
  ]),
  userGoal: z.string().max(400).optional(),
});

const chatSchema = z.object({
  question: z.string().min(1).max(2000),
  targetLanguage: z.string().min(2).max(60),
  documentContext: z.object({
    title: z.string().max(240),
    summary: z.string().max(3000),
    explanation: z.string().max(20000),
    extractedText: z.string().max(20000).optional(),
    importantPoints: z.array(z.string().max(1000)).max(20).optional(),
    sourceReferences: z
      .array(z.object({ section: z.string().max(200), note: z.string().max(1000) }))
      .max(20)
      .optional(),
  }),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(5000),
      }),
    )
    .max(20),
});

const standaloneChatSchema = z.object({
  question: z.string().min(1).max(2500),
  targetLanguage: z.string().min(2).max(60),
  documentContext: z
    .object({
      title: z.string().max(240),
      summary: z.string().max(3000).optional(),
      explanation: z.string().max(20000).optional(),
      extractedText: z.string().max(20000).optional(),
    })
    .optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(5000) }))
    .max(24),
});

const translateSchema = z.object({
  text: z.string().min(1).max(15000),
  targetLanguage: z.string().min(2).max(60),
});

const quizSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
  questionCount: z.number().int().min(3).max(15),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

const presentationSchema = z.object({
  source: sourceSchema.optional(),
  topic: z.string().max(1000).optional(),
  targetLanguage: z.string().min(2).max(60),
  slideCount: z.number().int().min(3).max(12),
});

const resumeSchema = z.object({
  source: sourceSchema,
  targetRole: z.string().max(200).optional(),
  targetLanguage: z.string().min(2).max(60),
});

const compareSchema = z.object({
  docA: sourceSchema,
  docB: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
});

const mindMapSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
});

const videoSchema = z.object({
  mode: z.enum(['upload', 'transcript']),
  fileName: z.string().min(1).max(240),
  mimeType: z.string().max(120).optional(),
  base64Data: z.string().optional(),
  transcript: z.string().max(60000).optional(),
  targetLanguage: z.string().min(2).max(60),
});

const websiteSchema = z.object({
  url: z.string().min(4).max(2000),
  targetLanguage: z.string().min(2).max(60),
});

const formSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
});

const studyModeSchema = z.object({
  source: sourceSchema.optional(),
  topic: z.string().max(1500).optional(),
  targetLanguage: z.string().min(2).max(60),
});

function validateSourcePayload(src: z.infer<typeof sourceSchema>): string | null {
  if (!ALLOWED_MIME_TYPES.has(src.mimeType)) {
    return 'Unsupported file type. Upload PDF, DOCX, TXT, JPG, JPEG, PNG, or WEBP.';
  }
  if (src.base64Data) {
    const approxBytes = Math.floor((src.base64Data.length * 3) / 4);
    if (approxBytes > MAX_BYTES) {
      return 'File exceeds the 12 MB limit. Please upload a smaller file.';
    }
  }
  return null;
}

function sendAiError(req: Request, res: Response, routeLabel: string, error: unknown) {
  const mapped = mapGeminiError(error);
  console.error(`[UnderstandMe] ${routeLabel} error:`, mapped.status, mapped.message);
  // Preserve explicit user-safe 4xx/5xx messages from toolsService validation
  const customStatus = (error as { statusCode?: number })?.statusCode;
  if (customStatus && customStatus >= 400 && customStatus < 500 && error instanceof Error) {
    res.status(customStatus).json({ error: error.message });
    return;
  }
  if (customStatus === 502 && error instanceof Error) {
    maybeRefundOnServerError(req, 502);
    res.status(502).json({ error: error.message });
    return;
  }
  maybeRefundOnServerError(req, mapped.status);
  res.status(mapped.status).json({ error: mapped.message });
}

app.get('/api/ai/health', (_req: Request, res: Response) => {
  res.json({ geminiConfigured: isGeminiConfigured(), model: GEMINI_MODEL });
});

app.get('/api/pricing/config', (_req: Request, res: Response) => {
  res.json({ pricing: getPlatformPricingConfig(), upi: getPublicUpiConfig() });
});

app.get('/api/subscription/status', async (req: Request, res: Response) => {
  const result = await getSubscriptionStatusForRequest(req);
  if (!result.ok) {
    res.status(result.httpStatus).json({ error: result.error });
    return;
  }
  res.json({ subscription: result.status });
});

// ---------- Manual UPI Payment Submission (Authenticated User) ----------
const upiSubmitSchema = z.object({
  plan: z.enum(['basic', 'pro', 'yearly_pro']),
  utrReference: z.string().min(6).max(64),
  payerName: z.string().min(1).max(120),
  note: z.string().max(400).optional(),
});

app.get('/api/payments/upi-config', (_req: Request, res: Response) => {
  res.json({ upi: getPublicUpiConfig() });
});

app.get('/api/payments/my-requests', requireAuthenticatedUser, (req: Request, res: Response) => {
  const authUser = (req as Request & { authUser: VerifiedAuthUser }).authUser;
  res.json({ payments: listUserUpiPayments(authUser.uid) });
});

app.post('/api/payments/upi-submit', aiLimiter, requireAuthenticatedUser, (req: Request, res: Response) => {
  const authUser = (req as Request & { authUser: VerifiedAuthUser }).authUser;
  const parsed = upiSubmitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid plan, payer name, and UPI transaction reference (6–64 characters).' });
    return;
  }
  try {
    const payment = submitManualUpiPayment(authUser, parsed.data);
    res.status(201).json({ payment });
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode || 400;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Unable to submit payment request.' });
  }
});

// ---------- Protected Owner / Super Admin Endpoints ----------

const adminPlanSchema = z.object({
  plan: z.enum(['trial', 'basic', 'pro', 'yearly_pro', 'expired']),
});

const adminFreeAccessSchema = z.object({
  granted: z.boolean(),
});

const adminSuspensionSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().max(240).optional(),
});

const adminPricingSchema = z.object({
  basicMonthlyPriceInr: z.number().int().min(0).max(100000),
  proMonthlyPriceInr: z.number().int().min(0).max(100000),
  yearlyProPriceInr: z.number().int().min(0).max(1000000),
  trialDailyLimit: z.number().int().min(0).max(10000),
  basicDailyLimit: z.number().int().min(0).max(10000),
  proDailyLimit: z.number().int().min(0).max(10000),
  yearlyProDailyLimit: z.number().int().min(0).max(10000),
  freeTrialDays: z.number().int().min(1).max(365),
  freeTrialEnabled: z.boolean(),
  basicEnabled: z.boolean(),
  proEnabled: z.boolean(),
  yearlyProEnabled: z.boolean(),
});

const adminUidRegex = /^[a-zA-Z0-9_\-]{1,128}$/;

app.get('/api/admin/overview', requireOwner, async (req: Request, res: Response) => {
  try {
    const ownerUser = (req as Request & { ownerUser: VerifiedAuthUser }).ownerUser;
    const stats = await getAdminOverview(ownerUser);
    const pricing = getPlatformPricingConfig();
    res.json({ stats, pricing });
  } catch (err) {
    console.error('[UnderstandMe] /api/admin/overview error:', err);
    res.status(500).json({ error: 'Unable to load admin overview.' });
  }
});

app.get('/api/admin/users', requireOwner, async (req: Request, res: Response) => {
  try {
    const ownerUser = (req as Request & { ownerUser: VerifiedAuthUser }).ownerUser;
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const users = await listAdminUsers(ownerUser, q);
    res.json({ users });
  } catch (err) {
    console.error('[UnderstandMe] /api/admin/users error:', err);
    res.status(500).json({ error: 'Unable to load user directory.' });
  }
});

app.patch('/api/admin/users/:uid/plan', requireOwner, (req: Request, res: Response) => {
  const uid = String(req.params.uid || '');
  if (!adminUidRegex.test(uid)) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = adminPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select a valid subscription plan.' });
    return;
  }
  try {
    const user = adminUpdateUserPlan(uid, parsed.data.plan);
    res.json({ user });
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode || 400;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Unable to update user plan.' });
  }
});

app.patch('/api/admin/users/:uid/free-access', requireOwner, (req: Request, res: Response) => {
  const uid = String(req.params.uid || '');
  if (!adminUidRegex.test(uid)) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = adminFreeAccessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid free access payload.' });
    return;
  }
  try {
    const user = adminSetFreeAccess(uid, parsed.data.granted);
    res.json({ user });
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode || 400;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Unable to update free access.' });
  }
});

app.patch('/api/admin/users/:uid/suspension', requireOwner, (req: Request, res: Response) => {
  const uid = String(req.params.uid || '');
  if (!adminUidRegex.test(uid)) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = adminSuspensionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid suspension payload.' });
    return;
  }
  try {
    const user = adminSetSuspension(uid, parsed.data.suspended, parsed.data.reason);
    res.json({ user });
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode || 400;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Unable to update account status.' });
  }
});

app.put('/api/admin/pricing', requireOwner, (req: Request, res: Response) => {
  const parsed = adminPricingSchema.safeParse(req.body);
  if (!parsed.success) {
    const detail = parsed.error.issues[0]?.message;
    res.status(400).json({ error: detail ? `Invalid pricing config: ${detail}` : 'Invalid pricing values.' });
    return;
  }
  const pricing = updatePlatformPricingConfig(parsed.data);
  res.json({ pricing });
});

const adminUpiConfigSchema = z.object({
  enabled: z.boolean(),
  upiId: z.string().max(120),
  payeeName: z.string().max(120),
  instructions: z.string().max(1000),
  qrCodeDataUrl: z
    .string()
    .max(550000)
    .refine(
      (v) => v === '' || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
      'QR code must be a valid PNG, JPEG, or WEBP image under 400 KB.',
    )
    .optional(),
});

const adminVerifyPaymentSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reviewNote: z.string().max(240).optional(),
});

app.get('/api/admin/upi-config', requireOwner, (_req: Request, res: Response) => {
  res.json({ upi: getAdminUpiConfig() });
});

app.put('/api/admin/upi-config', requireOwner, (req: Request, res: Response) => {
  const parsed = adminUpiConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid UPI configuration values.' });
    return;
  }
  if (parsed.data.enabled && parsed.data.upiId.trim().length < 3) {
    res.status(400).json({ error: 'Enter a valid UPI ID before enabling manual UPI payments.' });
    return;
  }
  res.json({ upi: updateUpiConfig(parsed.data) });
});

app.get('/api/admin/payments', requireOwner, (_req: Request, res: Response) => {
  res.json({ payments: listAllUpiPayments() });
});

app.patch('/api/admin/payments/:id/verify', requireOwner, (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  if (!adminUidRegex.test(id)) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const parsed = adminVerifyPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification action.' });
    return;
  }
  try {
    const payment = verifyUpiPayment(id, parsed.data.action, parsed.data.reviewNote);
    res.json({ payment });
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode || 400;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Unable to verify payment.' });
  }
});

// Catch-all guard for any unknown /api/admin/* subpath
app.use('/api/admin', requireOwner, (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Admin route not found.' });
});

app.post('/api/ai/explain', aiLimiter, requireAiAccess('explainer'), async (req: Request, res: Response) => {
  const parsed = explainSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request payload.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const authUser = (req as Request & { authUser?: VerifiedAuthUser }).authUser;
    const result = await generateExplanation({
      ...parsed.data,
      ownerUid: authUser?.uid,
    });
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/explain', error);
  }
});

async function handleSseChatStream(
  req: Request,
  res: Response,
  routeLabel: string,
  runStream: (onChunk: (text: string) => void, signal: AbortSignal) => Promise<void>,
) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const controller = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', handleClose);

  let emittedAny = false;
  try {
    await runStream((text) => {
      emittedAny = true;
      if (!controller.signal.aborted && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ text })}\n\n`);
      }
    }, controller.signal);

    if (!controller.signal.aborted && !res.writableEnded) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  } catch (error) {
    if (!controller.signal.aborted && !res.writableEnded) {
      const mapped = mapGeminiError(error);
      if (!emittedAny) {
        maybeRefundOnServerError(req, mapped.status);
      }
      console.error(`[UnderstandMe] ${routeLabel} error:`, mapped.status, mapped.message);
      res.write(`data: ${JSON.stringify({ error: mapped.message })}\n\n`);
      res.end();
    }
  } finally {
    res.off('close', handleClose);
  }
}

app.post('/api/ai/chat', aiLimiter, requireAiAccess('chat'), async (req: Request, res: Response) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat message payload.' });
    return;
  }
  try {
    const reply = await generateChatReply(parsed.data);
    res.json({ reply });
  } catch (error) {
    sendAiError(req, res, '/api/ai/chat', error);
  }
});

app.post('/api/ai/chat/stream', aiLimiter, requireAiAccess('chat'), async (req: Request, res: Response) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat message payload.' });
    return;
  }
  await handleSseChatStream(req, res, '/api/ai/chat/stream', (onChunk, signal) =>
    streamChatReply(parsed.data, onChunk, signal),
  );
});

app.post('/api/ai/assistant-chat', aiLimiter, requireAiAccess('chat'), async (req: Request, res: Response) => {
  const parsed = standaloneChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation request.' });
    return;
  }
  try {
    const reply = await generateStandaloneChat(parsed.data);
    res.json({ reply });
  } catch (error) {
    sendAiError(req, res, '/api/ai/assistant-chat', error);
  }
});

app.post('/api/ai/assistant-chat/stream', aiLimiter, requireAiAccess('chat'), async (req: Request, res: Response) => {
  const parsed = standaloneChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation request.' });
    return;
  }
  await handleSseChatStream(req, res, '/api/ai/assistant-chat/stream', (onChunk, signal) =>
    streamStandaloneChat(parsed.data, onChunk, signal),
  );
});

app.post('/api/ai/translate', aiLimiter, requireAiAccess('explainer'), async (req: Request, res: Response) => {
  const parsed = translateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid translation request.' });
    return;
  }
  try {
    const translated = await translateText(parsed.data.text, parsed.data.targetLanguage);
    res.json({ translated });
  } catch (error) {
    sendAiError(req, res, '/api/ai/translate', error);
  }
});

app.post('/api/ai/quiz', aiLimiter, requireAiAccess('quiz'), async (req: Request, res: Response) => {
  const parsed = quizSchema.safeParse(req.body);
  if (!parsed.success) {
    const detail = parsed.error.issues[0]?.message;
    res.status(400).json({
      error: detail
        ? `Invalid quiz request: ${detail}`
        : 'Please provide a valid file or pasted text, language, question count (3–15), and difficulty.',
    });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const quiz = await generateQuizFromSource(parsed.data);
    res.json({ quiz });
  } catch (error) {
    sendAiError(req, res, '/api/ai/quiz', error);
  }
});

app.post('/api/ai/presentation', aiLimiter, requireAiAccess('presentation'), async (req: Request, res: Response) => {
  const parsed = presentationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid presentation request.' });
    return;
  }
  if (parsed.data.source) {
    const srcErr = validateSourcePayload(parsed.data.source);
    if (srcErr) {
      res.status(400).json({ error: srcErr });
      return;
    }
  }
  try {
    const deck = await generatePresentationDeck(parsed.data);
    res.json({ deck });
  } catch (error) {
    sendAiError(req, res, '/api/ai/presentation', error);
  }
});

app.post('/api/ai/resume', aiLimiter, requireAiAccess('resume'), async (req: Request, res: Response) => {
  const parsed = resumeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resume review request.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(400).json({ error: srcErr });
    return;
  }
  try {
    const analysis = await analyzeResumeContent(parsed.data);
    res.json({ analysis });
  } catch (error) {
    sendAiError(req, res, '/api/ai/resume', error);
  }
});

app.post('/api/ai/compare', aiLimiter, requireAiAccess('compare'), async (req: Request, res: Response) => {
  const parsed = compareSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please upload or paste two documents to compare.' });
    return;
  }
  const errA = validateSourcePayload(parsed.data.docA);
  const errB = validateSourcePayload(parsed.data.docB);
  if (errA || errB) {
    res.status(400).json({ error: errA || errB });
    return;
  }
  try {
    const comparison = await compareTwoDocuments(parsed.data);
    res.json({ comparison });
  } catch (error) {
    sendAiError(req, res, '/api/ai/compare', error);
  }
});

app.post('/api/ai/mindmap', aiLimiter, requireAiAccess('mindmap'), async (req: Request, res: Response) => {
  const parsed = mindMapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mind map request.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(400).json({ error: srcErr });
    return;
  }
  try {
    const mindMap = await generateMindMapTree(parsed.data);
    res.json({ mindMap });
  } catch (error) {
    sendAiError(req, res, '/api/ai/mindmap', error);
  }
});

app.post('/api/ai/video', aiLimiter, requireAiAccess('video'), async (req: Request, res: Response) => {
  const parsed = videoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid video explanation request.' });
    return;
  }
  if (parsed.data.mode === 'upload') {
    if (!parsed.data.mimeType || !ALLOWED_VIDEO_MIMES.has(parsed.data.mimeType)) {
      res.status(400).json({ error: 'Supported video formats: MP4, WEBM, or MOV.' });
      return;
    }
    if (parsed.data.base64Data) {
      const approxBytes = Math.floor((parsed.data.base64Data.length * 3) / 4);
      if (approxBytes > MAX_BYTES) {
        res.status(413).json({
          error: 'Video exceeds the 12 MB upload limit. Paste a transcript instead for longer videos.',
        });
        return;
      }
    }
  }
  try {
    const videoResult = await explainVideoSource(parsed.data);
    res.json({ videoResult });
  } catch (error) {
    sendAiError(req, res, '/api/ai/video', error);
  }
});

app.post('/api/ai/website', aiLimiter, requireAiAccess('website-explainer'), async (req: Request, res: Response) => {
  const parsed = websiteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid public website URL.' });
    return;
  }
  try {
    const websiteResult = await explainWebsiteUrl(parsed.data);
    res.json({ websiteResult });
  } catch (error) {
    sendAiError(req, res, '/api/ai/website', error);
  }
});

app.post('/api/ai/form', aiLimiter, requireAiAccess('form-assistant'), async (req: Request, res: Response) => {
  const parsed = formSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid form analysis request.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(400).json({ error: srcErr });
    return;
  }
  try {
    const formGuide = await analyzeFormDocument(parsed.data);
    res.json({ formGuide });
  } catch (error) {
    sendAiError(req, res, '/api/ai/form', error);
  }
});

app.post('/api/ai/study-mode', aiLimiter, requireAiAccess('study-mode'), async (req: Request, res: Response) => {
  const parsed = studyModeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a study topic or valid study material.' });
    return;
  }
  if (!parsed.data.source && !parsed.data.topic?.trim()) {
    res.status(400).json({ error: 'Please enter a study topic or upload/paste study material.' });
    return;
  }
  if (parsed.data.source) {
    const srcErr = validateSourcePayload(parsed.data.source);
    if (srcErr) {
      res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
      return;
    }
  }
  try {
    const studyGuide = await generateStudyGuide(parsed.data);
    res.json({ studyGuide });
  } catch (error) {
    sendAiError(req, res, '/api/ai/study-mode', error);
  }
});

// ---------- 10 New AI Platform Upgrade Endpoints ----------

const askDocIngestSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
});

const askDocStreamSchema = z.object({
  question: z.string().min(1).max(2500),
  targetLanguage: z.string().min(2).max(60),
  documentId: z.string().max(120).optional(),
  documentTitle: z.string().min(1).max(240),
  documentText: z.string().max(52000).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
    .max(24),
});

app.post('/api/ai/ask-document/ingest', aiLimiter, requireAiAccess('ask-document'), async (req: Request, res: Response) => {
  const parsed = askDocIngestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please upload a valid file or paste document text.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const authUser = (req as Request & { authUser?: VerifiedAuthUser }).authUser;
    const docData = await ingestDocumentForQA({
      ...parsed.data,
      ownerUid: authUser?.uid,
    });
    res.json({ document: docData });
  } catch (error) {
    sendAiError(req, res, '/api/ai/ask-document/ingest', error);
  }
});

app.post('/api/ai/ask-document/stream', aiLimiter, requireAiAccess('ask-document'), async (req: Request, res: Response) => {
  const parsed = askDocStreamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid question for your document.' });
    return;
  }
  if (!parsed.data.documentId && !parsed.data.documentText?.trim()) {
    res.status(400).json({ error: 'Document content is missing. Please re-upload your document.' });
    return;
  }
  const authUser = (req as Request & { authUser?: VerifiedAuthUser }).authUser;
  await handleSseChatStream(req, res, '/api/ai/ask-document/stream', (onChunk, signal) =>
    streamAskDocumentReply(
      {
        ...parsed.data,
        ownerUid: authUser?.uid,
      },
      onChunk,
      signal,
    ),
  );
});

app.get('/api/admin/ai-metrics', requireOwner, (_req: Request, res: Response) => {
  res.json(getRecentAiTimings());
});

const flashcardsSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
  cardCount: z.number().int().min(4).max(24),
});

app.post('/api/ai/flashcards', aiLimiter, requireAiAccess('flashcards'), async (req: Request, res: Response) => {
  const parsed = flashcardsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid source content and card count (4–24).' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const deck = await generateFlashcardDeck(parsed.data);
    res.json({ deck });
  } catch (error) {
    sendAiError(req, res, '/api/ai/flashcards', error);
  }
});

const examGenerateSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
  questionCount: z.number().int().min(3).max(20),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  includeTypes: z.array(z.enum(['mcq', 'true_false', 'short'])).min(1).max(3),
});

const examGradeSchema = z.object({
  targetLanguage: z.string().min(2).max(60),
  items: z
    .array(
      z.object({
        id: z.number().int(),
        question: z.string().min(1).max(1000),
        correctAnswer: z.string().min(1).max(2000),
        userAnswer: z.string().max(2000),
      }),
    )
    .max(20),
});

app.post('/api/ai/exam/generate', aiLimiter, requireAiAccess('exam-preparation'), async (req: Request, res: Response) => {
  const parsed = examGenerateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your exam settings and source material.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const exam = await generateExamPaper(parsed.data);
    res.json({ exam });
  } catch (error) {
    sendAiError(req, res, '/api/ai/exam/generate', error);
  }
});

app.post('/api/ai/exam/grade-short', aiLimiter, requireAiAccess('exam-preparation'), async (req: Request, res: Response) => {
  const parsed = examGradeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid short-answer grading payload.' });
    return;
  }
  try {
    const result = await gradeExamShortAnswers(parsed.data);
    res.json(result);
  } catch (error) {
    sendAiError(req, res, '/api/ai/exam/grade-short', error);
  }
});

const docTranslatorSchema = z.object({
  source: sourceSchema,
  sourceLanguage: z.string().min(2).max(60),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/document-translate', aiLimiter, requireAiAccess('translator'), async (req: Request, res: Response) => {
  const parsed = docTranslatorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid document and languages.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const translation = await translateDocumentSource(parsed.data);
    res.json({ translation });
  } catch (error) {
    sendAiError(req, res, '/api/ai/document-translate', error);
  }
});

const writingHelperSchema = z.object({
  text: z.string().min(3).max(25000),
  task: z.enum(['grammar', 'structure', 'rewrite', 'simplify']),
  tone: z.enum(['professional', 'friendly', 'formal', 'simple']),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/writing-helper', aiLimiter, requireAiAccess('writing-helper'), async (req: Request, res: Response) => {
  const parsed = writingHelperSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter at least a few words to improve.' });
    return;
  }
  try {
    const result = await improveWritingContent(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/writing-helper', error);
  }
});

const ocrSchema = z.object({
  source: sourceSchema,
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/ocr', aiLimiter, requireAiAccess('ocr-scanner'), async (req: Request, res: Response) => {
  const parsed = ocrSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please upload a valid image or scanned PDF.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const ocr = await scanDocumentOcr(parsed.data);
    res.json({ ocr });
  } catch (error) {
    sendAiError(req, res, '/api/ai/ocr', error);
  }
});

const smartSummarySchema = z.object({
  source: sourceSchema,
  mode: z.enum(['30_sec', '1_min', 'short', 'detailed', 'bullet_points', 'beginner']),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/smart-summary', aiLimiter, requireAiAccess('smart-summary'), async (req: Request, res: Response) => {
  const parsed = smartSummarySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid source content and summary mode.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const summary = await generateSmartSummary(parsed.data);
    res.json({ summary });
  } catch (error) {
    sendAiError(req, res, '/api/ai/smart-summary', error);
  }
});

const aiTutorSchema = z.object({
  question: z.string().min(1).max(2500),
  targetLanguage: z.string().min(2).max(60),
  level: z.enum(['beginner', 'school', 'college', 'professional']),
  subject: z.string().max(120).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) }))
    .max(24),
});

app.post('/api/ai/tutor/stream', aiLimiter, requireAiAccess('ai-tutor'), async (req: Request, res: Response) => {
  const parsed = aiTutorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid question for your AI Tutor.' });
    return;
  }
  await handleSseChatStream(req, res, '/api/ai/tutor/stream', (onChunk, signal) =>
    streamAiTutorReply(parsed.data, onChunk, signal),
  );
});

// ---------- 15 New Advanced AI Platform Endpoints ----------

const voiceAssistantSchema = z.object({
  question: z.string().min(1).max(2000),
  targetLanguage: z.string().min(2).max(60),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2500) }))
    .max(16),
});

app.post('/api/ai/voice-assistant/stream', aiLimiter, requireAiAccess('voice-assistant'), async (req: Request, res: Response) => {
  const parsed = voiceAssistantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please speak or type a valid message.' });
    return;
  }
  await handleSseChatStream(req, res, '/api/ai/voice-assistant/stream', (onChunk, signal) =>
    streamVoiceAssistantReply(parsed.data, onChunk, signal),
  );
});

const youtubeExplainSchema = z.object({
  url: z.string().min(10).max(500),
  targetLanguage: z.string().min(2).max(60),
  manualTranscript: z.string().max(60000).optional(),
});

app.post('/api/ai/youtube-explainer', aiLimiter, requireAiAccess('youtube-explainer'), async (req: Request, res: Response) => {
  const parsed = youtubeExplainSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid YouTube URL.' });
    return;
  }
  try {
    const result = await explainYouTubeVideo(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/youtube-explainer', error);
  }
});

const urlExplainSchema = z.object({
  url: z.string().min(8).max(1000),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/url-explainer', aiLimiter, requireAiAccess('url-explainer'), async (req: Request, res: Response) => {
  const parsed = urlExplainSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid public URL starting with https:// or http://.' });
    return;
  }
  try {
    const result = await explainWebpageSafe(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/url-explainer', error);
  }
});

const mathSolverSchema = z.object({
  problemText: z.string().max(8000).optional(),
  source: sourceSchema.optional(),
  targetLanguage: z.string().min(2).max(60),
  detailLevel: z.enum(['concise', 'step_by_step', 'beginner']),
});

app.post('/api/ai/math-solver', aiLimiter, requireAiAccess('math-solver'), async (req: Request, res: Response) => {
  const parsed = mathSolverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a math problem or upload a clear image.' });
    return;
  }
  if (parsed.data.source) {
    const srcErr = validateSourcePayload(parsed.data.source);
    if (srcErr) {
      res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
      return;
    }
  }
  try {
    const solution = await solveMathProblem(parsed.data);
    res.json({ solution });
  } catch (error) {
    sendAiError(req, res, '/api/ai/math-solver', error);
  }
});

const codeExplainerSchema = z.object({
  code: z.string().min(2).max(25000),
  language: z.string().min(1).max(60),
  mode: z.enum(['explain', 'bugs', 'improve', 'algorithm', 'examples']),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/code-explainer', aiLimiter, requireAiAccess('code-explainer'), async (req: Request, res: Response) => {
  const parsed = codeExplainerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please paste a code snippet to analyze.' });
    return;
  }
  try {
    const result = await explainCodeSnippet(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/code-explainer', error);
  }
});

const emailWriterSchema = z.object({
  type: z.enum(['professional_email', 'job_application', 'business_letter', 'formal_letter', 'personal_message']),
  tone: z.enum(['formal', 'professional', 'polite', 'friendly', 'concise']),
  recipient: z.string().max(160),
  senderName: z.string().max(160),
  purpose: z.string().min(3).max(2000),
  keyPoints: z.string().max(4000).optional(),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/email-writer', aiLimiter, requireAiAccess('email-writer'), async (req: Request, res: Response) => {
  const parsed = emailWriterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe the purpose of your email or letter.' });
    return;
  }
  try {
    const result = await writeEmailOrLetter(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/email-writer', error);
  }
});

const knowledgeGraphSchema = z.object({
  topicOrText: z.string().max(30000),
  source: sourceSchema.optional(),
  targetLanguage: z.string().min(2).max(60),
  maxNodes: z.number().int().min(5).max(16).default(10),
});

app.post('/api/ai/knowledge-graph', aiLimiter, requireAiAccess('knowledge-graph'), async (req: Request, res: Response) => {
  const parsed = knowledgeGraphSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a topic, text, or document to map.' });
    return;
  }
  if (parsed.data.source) {
    const srcErr = validateSourcePayload(parsed.data.source);
    if (srcErr) {
      res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
      return;
    }
  }
  try {
    const graph = await generateKnowledgeGraph(parsed.data);
    res.json({ graph });
  } catch (error) {
    sendAiError(req, res, '/api/ai/knowledge-graph', error);
  }
});

const studyPlannerSchema = z.object({
  title: z.string().min(2).max(180),
  syllabus: z.string().min(5).max(25000),
  examDate: z.string().min(4).max(40),
  hoursPerDay: z.number().min(0.5).max(14),
  daysCount: z.number().int().min(1).max(21),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/study-planner', aiLimiter, requireAiAccess('study-planner'), async (req: Request, res: Response) => {
  const parsed = studyPlannerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid title, exam date, and syllabus.' });
    return;
  }
  try {
    const plan = await generateStudyPlan(parsed.data);
    res.json({ plan });
  } catch (error) {
    sendAiError(req, res, '/api/ai/study-planner', error);
  }
});

const interviewQuestionsSchema = z.object({
  role: z.string().min(2).max(140),
  level: z.enum(['fresher', 'mid', 'senior', 'executive']),
  focus: z.enum(['mixed', 'behavioral', 'technical', 'hr']),
  count: z.number().int().min(3).max(12),
  jobDescription: z.string().max(10000).optional(),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/interview/questions', aiLimiter, requireAiAccess('interview-preparation'), async (req: Request, res: Response) => {
  const parsed = interviewQuestionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a target job role.' });
    return;
  }
  try {
    const result = await generateInterviewQuestions(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/interview/questions', error);
  }
});

const interviewEvaluateSchema = z.object({
  role: z.string().min(2).max(140),
  level: z.string().min(2).max(60),
  question: z.string().min(3).max(2000),
  userAnswer: z.string().min(3).max(8000),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/interview/evaluate', aiLimiter, requireAiAccess('interview-preparation'), async (req: Request, res: Response) => {
  const parsed = interviewEvaluateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide your answer before requesting feedback.' });
    return;
  }
  try {
    const evaluation = await evaluateInterviewAnswer(parsed.data);
    res.json({ evaluation });
  } catch (error) {
    sendAiError(req, res, '/api/ai/interview/evaluate', error);
  }
});

const businessAnalyzerSchema = z.object({
  source: sourceSchema,
  docCategory: z.enum(['auto', 'invoice', 'contract', 'financial_report', 'proposal', 'policy']),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/business-analyzer', aiLimiter, requireAiAccess('business-analyzer'), async (req: Request, res: Response) => {
  const parsed = businessAnalyzerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid business document.' });
    return;
  }
  const srcErr = validateSourcePayload(parsed.data.source);
  if (srcErr) {
    res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
    return;
  }
  try {
    const analysis = await analyzeBusinessDocument(parsed.data);
    res.json({ analysis });
  } catch (error) {
    sendAiError(req, res, '/api/ai/business-analyzer', error);
  }
});

const notesGeneratorSchema = z.object({
  subject: z.string().max(120),
  source: sourceSchema.optional(),
  topicOrText: z.string().max(40000).optional(),
  style: z.enum(['structured', 'chapter_summary', 'revision_sheet', 'key_concepts']),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/notes-generator', aiLimiter, requireAiAccess('notes-generator'), async (req: Request, res: Response) => {
  const parsed = notesGeneratorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a topic, text, or file to turn into notes.' });
    return;
  }
  if (parsed.data.source) {
    const srcErr = validateSourcePayload(parsed.data.source);
    if (srcErr) {
      res.status(srcErr.includes('12 MB') ? 413 : 400).json({ error: srcErr });
      return;
    }
  }
  try {
    const notes = await generateStructuredNotes(parsed.data);
    res.json({ notes });
  } catch (error) {
    sendAiError(req, res, '/api/ai/notes-generator', error);
  }
});

const languagePracticeSchema = z.object({
  practiceLanguage: z.string().min(2).max(60),
  supportLanguage: z.string().min(2).max(60),
  mode: z.enum(['vocabulary', 'grammar', 'conversation']),
  level: z.enum(['beginner', 'intermediate', 'advanced']),
  topic: z.string().max(140),
});

app.post('/api/ai/language-practice', aiLimiter, requireAiAccess('language-practice'), async (req: Request, res: Response) => {
  const parsed = languagePracticeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please choose valid language practice settings.' });
    return;
  }
  try {
    const practice = await generateLanguagePractice(parsed.data);
    res.json({ practice });
  } catch (error) {
    sendAiError(req, res, '/api/ai/language-practice', error);
  }
});

const languageCheckSchema = z.object({
  practiceLanguage: z.string().min(2).max(60),
  supportLanguage: z.string().min(2).max(60),
  userSentence: z.string().min(2).max(2500),
});

app.post('/api/ai/language-practice/check', aiLimiter, requireAiAccess('language-practice'), async (req: Request, res: Response) => {
  const parsed = languageCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a sentence to check.' });
    return;
  }
  try {
    const feedback = await evaluateLanguagePractice(parsed.data);
    res.json({ feedback });
  } catch (error) {
    sendAiError(req, res, '/api/ai/language-practice/check', error);
  }
});

const factCheckSchema = z.object({
  text: z.string().min(10).max(20000),
  targetLanguage: z.string().min(2).max(60),
});

app.post('/api/ai/fact-checker', aiLimiter, requireAiAccess('fact-checker'), async (req: Request, res: Response) => {
  const parsed = factCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please paste at least one sentence or claim to fact-check.' });
    return;
  }
  try {
    const result = await factCheckText(parsed.data);
    res.json({ result });
  } catch (error) {
    sendAiError(req, res, '/api/ai/fact-checker', error);
  }
});

const personalizationSchema = z.object({
  targetLanguage: z.string().min(2).max(60),
  preferredComplexity: z.enum(['simple', 'standard', 'advanced']),
  learningGoal: z.string().max(400),
  recentTools: z.array(z.string().max(60)).max(20),
  favoriteTools: z.array(z.string().max(60)).max(20),
  examCount: z.number().int().min(0).max(500),
  avgExamScore: z.number().min(0).max(100).nullable(),
  historyCount: z.number().int().min(0).max(10000),
});

app.post('/api/ai/personalization', aiLimiter, requireAiAccess('ai-personalization'), async (req: Request, res: Response) => {
  const parsed = personalizationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid personalization request.' });
    return;
  }
  try {
    const recommendations = await generatePersonalizationRecommendations(parsed.data);
    res.json({ recommendations });
  } catch (error) {
    sendAiError(req, res, '/api/ai/personalization', error);
  }
});

app.use('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UnderstandMe server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UnderstandMe server:', err);
  process.exit(1);
});
