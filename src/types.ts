export type ExplanationStyleId =
  | 'eli10'
  | 'super_simple'
  | 'detailed'
  | 'step_by_step'
  | 'important_points'
  | 'qa'
  | 'translate_explain';

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  bcp47: string;
  dir?: 'ltr' | 'rtl';
}

export interface TerminologyItem {
  term: string;
  meaning: string;
  example: string;
}

export interface StepItem {
  step: number;
  title: string;
  detail: string;
  sourceRef?: string;
}

export interface KeyFactItem {
  label: string;
  value: string;
}

export interface QAItem {
  question: string;
  answer: string;
}

export interface SourceReference {
  section: string;
  note: string;
}

export interface ExplanationResult {
  title: string;
  detectedSourceLanguage: string;
  summary: string;
  explanation: string;
  extractedText: string;
  importantPoints: string[];
  keyFacts?: KeyFactItem[];
  terminology: TerminologyItem[];
  stepByStep: StepItem[];
  qa: QAItem[];
  examples: string[];
  sourceReferences: SourceReference[];
  followUpSuggestions: string[];
  uncertaintyNotes: string;
  professionalAdviceNotice: string;
}

export interface SourceInputMetadata {
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  language: string;
  style: ExplanationStyleId;
}

export interface SavedExplanationDoc {
  id: string;
  ownerId: string;
  title: string;
  kind: 'document' | 'image' | 'text';
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  targetLanguage: string;
  style: ExplanationStyleId;
  summary: string;
  isFavorite: boolean;
  consentGiven: boolean;
  result: ExplanationResult;
  createdAt: unknown;
  updatedAt: unknown;
}

export type ChatMessageStatus = 'complete' | 'streaming' | 'incomplete' | 'failed';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language?: string;
  timestamp: number;
  status?: ChatMessageStatus;
  orderIndex?: number;
}

