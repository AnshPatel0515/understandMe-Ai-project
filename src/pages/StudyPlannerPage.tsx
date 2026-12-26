import { useEffect, useState } from 'react';
import { AlertCircle, Calendar, CheckSquare, Loader2, Square, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { deleteStudyPlan, listStudyPlans, saveStudyPlan, updateStudyPlan } from '../lib/db';
import { requestStudyPlan } from '../lib/toolsApi';
import type { StudyPlanDoc } from '../types';

export function StudyPlannerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [examDate, setExamDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return d.toISOString().slice(0, 10);
  });
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [daysCount, setDaysCount] = useState(7);
  const [syllabus, setSyllabus] = useState('');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [plans, setPlans] = useState<StudyPlanDoc[]>([]);
  const [activePlan, setActivePlan] = useState<StudyPlanDoc | null>(null);

  useEffect(() => {
    if (!user) {
      setPlans([]);
      return;
    }
    listStudyPlans(user.uid)
      .then((items) => {
        setPlans(items);
        if (items[0]) setActivePlan((prev) => prev ?? items[0]);
      })
      .catch(() => {});
  }, [user]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syllabus.trim() || !title.trim()) {
      setError('Please enter a plan title and syllabus topics.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const generated = await requestStudyPlan({
        title: title.trim(),
        syllabus: syllabus.trim(),
        examDate,
        hoursPerDay,
        daysCount,
        targetLanguage: language,
      });
      if (user) {
        const saved = await saveStudyPlan({
          ownerId: user.uid,
          title: generated.title || title.trim(),
          examDate,
          language,
          hoursPerDay,
          days: generated.days,
        });
        setPlans((prev) => [saved, ...prev]);
        setActivePlan(saved);
      } else {
        setActivePlan({
          id: 'local_preview',
          ownerId: 'local',
          title: generated.title,
          examDate,
          language,
          hoursPerDay,
          days: generated.days,
          createdAt: null,
          updatedAt: null,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create study plan.');
    } finally {
      setLoading(false);
    }
  };

  const toggleTask = async (dayId: string, taskId: string) => {
    if (!activePlan) return;
    const nextDays = activePlan.days.map((d) =>
      d.id === dayId
        ? {
            ...d,
            tasks: d.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
          }
        : d,
    );
    const updated = { ...activePlan, days: nextDays };
    setActivePlan(updated);
    setPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (user && activePlan.id !== 'local_preview') {
      await updateStudyPlan(user.uid, activePlan.id, {
        title: updated.title,
        examDate: updated.examDate,
        hoursPerDay: updated.hoursPerDay,
        days: updated.days,
      });
    }
  };

  const handleDelete = async (planId: string) => {
    if (!user) return;
    await deleteStudyPlan(user.uid, planId);
    const rest = plans.filter((p) => p.id !== planId);
    setPlans(rest);
    if (activePlan?.id === planId) setActivePlan(rest[0] ?? null);
  };

  const progressPct = activePlan
    ? (() => {
        const all = activePlan.days.flatMap((d) => d.tasks);
        if (!all.length) return 0;
        return Math.round((all.filter((t) => t.completed).length / all.length) * 100);
      })()
    : 0;

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="AI STUDY PLANNER"
        title="Build Your Exam Study Schedule"
        subtitle="Paste your syllabus and exam date to create a realistic daily plan. Track completed sessions and save plans to your account."
      />

      <div className="page-container mt-8 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={handleGenerate} className="saas-card p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Exam or Goal Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Class 12 Physics Board Exam"
                className="form-field"
                required
              />
            </div>

            <div className="grid gap-3 grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Exam Date</label>
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="form-field"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Plan Length (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={21}
                  value={daysCount}
                  onChange={(e) => setDaysCount(Number(e.target.value))}
                  className="form-field"
                />
              </div>
            </div>

            <div className="grid gap-3 grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Hours / Day</label>
                <input
                  type="number"
                  min={0.5}
                  max={14}
                  step={0.5}
                  value={hoursPerDay}
                  onChange={(e) => setHoursPerDay(Number(e.target.value))}
                  className="form-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Language</label>
                <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.label}>{l.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Syllabus / Topics</label>
              <textarea
                value={syllabus}
                onChange={(e) => setSyllabus(e.target.value)}
                rows={5}
                placeholder="List chapters, units, or weak topics you need to cover…"
                className="form-field resize-y"
                required
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full inline-flex items-center justify-center gap-2">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
              {loading ? 'Generating Schedule…' : 'Generate Study Plan'}
            </button>

            {!user && (
              <button
                type="button"
                onClick={() => onOpenAuth?.('signin')}
                className="w-full text-xs font-semibold text-[#6655E8] hover:underline cursor-pointer"
              >
                Sign in to save study plans and track completion across devices
              </button>
            )}
          </form>

          {plans.length > 0 && (
            <div className="saas-card p-5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">Saved Plans</p>
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                    activePlan?.id === p.id
                      ? 'bg-[#6655E8]/12 text-[#6655E8] font-semibold'
                      : 'hover:bg-[#F7F8FC] dark:hover:bg-white/5'
                  }`}
                  onClick={() => setActivePlan(p)}
                >
                  <div className="min-w-0">
                    <p className="truncate">{p.title}</p>
                    <p className="text-[11px] opacity-65">Exam: {p.examDate}</p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(p.id);
                    }}
                    className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-500"
                    aria-label="Delete plan"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {activePlan ? (
            <div className="saas-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold">{activePlan.title}</h2>
                  <p className="text-xs text-[#20243A]/62 dark:text-white/62">
                    Exam Date: {activePlan.examDate} · {activePlan.hoursPerDay} hr/day
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-2xl font-bold text-[#6655E8]">{progressPct}%</p>
                  <p className="text-[11px] text-[#20243A]/60 dark:text-white/60">Completed</p>
                </div>
              </div>

              <div className="h-2 w-full rounded-full bg-[#20243A]/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#6655E8] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="space-y-4">
                {activePlan.days.map((day) => (
                  <div key={day.id} className="rounded-2xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-display text-sm font-bold">
                        Day {day.dayNumber}: {day.focus}
                      </p>
                      <span className="text-xs text-[#20243A]/60 dark:text-white/60">{day.dateLabel}</span>
                    </div>
                    <div className="space-y-2">
                      {day.tasks.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => void toggleTask(day.id, task.id)}
                          className={`w-full flex items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors cursor-pointer ${
                            task.completed
                              ? 'bg-emerald-500/8 text-[#20243A]/60 dark:text-white/60 line-through'
                              : 'bg-[#F7F8FC] dark:bg-[#191B2B] hover:bg-[#F0EEFE]/60 dark:hover:bg-white/8'
                          }`}
                        >
                          {task.completed ? (
                            <CheckSquare className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="h-4 w-4 text-[#6655E8] shrink-0 mt-0.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium">{task.topic}</p>
                            {task.notes && <p className="text-xs opacity-75 mt-0.5 no-underline">{task.notes}</p>}
                          </div>
                          <span className="text-[11px] font-semibold opacity-70 shrink-0">
                            {task.durationMinutes}m
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="saas-card p-12 text-center text-[#20243A]/60 dark:text-white/60 space-y-2">
              <Calendar className="mx-auto h-9 w-9 text-[#6655E8]" />
              <p className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                No Study Plan Selected
              </p>
              <p className="text-sm">Enter your syllabus and exam date to create a personalized daily plan.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
