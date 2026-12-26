import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { UsageBanner } from './components/UsageBanner';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { CommandSearchModal } from './components/CommandSearchModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ALL_AI_TOOLS } from '../shared/plans';
import type { HistoryToolKey } from './types';
import { HomePage } from './pages/HomePage';
import {
  ForgotPasswordPage,
  LoginPage,
  SignupPage,
  VerifyEmailPage,
  WelcomePage,
} from './pages/AuthPages';
import { WorkspacePage } from './pages/WorkspacePage';
import { ImageExplainerPage } from './pages/ImageExplainerPage';
import { ChatPage } from './pages/ChatPage';
import { QuizPage } from './pages/QuizPage';
import { PresentationPage } from './pages/PresentationPage';
import { ResumePage } from './pages/ResumePage';
import { ComparePage } from './pages/ComparePage';
import { MindMapPage } from './pages/MindMapPage';
import { VideoExplainerPage } from './pages/VideoExplainerPage';
import { WebsiteExplainerPage } from './pages/WebsiteExplainerPage';
import { FormAssistantPage } from './pages/FormAssistantPage';
import { LibraryPage } from './pages/LibraryPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { LanguagesPage } from './pages/LanguagesPage';
import { PricingPage } from './pages/PricingPage';
import { AboutPage } from './pages/AboutPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { StudyModePage } from './pages/StudyModePage';
import { AdminPage } from './pages/AdminPage';
import { AskDocumentPage } from './pages/AskDocumentPage';
import { FlashcardsPage } from './pages/FlashcardsPage';
import { ExamPreparationPage } from './pages/ExamPreparationPage';
import { DocumentTranslatorPage } from './pages/DocumentTranslatorPage';
import { WritingHelperPage } from './pages/WritingHelperPage';
import { PdfNotesPage } from './pages/PdfNotesPage';
import { LearningProgressPage } from './pages/LearningProgressPage';
import { OcrScannerPage } from './pages/OcrScannerPage';
import { SmartSummaryPage } from './pages/SmartSummaryPage';
import { AiTutorPage } from './pages/AiTutorPage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import { YouTubeExplainerPage } from './pages/YouTubeExplainerPage';
import { UrlExplainerPage } from './pages/UrlExplainerPage';
import { MathSolverPage } from './pages/MathSolverPage';
import { CodeExplainerPage } from './pages/CodeExplainerPage';
import { EmailWriterPage } from './pages/EmailWriterPage';
import { KnowledgeGraphPage } from './pages/KnowledgeGraphPage';
import { StudyPlannerPage } from './pages/StudyPlannerPage';
import { InterviewPrepPage } from './pages/InterviewPrepPage';
import { BusinessAnalyzerPage } from './pages/BusinessAnalyzerPage';
import { NotesGeneratorPage } from './pages/NotesGeneratorPage';
import { LanguagePracticePage } from './pages/LanguagePracticePage';
import { FactCheckerPage } from './pages/FactCheckerPage';
import { StudyWorkspacePage } from './pages/StudyWorkspacePage';
import { AiPersonalizationPage } from './pages/AiPersonalizationPage';
import { recordRecentTool } from './lib/toolActivity';
import {
  ContactPage,
  PrivacyPage,
  SharedExplanationPage,
  TermsPage,
} from './pages/LegalAndContactPages';
import { NotFoundPage } from './pages/NotFoundPage';
import { pathToRoute } from './lib/routes';
import type { SavedExplanationDoc } from './types';

function ScrollAndLegacyRedirect() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (window.location.hash.startsWith('#/')) {
      const legacyPath = window.location.hash.slice(1);
      navigate(legacyPath.startsWith('/workspace') ? '/explainer' : legacyPath, { replace: true });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname, navigate]);

  return null;
}

