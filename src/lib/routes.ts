import type { AppRoute } from '../types';

export const ROUTE_PATHS: Record<Exclude<AppRoute, 'share' | 'not-found'>, string> = {
  home: '/',
  explainer: '/explainer',
  image: '/image',
  chat: '/chat',
  quiz: '/quiz',
  presentation: '/presentation',
  resume: '/resume',
  compare: '/compare',
  mindmap: '/mindmap',
  video: '/video',
  'website-explainer': '/website-explainer',
  'form-assistant': '/form-assistant',
  'study-mode': '/study-mode',
  'ask-document': '/ask-document',
  flashcards: '/flashcards',
  'exam-preparation': '/exam-preparation',
  translator: '/translator',
  'writing-helper': '/writing-helper',
  'pdf-notes': '/pdf-notes',
  progress: '/progress',
  'ocr-scanner': '/ocr-scanner',
  'smart-summary': '/smart-summary',
  'ai-tutor': '/ai-tutor',
  'voice-assistant': '/voice-assistant',
  'youtube-explainer': '/youtube-explainer',
  'url-explainer': '/url-explainer',
  'math-solver': '/math-solver',
  'code-explainer': '/code-explainer',
  'email-writer': '/email-writer',
  'knowledge-graph': '/knowledge-graph',
  'study-planner': '/study-planner',
  'interview-preparation': '/interview-preparation',
  'business-analyzer': '/business-analyzer',
  'notes-generator': '/notes-generator',
  'language-practice': '/language-practice',
  'fact-checker': '/fact-checker',
  'study-workspace': '/study-workspace',
  'ai-personalization': '/ai-personalization',
  history: '/history',
  library: '/library',
  features: '/features',
  languages: '/languages',
  pricing: '/pricing',
  dashboard: '/dashboard',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  admin: '/admin',
  welcome: '/welcome',
  login: '/login',
  signup: '/signup',
  'forgot-password': '/forgot-password',
  'verify-email': '/verify-email',
};

export interface NavToolItem {
  label: string;
  to: string;
  description: string;
  toolKey?: string;
}

export interface NavToolCategory {
  id: 'understand' | 'create' | 'learn' | 'manage';
  title: string;
  items: NavToolItem[];
}