export interface ConversationDoc {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview: string;
  searchText: string;
  language: string;
  documentContextTitle: string;
  pinned: boolean;
  archived: boolean;
  messageCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ConversationMessageDoc {
  id: string;
  conversationId: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  status: ChatMessageStatus;
  orderIndex: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export type UserPlanId = 'owner' | 'trial' | 'free' | 'basic' | 'pro' | 'yearly_pro' | 'business';
export type UserSubscriptionStatus = 'owner' | 'trialing' | 'active' | 'expired' | 'suspended';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  preferredLanguage: string;
  preferredStyle: ExplanationStyleId;
  themePreference: 'light' | 'dark';
  saveConsentDefault: boolean;
  plan: UserPlanId;
  subscriptionStatus?: UserSubscriptionStatus;
  billingInterval?: 'none' | 'monthly' | 'yearly';
  trialStartDate?: unknown;
  trialEndDate?: unknown;
  totalExplanations: number;
  monthlyExplanations: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface SubscriptionStatusResponse {
  uid: string;
  email: string;
  isOwner: boolean;
  plan: UserPlanId;
  planLabel: string;
  subscriptionStatus: UserSubscriptionStatus;
  billingInterval: 'none' | 'monthly' | 'yearly';
  trialStartDate: string | null;
  trialEndDate: string | null;
  remainingTrialDays: number;
  isTrialActive: boolean;
  isTrialExpired: boolean;
  freeAccessGranted: boolean;
  suspended: boolean;
  dailyLimit: number | null;
  dailyUsed: number;
  dailyRemaining: number | null;
  localDate: string;
  allowedTools: HistoryToolKey[];
  upgradeMessage: string | null;
  paymentsEnabled: boolean;
  upiConfigured?: boolean;
}

export interface UpiPublicConfig {
  enabled: boolean;
  configured: boolean;
  upiId: string;
  payeeName: string;
  instructions: string;
  qrCodeDataUrl?: string;
  updatedAt: string | null;
}

export type UpiPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface UpiPaymentRecord {
  id: string;
  uid: string;
  userEmail: string;
  userName: string;
  plan: 'basic' | 'pro' | 'yearly_pro';
  planLabel: string;
  amountInr: number;
  utrReference: string;
  payerName: string;
  note: string;
  status: UpiPaymentStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface AdminUserSummary {
  uid: string;
  email: string;
  displayName: string;
  isOwner: boolean;
  plan: UserPlanId;
  planLabel: string;
  subscriptionStatus: UserSubscriptionStatus;
  billingInterval: 'none' | 'monthly' | 'yearly';
  trialStartDate: string | null;
  trialEndDate: string | null;
  remainingTrialDays: number;
  freeAccessGranted: boolean;
  suspended: boolean;
  suspendedReason: string | null;
  dailyUsed: number;
  dailyLimit: number | null;
  totalRequests: number;
  createdAt: string | null;
  lastActiveAt: string | null;
}

export interface AdminOverviewStats {
  totalUsers: number;
  activeUsers: number;
  trialUsers: number;
  basicSubscribers: number;
  proSubscribers: number;
  yearlyProSubscribers: number;
  freeAccessUsers: number;
  suspendedUsers: number;
  totalVerifiedRevenueInr: number;
  monthlyRevenueInr: number;
  yearlyRevenueInr: number;
  cancellations: number;
  toolUsage: Record<HistoryToolKey, number>;
}

export interface FeedbackDoc {
  id: string;
  ownerId: string;
  userEmail: string;
  category: 'feedback' | 'contact' | 'abuse_report' | 'bug';
  subject: string;
  message: string;
  status: 'open' | 'reviewing' | 'resolved';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ShareDoc {
  id: string;
  ownerId: string;
  title: string;
  targetLanguage: string;
  style: ExplanationStyleId;
  kind: 'document' | 'image' | 'text';
  fileName: string;
  result: ExplanationResult;
  createdAt: unknown;
}

export type HistoryToolKey =
  | 'explainer'
  | 'image'
  | 'chat'
  | 'quiz'
  | 'presentation'
  | 'resume'
  | 'compare'
  | 'mindmap'
  | 'video'
  | 'website-explainer'
  | 'form-assistant'
  | 'study-mode'
  | 'ask-document'
  | 'flashcards'
  | 'exam-preparation'
  | 'translator'
  | 'writing-helper'
  | 'pdf-notes'
  | 'ocr-scanner'
  | 'smart-summary'
  | 'ai-tutor'
  | 'voice-assistant'
  | 'youtube-explainer'
  | 'url-explainer'
  | 'math-solver'
  | 'code-explainer'
  | 'email-writer'
  | 'knowledge-graph'
  | 'study-planner'
  | 'interview-preparation'
  | 'business-analyzer'
  | 'notes-generator'
  | 'language-practice'
  | 'fact-checker'
  | 'study-workspace'
  | 'ai-personalization';

export interface HistoryItemDoc {
  id: string;
  ownerId: string;
  tool: HistoryToolKey;
  toolLabel: string;
  title: string;
  summary: string;
  language: string;
  dataJson: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface FlashcardItem {
  id: string;
  question: string;
  answer: string;
  hint?: string;
  learned: boolean;
}

export interface FlashcardDeckDoc {
  id: string;
  ownerId: string;
  title: string;
  language: string;
  cardCount: number;
  learnedCount: number;
  cards: FlashcardItem[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ExamQuestionResult {
  id: number;
  type: 'mcq' | 'true_false' | 'short';
  question: string;
  options: string[];
  correctAnswer: string;
  userAnswer: string;
  isCorrect: boolean;
  explanation: string;
}

export interface ExamResultDoc {
  id: string;
  ownerId: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  language: string;
  totalQuestions: number;
  correctCount: number;
  scorePercent: number;
  questions: ExamQuestionResult[];
  createdAt: unknown;
}

export interface PdfNoteAnnotationDoc {
  id: string;
  ownerId: string;
  documentName: string;
  pageNumber: number;
  selectedText: string;
  noteText: string;
  color: 'yellow' | 'purple' | 'blue' | 'green';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StudyPlanTask {
  id: string;
  topic: string;
  durationMinutes: number;
  completed: boolean;
  notes?: string;
}

export interface StudyPlanDay {
  id: string;
  dayNumber: number;
  dateLabel: string;
  focus: string;
  tasks: StudyPlanTask[];
}

export interface StudyPlanDoc {
  id: string;
  ownerId: string;
  title: string;
  examDate: string;
  language: string;
  hoursPerDay: number;
  days: StudyPlanDay[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StudyNoteDoc {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  language: string;
  summary: string;
  contentMarkdown: string;
  keyConcepts: string[];
  revisionPoints: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface InterviewSessionDoc {
  id: string;
  ownerId: string;
  role: string;
  level: string;
  language: string;
  question: string;
  userAnswer: string;
  score: number;
  feedback: string;
  sampleAnswer: string;
  createdAt: unknown;
}

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  ownerEmail: string;
  title: string;
  description: string;
  memberEmails: string[];
  memberUids: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WorkspaceNoteDoc {
  id: string;
  workspaceId: string;
  authorId: string;
  authorEmail: string;
  title: string;
  content: string;
  category: 'note' | 'summary' | 'resource' | 'question';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPreferencesDoc {
  id: string;
  ownerId: string;
  personalizationEnabled: boolean;
  preferredComplexity: 'simple' | 'standard' | 'advanced';
  learningGoal: string;
  favoriteTools: HistoryToolKey[];
  recentTools: HistoryToolKey[];
  chatHistoryEnabled?: boolean;
  updatedAt: unknown;
}

export type AppRoute =
  | 'home'
  | 'explainer'
  | 'image'
  | 'chat'
  | 'quiz'
  | 'presentation'
  | 'resume'
  | 'compare'
  | 'mindmap'
  | 'video'
  | 'website-explainer'
  | 'form-assistant'
  | 'study-mode'
  | 'ask-document'
  | 'flashcards'
  | 'exam-preparation'
  | 'translator'
  | 'writing-helper'
  | 'pdf-notes'
  | 'progress'
  | 'ocr-scanner'
  | 'smart-summary'
  | 'ai-tutor'
  | 'voice-assistant'
  | 'youtube-explainer'
  | 'url-explainer'
  | 'math-solver'
  | 'code-explainer'
  | 'email-writer'
  | 'knowledge-graph'
  | 'study-planner'
  | 'interview-preparation'
  | 'business-analyzer'
  | 'notes-generator'
  | 'language-practice'
  | 'fact-checker'
  | 'study-workspace'
  | 'ai-personalization'
  | 'history'
  | 'library'
  | 'features'
  | 'languages'
  | 'pricing'
  | 'dashboard'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'admin'
  | 'welcome'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'verify-email'
  | 'share'
  | 'not-found';

export interface AiHealthStatus {
  geminiConfigured: boolean;
  model: string;
}
