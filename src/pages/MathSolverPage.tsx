import { useState } from 'react';
import { AlertCircle, Calculator, CheckCircle2, Loader2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { buildSourcePayload, requestMathSolver, type MathSolverResult } from '../lib/toolsApi';

export function MathSolverPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [inputMode, setInputMode] = useState<'text' | 'file'>('text');
  const [file, setFile] = useState<File | null>(null);
  const [problemText, setProblemText] = useState('');
  const [detailLevel, setDetailLevel] = useState<'concise' | 'step_by_step' | 'beginner'>('step_by_step');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<MathSolverResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSolve = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaved(false);
    setLoading(true);
    try {
      const source =
        inputMode === 'file' && file
          ? await buildSourcePayload({
              mode: 'file',
              file,
              text: '',
              fallbackTitle: 'Math problem image',
            })
          : undefined;
      if (!source && !problemText.trim()) {
        setError('Please enter a math problem or upload a photo of the problem.');
        setLoading(false);
        return;
      }
      const solution = await requestMathSolver({
        problemText: inputMode === 'text' ? problemText.trim() : '',
        source,
        targetLanguage: language,
        detailLevel,
      });
      setResult(solution);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to solve the math problem.');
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
        tool: 'math-solver',
        toolLabel: 'Math Problem Solver',
        title: result.problemStatement.slice(0, 120) || 'Math Solution',
        summary: `Answer: ${result.finalAnswer}`,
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
        eyebrow="MATH PROBLEM SOLVER"
        title="Step-by-Step Math Solver"
        subtitle="Type any arithmetic, algebra, geometry, or calculus problem — or upload a photo — and learn every formula and intermediate step."
      />

      <div className="page-container mt-8 max-w-4xl space-y-6">
        <form onSubmit={handleSolve} className="saas-card p-6 space-y-5">
          <SourceInputPanel
            mode={inputMode}
            onModeChange={setInputMode}
            file={file}
            onFileChange={setFile}
            text={problemText}
            onTextChange={setProblemText}
            fileLabel="Upload a photo or PDF of your math problem"
            textPlaceholder="Example: Solve 3x² - 12x + 9 = 0 and verify the roots."
            onError={setError}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Explanation Detail</label>
              <select
                value={detailLevel}
                onChange={(e) => setDetailLevel(e.target.value as typeof detailLevel)}
                className="form-field"
              >
                <option value="step_by_step">Step-by-Step (Recommended)</option>
                <option value="beginner">Beginner Friendly (Extra simple)</option>
                <option value="concise">Concise Solution</option>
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

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
            {loading ? 'Solving Step by Step…' : 'Solve Problem'}
          </button>
        </form>

        {result && (
          <div className="space-y-5">
            <ResultActionsBar
              exportDoc={{
                title: result.problemStatement,
                subtitle: result.topic,
                fileNameBase: 'math-solution',
                sections: [
                  { type: 'heading', text: 'Final Answer' },
                  { type: 'paragraph', text: result.finalAnswer },
                  { type: 'heading', text: 'Step-by-Step Solution' },
                  {
                    type: 'bullets',
                    items: result.steps.map((s) => `Step ${s.stepNumber} — ${s.title}: ${s.work} (${s.explanation})`),
                  },
                  { type: 'heading', text: 'Formulas Used' },
                  {
                    type: 'bullets',
                    items: result.formulasUsed.map((f) => `${f.formula} — ${f.meaning}`),
                  },
                  { type: 'heading', text: 'Verification' },
                  { type: 'paragraph', text: result.verificationNote },
                ],
              }}
              language={language}
              listenText={`Final answer: ${result.finalAnswer}. ${result.verificationNote}`}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            />

            <div className="saas-card p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">{result.topic}</p>
                  <h2 className="font-display text-xl font-bold mt-1">{result.problemStatement}</h2>
                </div>
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-4 py-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Final Answer
                  </p>
                  <p className="font-display text-lg font-bold text-emerald-800 dark:text-emerald-200">
                    {result.finalAnswer}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Step-by-Step Work</h3>
                {result.steps.map((step) => (
                  <div key={step.stepNumber} className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1.5">
                    <p className="text-xs font-bold text-[#6655E8]">
                      Step {step.stepNumber}: {step.title}
                    </p>
                    <p className="font-mono text-sm font-semibold text-[#20243A] dark:text-white">
                      {step.work}
                    </p>
                    <p className="text-sm text-[#20243A]/76 dark:text-white/76">{step.explanation}</p>
                  </div>
                ))}
              </div>

              {result.formulasUsed.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-display text-sm font-bold">Formulas Used</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {result.formulasUsed.map((f, i) => (
                      <div key={i} className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-3">
                        <p className="font-mono text-sm font-bold text-[#6655E8]">{f.formula}</p>
                        <p className="text-xs text-[#20243A]/72 dark:text-white/72 mt-1">{f.meaning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/20 p-4 flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-emerald-800 dark:text-emerald-200">Check & Verification</p>
                  <p className="text-[#20243A]/78 dark:text-white/78 mt-0.5">{result.verificationNote}</p>
                </div>
              </div>

              {result.commonMistakes.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="font-display text-sm font-bold">Common Mistakes to Avoid</h3>
                  <ul className="list-disc list-inside text-sm space-y-1 text-[#20243A]/78 dark:text-white/78">
                    {result.commonMistakes.map((m, i) => (
                      <li key={i}>{m}</li>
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
