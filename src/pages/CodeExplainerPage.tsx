import { useState } from 'react';
import { AlertCircle, Bug, Code2, Loader2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { requestCodeExplainer, type CodeExplainerResult } from '../lib/toolsApi';

const CODE_LANGUAGES = [
  'Auto-detect',
  'JavaScript',
  'TypeScript',
  'Python',
  'Java',
  'C / C++',
  'SQL',
  'HTML / CSS',
  'Go',
  'PHP',
  'Kotlin',
  'Swift',
];

export function CodeExplainerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [codeLang, setCodeLang] = useState('Auto-detect');
  const [mode, setMode] = useState<'explain' | 'bugs' | 'improve' | 'algorithm' | 'examples'>('explain');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CodeExplainerResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Please paste a code snippet first.');
      return;
    }
    setLoading(true);
    setError('');
    setSaved(false);
    try {
      const data = await requestCodeExplainer({
        code,
        language: codeLang,
        mode,
        targetLanguage: language,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze code.');
    } finally {
      setLoading(false);
    }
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
        tool: 'code-explainer',
        toolLabel: 'Code Explainer',
        title: `${result.detectedLanguage} — ${mode}`,
        summary: result.summary,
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
        eyebrow="CODE EXPLAINER"
        title="Understand, Debug & Improve Code"
        subtitle="Paste any snippet for static line-by-line explanations, bug detection, algorithm insights, and clean examples. Code is never executed on our servers."
      />

      <div className="page-container mt-8 max-w-5xl space-y-6">
        <form onSubmit={handleAnalyze} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Code Language</label>
              <select value={codeLang} onChange={(e) => setCodeLang(e.target.value)} className="form-field">
                {CODE_LANGUAGES.map((cl) => (
                  <option key={cl} value={cl}>{cl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Analysis Focus</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                className="form-field"
              >
                <option value="explain">Explain Code Simply</option>
                <option value="bugs">Find Bugs & Errors</option>
                <option value="improve">Suggest Improvements</option>
                <option value="algorithm">Explain Algorithm & Complexity</option>
                <option value="examples">Generate Usage Examples</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Explanation Language</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Paste Code Snippet</label>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              rows={9}
              placeholder="Paste your function, query, script, or error-prone code here…"
              className="form-field font-mono text-xs leading-relaxed resize-y"
              spellCheck={false}
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Code2 className="h-4 w-4" />}
            {loading ? 'Analyzing Code…' : 'Analyze Code'}
          </button>
        </form>

        {result && (
          <div className="space-y-5">
            <ResultActionsBar
              exportDoc={{
                title: `Code Analysis (${result.detectedLanguage})`,
                subtitle: mode,
                fileNameBase: 'code-explanation',
                sections: [
                  { type: 'heading', text: 'Summary' },
                  { type: 'paragraph', text: result.summary },
                  { type: 'heading', text: 'Walkthrough' },
                  {
                    type: 'bullets',
                    items: result.walkthrough.map((w) => `${w.part}: ${w.explanation}`),
                  },
                  { type: 'heading', text: 'Bugs & Issues' },
                  {
                    type: 'bullets',
                    items: result.bugsAndIssues.map((b) => `[${b.severity.toUpperCase()}] ${b.issue} → Fix: ${b.fix}`),
                  },
                  { type: 'heading', text: 'Improvements' },
                  { type: 'bullets', items: result.improvements },
                  { type: 'heading', text: 'Algorithm Notes' },
                  { type: 'paragraph', text: result.algorithmNotes },
                  { type: 'heading', text: 'Example' },
                  { type: 'paragraph', text: result.exampleSnippet },
                ],
              }}
              language={language}
              listenText={result.summary}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            />

            <div className="saas-card p-6 space-y-5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">
                  {result.detectedLanguage}
                </span>
                <p className="mt-2 text-sm leading-relaxed text-[#20243A]/85 dark:text-white/85">
                  {result.summary}
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="font-display text-base font-bold">Line-by-Line Walkthrough</h3>
                {result.walkthrough.map((w, i) => (
                  <div key={i} className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-3.5 space-y-1">
                    <code className="text-xs font-bold text-[#6655E8] break-all">{w.part}</code>
                    <p className="text-sm text-[#20243A]/80 dark:text-white/80">{w.explanation}</p>
                  </div>
                ))}
              </div>

              {result.bugsAndIssues.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-display text-base font-bold inline-flex items-center gap-1.5">
                    <Bug className="h-4 w-4 text-red-500" />
                    Potential Bugs & Errors
                  </h3>
                  {result.bugsAndIssues.map((b, i) => (
                    <div key={i} className="rounded-xl border border-red-500/20 bg-red-500/5 p-3.5 space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                        {b.severity} priority
                      </span>
                      <p className="text-sm font-semibold">{b.issue}</p>
                      <p className="text-xs text-[#20243A]/75 dark:text-white/75">Fix: {b.fix}</p>
                    </div>
                  ))}
                </div>
              )}

              {result.improvements.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="font-display text-base font-bold">Suggested Improvements</h3>
                  <ul className="list-disc list-inside text-sm space-y-1 text-[#20243A]/80 dark:text-white/80">
                    {result.improvements.map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.algorithmNotes && (
                <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1">
                  <h3 className="font-display text-sm font-bold text-[#6655E8]">Algorithm & Complexity</h3>
                  <p className="text-sm text-[#20243A]/80 dark:text-white/80">{result.algorithmNotes}</p>
                </div>
              )}

              {result.exampleSnippet && (
                <div className="space-y-1.5">
                  <h3 className="font-display text-sm font-bold">Improved / Example Code</h3>
                  <pre className="rounded-xl bg-[#20243A] text-[#E9ECFF] p-4 text-xs overflow-x-auto leading-relaxed">
                    <code>{result.exampleSnippet}</code>
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