export const NAV_TOOL_CATEGORIES: NavToolCategory[] = [
  {
    id: 'understand',
    title: 'UNDERSTAND',
    items: [
      { label: 'Document Explainer', to: '/explainer', description: 'Explain PDF, DOCX, TXT, or text', toolKey: 'explainer' },
      { label: 'Ask Your Document', to: '/ask-document', description: 'Chat with page citations', toolKey: 'ask-document' },
      { label: 'Image Explainer', to: '/image', description: 'Read photos, screenshots & notes', toolKey: 'image' },
      { label: 'YouTube Explainer', to: '/youtube-explainer', description: 'Explain captions or transcript', toolKey: 'youtube-explainer' },
      { label: 'URL Explainer', to: '/url-explainer', description: 'Summarize any public webpage', toolKey: 'url-explainer' },
      { label: 'Website Explainer', to: '/website-explainer', description: 'Explain any public site', toolKey: 'website-explainer' },
      { label: 'OCR Scanner', to: '/ocr-scanner', description: 'Extract printed & handwritten text', toolKey: 'ocr-scanner' },
      { label: 'Document Translator', to: '/translator', description: 'Preserve layout while translating', toolKey: 'translator' },
      { label: 'Smart Summary', to: '/smart-summary', description: '30s, 1m, bullet & detailed modes', toolKey: 'smart-summary' },
      { label: 'Document Comparison', to: '/compare', description: 'Spot differences & changes', toolKey: 'compare' },
      { label: 'Business Analyzer', to: '/business-analyzer', description: 'Invoices, reports & facts vs risks', toolKey: 'business-analyzer' },
      { label: 'AI Fact Checker', to: '/fact-checker', description: 'Verify claims with live citations', toolKey: 'fact-checker' },
      { label: 'Smart Form Assistant', to: '/form-assistant', description: 'Understand every form field', toolKey: 'form-assistant' },
    ],
  },
  {
    id: 'create',
    title: 'CREATE',
    items: [
      { label: 'Voice AI Assistant', to: '/voice-assistant', description: 'Speak & listen to instant answers', toolKey: 'voice-assistant' },
      { label: 'AI Chat', to: '/chat', description: 'Fast multilingual Q&A', toolKey: 'chat' },
      { label: 'Presentation Maker', to: '/presentation', description: 'Slide outline & PPTX export', toolKey: 'presentation' },
      { label: 'Email & Letter Writer', to: '/email-writer', description: 'Professional emails & letters', toolKey: 'email-writer' },
      { label: 'Writing Helper', to: '/writing-helper', description: 'Grammar, clarity & tone rewrite', toolKey: 'writing-helper' },
      { label: 'Resume Helper', to: '/resume', description: 'Feedback & interview prep', toolKey: 'resume' },
      { label: 'Mind Map', to: '/mindmap', description: 'Visual topic map with export', toolKey: 'mindmap' },
      { label: 'Knowledge Graph', to: '/knowledge-graph', description: 'Interactive concept connections', toolKey: 'knowledge-graph' },
      { label: 'Video Explainer', to: '/video', description: 'Short video or transcript summary', toolKey: 'video' },
    ],
  },
  {
    id: 'learn',
    title: 'LEARN',
    items: [
      { label: 'AI Tutor', to: '/ai-tutor', description: 'Patient step-by-step teacher', toolKey: 'ai-tutor' },
      { label: 'Math Solver', to: '/math-solver', description: 'Step-by-step text & image math', toolKey: 'math-solver' },
      { label: 'Code Explainer', to: '/code-explainer', description: 'Explain code, bugs & algorithms', toolKey: 'code-explainer' },
      { label: 'AI Notes Generator', to: '/notes-generator', description: 'Structured revision notes', toolKey: 'notes-generator' },
      { label: 'AI Study Planner', to: '/study-planner', description: 'Exam timetable & daily tasks', toolKey: 'study-planner' },
      { label: 'Interview Prep', to: '/interview-preparation', description: 'Mock interviews & feedback', toolKey: 'interview-preparation' },
      { label: 'Language Practice', to: '/language-practice', description: 'Vocab, grammar & speaking', toolKey: 'language-practice' },
      { label: 'Study Mode', to: '/study-mode', description: 'Structured guides & study notes', toolKey: 'study-mode' },
      { label: 'Flashcards', to: '/flashcards', description: 'Flip, shuffle & track learned', toolKey: 'flashcards' },
      { label: 'Exam Preparation', to: '/exam-preparation', description: 'MCQ, T/F & short answer tests', toolKey: 'exam-preparation' },
      { label: 'Quiz Generator', to: '/quiz', description: 'Practice questions with answers', toolKey: 'quiz' },
      { label: 'Learning Progress', to: '/progress', description: 'Real scores & study charts' },
    ],
  },
  {
    id: 'manage',
    title: 'MANAGE',
    items: [
      { label: 'Shared Workspace', to: '/study-workspace', description: 'Collaborate on shared notes', toolKey: 'study-workspace' },
      { label: 'AI Personalization', to: '/ai-personalization', description: 'Tailored tools & privacy toggle', toolKey: 'ai-personalization' },
      { label: 'My Library', to: '/library', description: 'Saved explanations & favorites' },
      { label: 'AI History', to: '/history', description: 'Previous tool results' },
      { label: 'PDF Notes', to: '/pdf-notes', description: 'Highlight PDFs & save notes', toolKey: 'pdf-notes' },
      { label: 'Dashboard', to: '/dashboard', description: 'Account, plan & recent activity' },
    ],
  },
];

export const AI_TOOLS_MENU: NavToolItem[] = NAV_TOOL_CATEGORIES.flatMap((c) => c.items);

export function routeToPath(route: AppRoute, options?: { lang?: string; shareId?: string }): string {
  if (route === 'share' && options?.shareId) {
    return `/share/${encodeURIComponent(options.shareId)}`;
  }
  if (route === 'not-found') return '/404';
  const base = ROUTE_PATHS[route as Exclude<AppRoute, 'share' | 'not-found'>] ?? '/';
  if (route === 'explainer' && options?.lang) {
    return `${base}?lang=${encodeURIComponent(options.lang)}`;
  }
  return base;
}

export function pathToRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const entries = Object.entries(ROUTE_PATHS) as Array<[Exclude<AppRoute, 'share' | 'not-found'>, string]>;
  for (const [route, path] of entries) {
    if (clean === path) return route;
  }
  if (clean === '/chat' || clean.startsWith('/chat/')) return 'chat';
  if (clean.startsWith('/share/')) return 'share';
  return 'not-found';
}
