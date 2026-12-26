import type { ExplanationStyleId, LanguageOption } from '../types';
import { SUBSCRIPTION_PLANS, YEARLY_SAVINGS_INR } from '../../shared/plans';
import docClarityImg from '../assets/images/feature_doc_clarity_1798101889151.jpg';
import imageVisionImg from '../assets/images/feature_image_vision_1798101889009.jpg';
import multilingualGlobalImg from '../assets/images/feature_multilingual_global_1798101890576.jpg';
import missionStudioImg from '../assets/images/about_mission_studio_1798101890034.jpg';
import heroWorkspaceImg from '../assets/images/hero_workspace_visual_1798276756545.jpg';

export const APP_NAME = 'UnderstandMe';
export const APP_TAGLINE = "Don't Just Read It. Understand It.";

export const MAX_FILE_SIZE_BYTES = 12 * 1024 * 1024; // 12 MB
export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.jpg', '.jpeg', '.png', '.webp'];

// Synchronized verbatim with firebase-blueprint.json maxLength constraints
export const FIELD_LIMITS = {
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 254,
  TITLE_MAX: 240,
  FILE_NAME_MAX: 240,
  MIME_TYPE_MAX: 120,
  LANGUAGE_MAX: 60,
  SUMMARY_MAX: 2000,
  EXPLANATION_MAX: 15000,
  EXTRACTED_TEXT_MAX: 20000,
  UNCERTAINTY_MAX: 2000,
  ADVICE_MAX: 1000,
  LIST_ITEMS_MAX: 20,
  SUBJECT_MAX: 200,
  MESSAGE_MAX: 4000,
  PASTED_TEXT_MAX: 40000,
} as const;

export const LANGUAGES: LanguageOption[] = [
  { code: 'English', label: 'English', nativeLabel: 'English', bcp47: 'en-US' },
  { code: 'Gujarati', label: 'Gujarati', nativeLabel: 'ગુજરાતી', bcp47: 'gu-IN' },
  { code: 'Hindi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'Spanish', label: 'Spanish', nativeLabel: 'Español', bcp47: 'es-ES' },
  { code: 'French', label: 'French', nativeLabel: 'Français', bcp47: 'fr-FR' },
  { code: 'German', label: 'German', nativeLabel: 'Deutsch', bcp47: 'de-DE' },
  { code: 'Arabic', label: 'Arabic', nativeLabel: 'العربية', bcp47: 'ar-SA', dir: 'rtl' },
  { code: 'Portuguese', label: 'Portuguese', nativeLabel: 'Português', bcp47: 'pt-BR' },
  { code: 'Chinese', label: 'Chinese (Simplified)', nativeLabel: '简体中文', bcp47: 'zh-CN' },
  { code: 'Japanese', label: 'Japanese', nativeLabel: '日本語', bcp47: 'ja-JP' },
  { code: 'Korean', label: 'Korean', nativeLabel: '한국어', bcp47: 'ko-KR' },
  { code: 'Tamil', label: 'Tamil', nativeLabel: 'தமிழ்', bcp47: 'ta-IN' },
];

export const EXPLANATION_STYLES: Array<{
  id: ExplanationStyleId;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'eli10',
    label: "Explain Like I'm 10",
    shortDesc: 'Friendly everyday analogies and simple words.',
  },
  {
    id: 'super_simple',
    label: 'Super Simple',
    shortDesc: 'Short, direct sentences anyone can read fast.',
  },
  {
    id: 'detailed',
    label: 'Detailed Explanation',
    shortDesc: 'Thorough breakdown preserving key nuances.',
  },
  {
    id: 'step_by_step',
    label: 'Step-by-Step',
    shortDesc: 'Logical numbered walk-through of every part.',
  },
  {
    id: 'important_points',
    label: 'Important Points',
    shortDesc: 'High-priority takeaways and obligations first.',
  },
  {
    id: 'qa',
    label: 'Question and Answer',
    shortDesc: 'Framed around the questions readers ask most.',
  },
  {
    id: 'translate_explain',
    label: 'Translate and Explain',
    shortDesc: 'Clear translation paired with plain meaning.',
  },
];

export const PRICING_PLANS = SUBSCRIPTION_PLANS;

export const GENERATED_IMAGES = {
  docClarity: docClarityImg,
  imageVision: imageVisionImg,
  multilingualGlobal: multilingualGlobalImg,
  missionStudio: missionStudioImg,
  heroWorkspace: heroWorkspaceImg,
} as const;

export const FAQ_ITEMS = [
  {
    q: 'Are my uploaded documents stored permanently?',
    a: 'No. By default, uploaded documents and images are processed in memory for your explanation and are not permanently retained. Saving an explanation summary to your account history happens only when you explicitly turn on the consent checkbox.',
  },
  {
    q: 'Which file types and sizes are supported?',
    a: 'You can upload PDF, DOCX, TXT, JPG, JPEG, PNG, and WEBP files up to 12 MB each, or paste text directly into the workspace.',
  },
  {
    q: 'Can UnderstandMe replace a doctor, lawyer, or financial advisor?',
    a: 'No. UnderstandMe helps you read and understand general terminology and structure in plain language. For legal, medical, tax, or financial decisions, always consult a qualified professional.',
  },
  {
    q: 'How does the AI avoid making things up?',
    a: 'Our server-side instructions require the model to stick strictly to the source text or image, separate original content from explanation, note uncertainties explicitly, and state when a follow-up question cannot be answered from your document.',
  },
  {
    q: 'How does voice narration work across languages?',
    a: 'Voice playback uses your browser’s built-in Speech Synthesis voices, automatically picking a voice that matches your chosen output language when installed on your device, with play, pause, resume, stop, and speed controls.',
  },
  {
    q: 'How does the 7-day Free Trial and paid billing work?',
    a: `Every new account receives a 7-day Free Trial with up to 5 AI requests per day across all tools—no payment details required, and the trial does not restart when you log in again. Paid plans—Basic (₹49/month), Pro (₹99/month), and Yearly Pro (₹799/year, saving ₹${YEARLY_SAVINGS_INR}/year)—are coming soon, and no payments are collected right now.`,
  },
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getLanguageMeta(code: string): LanguageOption {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

export function getStyleLabel(id: ExplanationStyleId): string {
  return EXPLANATION_STYLES.find((s) => s.id === id)?.label ?? id;
}
