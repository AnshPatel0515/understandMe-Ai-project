import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, Shield, Sparkles } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { getUserPreferences, listExamResults, listUserHistory, saveUserPreferences } from '../lib/db';
import { getFavoriteTools, getRecentTools } from '../lib/toolActivity';
import { requestPersonalization, type PersonalizationResult } from '../lib/toolsApi';

export function AiPersonalizationPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(true);
  const [complexity, setComplexity] = useState<'simple' | 'standard' | 'advanced'>('simple');
  const [goal, setGoal] = useState('');
  const [language, setLanguage] = useState('English');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [recs, setRecs] = useState<PersonalizationResult | null>(null);

  useEffect(() => {
    if (!user) return;
    getUserPreferences(user.uid)
      .then((prefs) => {
        if (!prefs) return;
        setEnabled(prefs.personalizationEnabled);
        setComplexity(prefs.preferredComplexity);
        setGoal(prefs.learningGoal);
      })
      .catch(() => {});
  }, [user]);

  const handleSavePrefs = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    setSaving(true);
    setSaveMsg('');
    try {
      await saveUserPreferences(user.uid, {
        personalizationEnabled: enabled,
        preferredComplexity: complexity,
        learningGoal: goal,
        favoriteTools: getFavoriteTools(),
        recentTools: getRecentTools(),
      });
      setSaveMsg('Preferences saved to your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecommend = async () => {
    if (!enabled) {
      setError('Turn on AI Personalization above to receive tailored suggestions.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      let examCount = 0;
      let avgExamScore: number | null = null;
      let historyCount = 0;
      if (user) {
        const [exams, hist] = await Promise.all([
          listExamResults(user.uid).catch(() => []),
          listUserHistory(user.uid).catch(() => []),
        ]);
        examCount = exams.length;
        if (exams.length > 0) {
          avgExamScore = Math.round(
            exams.reduce((sum, e) => sum + e.scorePercent, 0) / exams.length,
          );
        }
        historyCount = hist.length;
      }
      const res = await requestPersonalization({
        targetLanguage: language,
        preferredComplexity: complexity,
        learningGoal: goal.trim(),
        recentTools: getRecentTools(),
        favoriteTools: getFavoriteTools(),
        examCount,
        avgExamScore,
        historyCount,
      });
      setRecs(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate recommendations.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="AI PERSONALIZATION"
        title="Your Personalized Learning Setup"
        subtitle="Control how UnderstandMe adapts explanations and recommends tools based only on your permitted activity and preferences."
      />

      <div className="page-container mt-8 max-w-4xl space-y-6">
        <div className="saas-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20243A]/10 dark:border-white/10 pb-4">
            <div className="flex items-start gap-3">
              <Shield className="h-5 w-5 text-[#6655E8] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-base font-bold">Personalization Privacy Control</h2>
                <p className="text-xs text-[#20243A]/65 dark:text-white/65">
                  You can turn personalization off at any time. No private document contents are used for recommendations.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-semibold">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#6655E8]"
              />
              {enabled ? 'Enabled' : 'Disabled'}
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Preferred Explanation Complexity</label>
              <select
                value={complexity}
                onChange={(e) => setComplexity(e.target.value as typeof complexity)}
                className="form-field"
              >
                <option value="simple">Simple & Everyday Language</option>
                <option value="standard">Balanced & Clear</option>
                <option value="advanced">Detailed & Technical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Recommendation Language</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => <option key={l.code} value={l.label}>{l.label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Current Learning or Work Goal</label>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g., Preparing for college exams, learning English speaking, reviewing business contracts"
              className="form-field"
            />
          </div>

          {saveMsg && <p className="text-xs font-semibold text-emerald-600">{saveMsg}</p>}
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void handleSavePrefs()} disabled={saving} className="btn-secondary">
              {saving ? 'Saving…' : 'Save Preferences'}
            </button>
            <button
              type="button"
              onClick={() => void handleRecommend()}
              disabled={loading || !enabled}
              className="btn-primary inline-flex items-center gap-2"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {loading ? 'Analyzing Activity…' : 'Get Recommended Plan'}
            </button>
          </div>
        </div>

        {recs && (
          <div className="saas-card p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">{recs.headline}</h2>
              <p className="text-sm text-[#20243A]/78 dark:text-white/78 mt-1">{recs.explanationStyleTip}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {recs.recommendedTools.map((t, i) => (
                <Link
                  key={i}
                  to={t.route}
                  className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-4 hover:border-[#6655E8] transition-colors flex flex-col justify-between gap-2"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-[#6655E8]">{t.title}</p>
                    <p className="text-xs text-[#20243A]/75 dark:text-white/75 mt-1">{t.reason}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                    Open Tool <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">Suggested Activities</p>
                <ul className="list-disc list-inside text-sm space-y-1">
                  {recs.suggestedActivities.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
              <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">Revision Focus</p>
                <ul className="list-disc list-inside text-sm space-y-1">
                  {recs.revisionTopics.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
