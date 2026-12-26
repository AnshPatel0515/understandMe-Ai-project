import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getShareSnapshot, submitFeedback } from '../lib/db';
import { PageHeader } from '../components/PageHeader';
import { ExplanationResultsView, type ResultsTabId } from '../components/ExplanationResultsView';
import type { ChatMessage, FeedbackDoc, ShareDoc } from '../types';

export function PrivacyPage() {
  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Legal & Privacy"
        title="Privacy Policy"
        subtitle="Effective December 2026 · UnderstandMe prioritizes transient file processing and explicit user consent."
      />
      <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 space-y-8 text-[#20243A]/82 dark:text-white/82">
        <section className="saas-card p-6 sm:p-8 space-y-3 text-sm leading-relaxed">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            1. Transient File Processing by Default
          </h2>
          <p>
            Documents and images uploaded to UnderstandMe are sent to our server-side processing
            route strictly to generate your requested explanation and are requested with{' '}
            <code>store: false</code> on the AI API. Uploaded files are not permanently retained by
            default.
          </p>
        </section>
        <section className="saas-card p-6 sm:p-8 space-y-3 text-sm leading-relaxed">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            2. Consent-Based Saved History
          </h2>
          <p>
            We save an explanation to your private account library in Firestore only when you are
            signed in and explicitly check the consent box (or click Save to History). You can
            delete individual records or clear your entire saved history at any time from your
            Dashboard.
          </p>
        </section>
        <section className="saas-card p-6 sm:p-8 space-y-3 text-sm leading-relaxed">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            3. Private Access & Sharing
          </h2>
          <p>
            Your profile and saved explanations are protected by Firestore security rules so only
            your authenticated account (or a verified administrator for support/abuse handling) can
            access them. Shared links are created only after your explicit confirmation.
          </p>
        </section>
      </article>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Legal & Policies"
        title="Terms of Service"
        subtitle="Effective December 2026 · Clear rules for using UnderstandMe responsibly."
      />
      <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 space-y-8 text-[#20243A]/82 dark:text-white/82">
        <section className="saas-card p-6 sm:p-8 space-y-3 text-sm leading-relaxed">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            1. Educational & Informational Purpose Only
          </h2>
          <p>
            UnderstandMe simplifies complex text and images into plain language. It is not a doctor,
            lawyer, tax advisor, or financial professional. Always confirm high-stakes decisions
            with a qualified professional and compare explanations against your original document.
          </p>
        </section>
        <section className="saas-card p-6 sm:p-8 space-y-3 text-sm leading-relaxed">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            2. Responsible Use
          </h2>
          <p>
            Do not upload unlawful material, malicious files, or documents you do not have
            permission to process. Server-side validation and rate limits protect platform
            availability.
          </p>
        </section>
        <section className="saas-card p-6 sm:p-8 space-y-3 text-sm leading-relaxed">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            3. Billing & Plan Readiness
          </h2>
          <p>
            Premium paid plans are coming soon and are not active right now. No payments are
            collected in this version of the application.
          </p>
        </section>
      </article>
    </div>
  );
}

export function ContactPage({ onOpenAuth }: { onOpenAuth: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [category, setCategory] = useState<FeedbackDoc['category']>('feedback');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth('signin');
      return;
    }
    setError('');
    setSuccess(false);
    setSubmitting(true);
    try {
      await submitFeedback({
        ownerId: user.uid,
        userEmail: user.email || '',
        category,
        subject,
        message,
      });
      setSuccess(true);
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Support & Feedback"
        title="Contact UnderstandMe"
        subtitle="Share product ideas, report an issue, submit an abuse report, or reach out about future team plans."
      />

      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6 lg:px-8">
        <form onSubmit={handleSubmit} className="saas-card p-6 sm:p-8 space-y-5">
          {!user && (
            <div className="rounded-2xl border border-[#6655E8]/30 bg-[#F0EEFE]/50 dark:bg-[#6655E8]/14 p-4 text-xs text-[#20243A] dark:text-white">
              Please{' '}
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="font-semibold text-[#6655E8] dark:text-[#A599FA] underline cursor-pointer"
              >
                sign in
              </button>{' '}
              to submit feedback directly to the admin queue.
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FeedbackDoc['category'])}
              className="form-field"
            >
              <option value="feedback">General Feedback</option>
              <option value="contact">Contact / Business Inquiry</option>
              <option value="bug">Report a Bug</option>
              <option value="abuse_report">Abuse Report</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
              Subject
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary"
              className="form-field"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
              Message
            </label>
            <textarea
              required
              minLength={5}
              maxLength={4000}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us how we can help or improve UnderstandMe…"
              className="form-field"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-2xl bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Thank you. Your submission has been saved for review.</span>
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary">
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Send Message
          </button>
        </form>
      </div>
    </div>
  );
}

export function SharedExplanationPage({ shareId }: { shareId: string }) {
  const [docData, setDocData] = useState<ShareDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<ResultsTabId>('summary');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLanguage, setChatLanguage] = useState('English');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getShareSnapshot(shareId)
      .then((d) => {
        if (!cancelled) {
          if (!d) {
            setError('This shared explanation was not found or has been removed.');
          } else {
            setDocData(d);
            setChatLanguage(d.targetLanguage || 'English');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load shared explanation.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
      </div>
    );
  }

  if (error || !docData) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
          Explanation Unavailable
        </h1>
        <p className="text-sm text-[#20243A]/70 dark:text-white/70">{error}</p>
        <Link to="/" className="btn-primary inline-flex">
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-[#6655E8] dark:text-[#A599FA]">
          Shared Explanation Snapshot
        </p>
        <Link to="/explainer" className="text-xs font-semibold text-[#20243A]/70 dark:text-white/70 hover:text-[#6655E8]">
          Explain your own file
        </Link>
      </div>
      <ExplanationResultsView
        result={docData.result}
        fileName={docData.fileName}
        targetLanguage={docData.targetLanguage}
        style={docData.style}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        chatMessages={chatMessages}
        onChatMessagesChange={setChatMessages}
        chatLanguage={chatLanguage}
        onChatLanguageChange={setChatLanguage}
      />
    </div>
  );
}
