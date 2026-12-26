import { useState } from 'react';
import { AlertCircle, Check, Copy, Loader2, Mail } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { requestEmailWriter, type EmailWriterResult } from '../lib/toolsApi';

export function EmailWriterPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [type, setType] = useState<
    'professional_email' | 'job_application' | 'business_letter' | 'formal_letter' | 'personal_message'
  >('professional_email');
  const [tone, setTone] = useState<'formal' | 'professional' | 'polite' | 'friendly' | 'concise'>('professional');
  const [recipient, setRecipient] = useState('');
  const [senderName, setSenderName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [keyPoints, setKeyPoints] = useState('');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<EmailWriterResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purpose.trim()) {
      setError('Please describe the purpose of your message.');
      return;
    }
    setLoading(true);
    setError('');
    setSaved(false);
    try {
      const data = await requestEmailWriter({
        type,
        tone,
        recipient: recipient.trim(),
        senderName: senderName.trim(),
        purpose: purpose.trim(),
        keyPoints: keyPoints.trim(),
        targetLanguage: language,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draft your message.');
    } finally {
      setLoading(false);
    }
  };

  const fullText = result
    ? `Subject: ${result.subject}\n\n${result.salutation}\n\n${result.body}\n\n${result.closing}`
    : '';

  const handleCopy = async () => {
    if (!fullText) return;
    await navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSave = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!result) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'email-writer',
        toolLabel: 'Email & Letter Writer',
        title: result.subject || 'Draft Message',
        summary: result.body.slice(0, 180),
        language,
        data: result,
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="EMAIL & LETTER WRITER"
        title="Write Clear Emails & Letters"
        subtitle="Generate polished professional emails, job applications, formal letters, business letters, and personal messages in any language."
      />

      <div className="page-container mt-8 max-w-4xl space-y-6">
        <form onSubmit={handleGenerate} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Document Type</label>
              <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="form-field">
                <option value="professional_email">Professional Email</option>
                <option value="job_application">Job Application</option>
                <option value="business_letter">Business Letter</option>
                <option value="formal_letter">Formal Letter</option>
                <option value="personal_message">Personal Message</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Tone</label>
              <select value={tone} onChange={(e) => setTone(e.target.value as typeof tone)} className="form-field">
                <option value="professional">Professional</option>
                <option value="formal">Formal</option>
                <option value="polite">Polite</option>
                <option value="friendly">Friendly</option>
                <option value="concise">Short & Concise</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Language</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Recipient (Optional)</label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="e.g., Hiring Manager, Principal, Client"
                className="form-field"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Your Name (Optional)</label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="e.g., Aarav Patel"
                className="form-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Purpose / Main Goal</label>
            <input
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g., Requesting 2 days of sick leave next week"
              className="form-field"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Key Details (Optional)</label>
            <textarea
              value={keyPoints}
              onChange={(e) => setKeyPoints(e.target.value)}
              rows={3}
              placeholder="Dates, project name, experience highlights, attachments…"
              className="form-field resize-y"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            {loading ? 'Drafting…' : 'Generate Draft'}
          </button>
        </form>

        {result && (
          <div className="space-y-4">
            <ResultActionsBar
              exportDoc={{
                title: result.subject,
                subtitle: `${type.replace(/_/g, ' ')} · ${tone}`,
                fileNameBase: 'email-draft',
                sections: [
                  { type: 'heading', text: 'Subject' },
                  { type: 'paragraph', text: result.subject },
                  { type: 'heading', text: 'Message' },
                  { type: 'paragraph', text: `${result.salutation}\n\n${result.body}\n\n${result.closing}` },
                  { type: 'heading', text: 'Tips' },
                  { type: 'bullets', items: result.tips },
                ],
              }}
              language={language}
              listenText={fullText}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            >
              <button
                type="button"
                onClick={handleCopy}
                className="btn-secondary !py-2 !px-3.5 !text-xs inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Full Draft'}
              </button>
            </ResultActionsBar>

            <div className="saas-card p-6 space-y-4">
              <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6655E8]">Subject</p>
                <p className="font-semibold text-sm mt-0.5">{result.subject}</p>
              </div>
              <div className="text-sm leading-relaxed whitespace-pre-wrap text-[#20243A]/88 dark:text-white/88 space-y-3">
                <p>{result.salutation}</p>
                <p>{result.body}</p>
                <p>{result.closing}</p>
              </div>
              {result.alternatives.length > 0 && (
                <div className="border-t border-[#20243A]/10 dark:border-white/10 pt-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#20243A]/60 dark:text-white/60">
                    Alternative Subject Lines
                  </p>
                  <ul className="list-disc list-inside text-xs space-y-1 text-[#20243A]/78 dark:text-white/78">
                    {result.alternatives.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
              {result.tips.length > 0 && (
                <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/20 p-3.5 space-y-1">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Writing Tips</p>
                  <ul className="list-disc list-inside text-xs space-y-0.5 text-[#20243A]/78 dark:text-white/78">
                    {result.tips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