function PageTransition({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

function ShareRouteWrapper() {
  const { shareId } = useParams();
  if (!shareId) return <NotFoundPage />;
  return <SharedExplanationPage shareId={shareId} />;
}

function AuthGateSpinner() {
  return (
    <div className="auth-canvas flex min-h-[100dvh] items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-[#FFD600]" />
        <p className="text-xs text-[#A5A59A]">Checking session…</p>
      </div>
    </div>
  );
}

function RootEntryRoute() {
  const { user, authReady } = useAuth();
  if (!authReady) return <AuthGateSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <PageTransition>
      <HomePage />
    </PageTransition>
  );
}

function RequireAuthRoute({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const location = useLocation();
  if (!authReady) return <AuthGateSpinner />;
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <>{children}</>;
}

function RequireOwnerRoute({ children }: { children: ReactNode }) {
  const { user, authReady, isOwner, subscription, subscriptionLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  if (!authReady || (user && subscriptionLoading)) {
    return <AuthGateSpinner />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const verifiedOwner = Boolean(user && isOwner && subscription?.isOwner === true);
  if (!verifiedOwner) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <div className="rounded-2xl border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] p-10 shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#DC4545]" />
          <h1 className="mt-4 font-display text-2xl font-bold text-[#20243A] dark:text-white">
            Access Denied
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
            You do not have permission to view this page.
          </p>
          <button
            type="button"
            onClick={() => navigate(user ? '/dashboard' : '/login', { replace: true })}
            className="btn-primary mt-6 !py-2.5 !px-5 !text-sm"
          >
            {user ? 'Go to Dashboard' : 'Sign In'}
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

const AUTH_ROUTES = new Set([
  'welcome',
  'login',
  'signup',
  'forgot-password',
  'verify-email',
]);

const MARKETING_ROUTES = new Set([
  'home',
  'features',
  'languages',
  'pricing',
  'about',
  'contact',
  'privacy',
  'terms',
  'share',
  'not-found',
  'welcome',
  'login',
  'signup',
  'forgot-password',
  'verify-email',
]);

function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [pendingSavedDoc, setPendingSavedDoc] = useState<SavedExplanationDoc | null>(null);
  const [resultsActive, setResultsActive] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('understandme_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const activeRoute = pathToRoute(location.pathname);
  const isAuthRoute = AUTH_ROUTES.has(activeRoute);
  const isWorkspaceMode = !MARKETING_ROUTES.has(activeRoute);

  useEffect(() => {
    try {
      window.localStorage.setItem('understandme_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (activeRoute !== 'explainer' && activeRoute !== 'image') {
      setResultsActive(false);
    }
    setMobileSidebarOpen(false);
  }, [activeRoute]);

  const openAuth = useCallback(
    (mode: 'signin' | 'signup' = 'signin') => {
      navigate(mode === 'signup' ? '/signup' : '/login', { state: { from: location } });
    },
    [navigate, location],
  );

  const handleOpenSavedDoc = useCallback(
    (doc: SavedExplanationDoc) => {
      setPendingSavedDoc(doc);
      navigate('/explainer');
    },
    [navigate],
  );

  const clearInitials = useCallback(() => {
    setPendingSavedDoc(null);
  }, []);

  const showGlobalNavbar =
    !isAuthRoute &&
    !((activeRoute === 'explainer' || activeRoute === 'image') && resultsActive);

  const activeToolKey = (ALL_AI_TOOLS as readonly string[]).includes(activeRoute)
    ? (activeRoute as HistoryToolKey)
    : undefined;

  useEffect(() => {
    if (activeToolKey) {
      recordRecentTool(activeToolKey);
    }
  }, [activeToolKey]);

  const showFooter = !isAuthRoute && (!isWorkspaceMode || activeRoute === 'dashboard');
  const showMobileBottomNav = showGlobalNavbar && activeRoute !== 'chat';

  return (
    <div className="flex min-h-[100dvh] bg-[#F7F8FC] text-[#20243A] dark:bg-[#151622] dark:text-[#F3F4FA] transition-colors">
      <ScrollAndLegacyRedirect />

      {isWorkspaceMode && showGlobalNavbar && (
        <WorkspaceSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      )}

      <div
        className={`flex min-h-[100dvh] min-w-0 flex-1 flex-col ${
          showMobileBottomNav ? 'pb-mobile-nav' : ''
        }`}
      >
        {showGlobalNavbar && (
          <Navbar
            onOpenAuth={openAuth}
            onOpenSearch={() => setSearchOpen(true)}
            isWorkspaceMode={isWorkspaceMode}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />
        )}
        {showGlobalNavbar && activeToolKey && (
          <UsageBanner toolKey={activeToolKey} onOpenAuth={openAuth} />
        )}

        <main className="flex-1 min-w-0">
          <AnimatePresence mode="wait">
            <Routes
              location={location}
              key={location.pathname.startsWith('/chat') ? '/chat' : location.pathname}
            >
            {/* Public Futuristic 3D Auth Routes */}
            <Route path="/welcome" element={<WelcomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />

            {/* 1. Entry & Main Homepage */}
            <Route path="/" element={<RootEntryRoute />} />
            <Route path="/home" element={<Navigate to="/" replace />} />

            {/* 2. Document Explainer */}
            <Route
              path="/explainer"
              element={
                <RequireAuthRoute>
                  <PageTransition>
                    <WorkspacePage
                      initialSavedDoc={pendingSavedDoc}
                      onClearInitials={clearInitials}
                      onOpenAuth={openAuth}
                      onResultsActiveChange={setResultsActive}
                    />
                  </PageTransition>
                </RequireAuthRoute>
              }
            />
            <Route path="/workspace" element={<Navigate to="/explainer" replace />} />
            {/* 3. Image Explainer */}
            <Route
              path="/image"
              element={
                <RequireAuthRoute>
                  <PageTransition>
                    <ImageExplainerPage onOpenAuth={openAuth} onResultsActiveChange={setResultsActive} />
                  </PageTransition>
                </RequireAuthRoute>
              }
            />
            {/* 4. AI Chat */}
            <Route path="/chat" element={<RequireAuthRoute><PageTransition><ChatPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/chat/:conversationId" element={<RequireAuthRoute><PageTransition><ChatPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            {/* 5. Quiz Generator */}
            <Route path="/quiz" element={<RequireAuthRoute><PageTransition><QuizPage /></PageTransition></RequireAuthRoute>} />
            {/* 6. Presentation Maker */}
            <Route path="/presentation" element={<RequireAuthRoute><PageTransition><PresentationPage /></PageTransition></RequireAuthRoute>} />
            {/* 7. Resume Helper */}
            <Route path="/resume" element={<RequireAuthRoute><PageTransition><ResumePage /></PageTransition></RequireAuthRoute>} />
            {/* 8. Document Comparison */}
            <Route path="/compare" element={<RequireAuthRoute><PageTransition><ComparePage /></PageTransition></RequireAuthRoute>} />
            {/* 9. Mind Map */}
            <Route path="/mindmap" element={<RequireAuthRoute><PageTransition><MindMapPage /></PageTransition></RequireAuthRoute>} />
            {/* 10. Video Explainer */}
            <Route path="/video" element={<RequireAuthRoute><PageTransition><VideoExplainerPage /></PageTransition></RequireAuthRoute>} />
            {/* 11. Website Explainer */}
            <Route path="/website-explainer" element={<RequireAuthRoute><PageTransition><WebsiteExplainerPage /></PageTransition></RequireAuthRoute>} />
            {/* 12. Smart Form Assistant */}
            <Route path="/form-assistant" element={<RequireAuthRoute><PageTransition><FormAssistantPage /></PageTransition></RequireAuthRoute>} />
            {/* AI Study Mode */}
            <Route path="/study-mode" element={<RequireAuthRoute><PageTransition><StudyModePage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            {/* 10 AI Platform Upgrade Pages */}
            <Route path="/ask-document" element={<RequireAuthRoute><PageTransition><AskDocumentPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/flashcards" element={<RequireAuthRoute><PageTransition><FlashcardsPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/exam-preparation" element={<RequireAuthRoute><PageTransition><ExamPreparationPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/translator" element={<RequireAuthRoute><PageTransition><DocumentTranslatorPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/writing-helper" element={<RequireAuthRoute><PageTransition><WritingHelperPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/pdf-notes" element={<RequireAuthRoute><PageTransition><PdfNotesPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/progress" element={<RequireAuthRoute><PageTransition><LearningProgressPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/ocr-scanner" element={<RequireAuthRoute><PageTransition><OcrScannerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/smart-summary" element={<RequireAuthRoute><PageTransition><SmartSummaryPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/ai-tutor" element={<RequireAuthRoute><PageTransition><AiTutorPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            {/* 15 Advanced AI Capability Routes */}
            <Route path="/voice-assistant" element={<RequireAuthRoute><PageTransition><VoiceAssistantPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/youtube-explainer" element={<RequireAuthRoute><PageTransition><YouTubeExplainerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/url-explainer" element={<RequireAuthRoute><PageTransition><UrlExplainerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/math-solver" element={<RequireAuthRoute><PageTransition><MathSolverPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/code-explainer" element={<RequireAuthRoute><PageTransition><CodeExplainerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/email-writer" element={<RequireAuthRoute><PageTransition><EmailWriterPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/knowledge-graph" element={<RequireAuthRoute><PageTransition><KnowledgeGraphPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/study-planner" element={<RequireAuthRoute><PageTransition><StudyPlannerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/interview-preparation" element={<RequireAuthRoute><PageTransition><InterviewPrepPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/business-analyzer" element={<RequireAuthRoute><PageTransition><BusinessAnalyzerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/notes-generator" element={<RequireAuthRoute><PageTransition><NotesGeneratorPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/language-practice" element={<RequireAuthRoute><PageTransition><LanguagePracticePage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/fact-checker" element={<RequireAuthRoute><PageTransition><FactCheckerPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/study-workspace" element={<RequireAuthRoute><PageTransition><StudyWorkspacePage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            <Route path="/ai-personalization" element={<RequireAuthRoute><PageTransition><AiPersonalizationPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            {/* AI History */}
            <Route path="/history" element={<RequireAuthRoute><PageTransition><HistoryPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            {/* 13. My Library */}
            <Route
              path="/library"
              element={
                <RequireAuthRoute>
                  <PageTransition>
                    <LibraryPage onOpenSavedDoc={handleOpenSavedDoc} onOpenAuth={openAuth} />
                  </PageTransition>
                </RequireAuthRoute>
              }
            />
            {/* 14. Features */}
            <Route path="/features" element={<RequireAuthRoute><PageTransition><FeaturesPage /></PageTransition></RequireAuthRoute>} />
            {/* 15. Languages */}
            <Route path="/languages" element={<RequireAuthRoute><PageTransition><LanguagesPage /></PageTransition></RequireAuthRoute>} />
            {/* 16. Pricing */}
            <Route path="/pricing" element={<RequireAuthRoute><PageTransition><PricingPage onOpenAuth={openAuth} /></PageTransition></RequireAuthRoute>} />
            {/* 17. Dashboard */}
            <Route
              path="/dashboard"
              element={
                <RequireAuthRoute>
                  <PageTransition>
                    <DashboardPage onOpenSavedDoc={handleOpenSavedDoc} onOpenAuth={openAuth} />
                  </PageTransition>
                </RequireAuthRoute>
              }
            />
            {/* Public Info, Legal & Contact Routes */}
            <Route path="/about" element={<PageTransition><AboutPage /></PageTransition>} />
            <Route path="/contact" element={<PageTransition><ContactPage onOpenAuth={openAuth} /></PageTransition>} />
            <Route path="/privacy" element={<PageTransition><PrivacyPage /></PageTransition>} />
            <Route path="/terms" element={<PageTransition><TermsPage /></PageTransition>} />
            {/* Strictly Owner-protected Admin routes */}
            <Route
              path="/admin"
              element={
                <PageTransition>
                  <RequireOwnerRoute>
                    <AdminPage />
                  </RequireOwnerRoute>
                </PageTransition>
              }
            />
            <Route
              path="/admin/*"
              element={
                <PageTransition>
                  <RequireOwnerRoute>
                    <AdminPage />
                  </RequireOwnerRoute>
                </PageTransition>
              }
            />
            {/* Preserved Shared Snapshots */}
            <Route path="/share/:shareId" element={<PageTransition><ShareRouteWrapper /></PageTransition>} />
            {/* 404 */}
            <Route path="*" element={<PageTransition><NotFoundPage /></PageTransition>} />
          </Routes>
        </AnimatePresence>
      </main>

      {showFooter && <Footer />}
      </div>

      <CommandSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />

      {showMobileBottomNav && <MobileBottomNav onOpenAuth={openAuth} />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppShell />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
