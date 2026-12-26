import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, NotebookPen, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { deleteStudyNote, listStudyNotes, saveStudyNote } from '../lib/db';
import {
  buildSourcePayload,
  requestStructuredNotes,
  type GeneratedNotesResult,
} from '../lib/toolsApi';
import type { StudyNoteDoc } from '../types';

export function NotesGeneratorPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [subject, setSubject] = useState('General');
  const [style, setStyle] = useState<'structured' | 'chapter_summary' | 'revision_sheet' | 'key_concepts'>('structured');
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<GeneratedNotesResult | null>(null);
  const [savedNotes, setSavedNotes] = useState<StudyNoteDoc[]>([]);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) {
      setSavedNotes([]);
      return;
    }
    listStudyNotes(user.uid).then(setSavedNotes).catch(() => {});
  }, [user]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaved(false);
    setLoading(true);
    try {
      const source =
        mode === 'file' && file
          ? await buildSourcePayload({ mode: 'file', file, text: '', fallbackTitle: subject || 'Study Notes' })
          : undefined;
      if (!source && !text.trim()) {
        setError('Please enter a topic/text or upload a study file.');
        setLoading(false);
        return;
      }
      const res = await requestStructuredNotes({
        subject: subject.trim() || 'General',
        source,
        topicOrText: mode === 'text' ? text.trim() : '',
        style,
        targetLanguage: language,
      });
      setNotes(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate notes.');
    } finally {
      setLoading(false);
    }
  };

  const toMarkdown = (n: GeneratedNotesResult) =>
    [
      `# ${n.title}`,
      n.summary,
      ...n.sections.map((s) => `## ${s.heading}\n${s.bullets.map((b) => `- ${b}`).join('\n')}`),
      `## Key Concepts\n${n.keyConcepts.map((k) => `- ${k}`).join('\n')}`,
      `## Revision Points\n${n.revisionPoints.map((r) => `- ${r}`).join('\n')}`,
    ].join('\n\n');

  const handleSave = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!notes) return;
    setSaving(true);
    try {
      const docItem = await saveStudyNote({
        ownerId: user.uid,
        subject: subject.trim() || 'General',
        title: notes.title,
        language,
        summary: notes.summary,
        contentMarkdown: toMarkdown(notes),
        keyConcepts: notes.keyConcepts,
        revisionPoints: notes.revisionPoints,
      });
      setSavedNotes((prev) => [docItem, ...prev]);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="AI NOTES GENERATOR"
        title="Turn Chapters Into Clean Notes"
        subtitle="Generate structured notes, chapter summaries, key concepts, and quick revision sheets organized by subject."
      />

      <div className="page-container mt-8 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={handleGenerate} className="saas-card p-6 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Biology, History"
                  className="form-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Note Format</label>
                <select value={style} onChange={(e) => setStyle(e.target.value as typeof style)} className="form-field">
                  <option value="structured">Structured Notes</option>
                  <option value="chapter_summary">Chapter Summary</option>
                  <option value="revision_sheet">Revision Sheet</option>
                  <option value="key_concepts">Key Concepts</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Language</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>{l.label}</option>
                ))}
              </select>
            </div>

            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload PDF, DOCX, TXT, or photo"
              textPlaceholder="Enter a chapter title or paste lecture notes…"
              onError={setError}
            />

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full inline-flex items-center justify-center gap-2">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <NotebookPen className="h-4 w-4" />}
              {loading ? 'Creating Notes…' : 'Generate Notes'}
            </button>
          </form>

          {savedNotes.length > 0 && (
            <div className="saas-card p-5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">Saved Notes</p>
              {savedNotes.map((sn) => (
                <div
                  key={sn.id}
                  onClick={() => {
                    setNotes({
                      title: sn.title,
                      summary: sn.summary,
                      sections: [{ heading: 'Saved Content', bullets: sn.contentMarkdown.split('\n').filter(Boolean).slice(0, 30) }],
                      keyConcepts: sn.keyConcepts || [],
                      revisionPoints: sn.revisionPoints || [],
                    });
                    setSaved(true);
                  }}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 hover:bg-[#F7F8FC] dark:hover:bg-white/5 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{sn.title}</p>
                    <p className="text-[11px] opacity-60">{sn.subject} · {sn.language}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!user) return;
                      await deleteStudyNote(user.uid, sn.id);
                      setSavedNotes((prev) => prev.filter((x) => x.id !== sn.id));
                    }}
                    className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-500"
                    aria-label="Delete note"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {notes ? (
            <div className="space-y-4">
              <ResultActionsBar
                exportDoc={{
                  title: notes.title,
                  subtitle: `${subject} · ${style.replace(/_/g, ' ')}`,
                  fileNameBase: 'study-notes',
                  sections: [
                    { type: 'heading', text: 'Summary' },
                    { type: 'paragraph', text: notes.summary },
                    ...notes.sections.flatMap((s) => [
                      { type: 'heading' as const, text: s.heading },
                      { type: 'bullets' as const, items: s.bullets },
                    ]),
                    { type: 'heading', text: 'Key Concepts' },
                    { type: 'bullets', items: notes.keyConcepts },
                    { type: 'heading', text: 'Revision Points' },
                    { type: 'bullets', items: notes.revisionPoints },
                  ],
                }}
                language={language}
                listenText={`${notes.title}. ${notes.summary}`}
                onSaveHistory={handleSave}
                isSaved={saved}
                saving={saving}
                onRequireSignIn={() => onOpenAuth?.('signin')}
              />

              <div className="saas-card p-6 space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold">{notes.title}</h2>
                  <p className="text-sm text-[#20243A]/80 dark:text-white/80 mt-2 leading-relaxed">
                    {notes.summary}
                  </p>
                </div>

                {notes.sections.map((sec, i) => (
                  <div key={i} className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-2">
                    <h3 className="font-display text-sm font-bold text-[#6655E8]">{sec.heading}</h3>
                    <ul className="list-disc list-inside text-sm space-y-1 text-[#20243A]/82 dark:text-white/82">
                      {sec.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                    </ul>
                  </div>
                ))}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-1.5">
                    <h3 className="font-display text-sm font-bold">Key Concepts</h3>
                    <ul className="list-disc list-inside text-xs space-y-1">
                      {notes.keyConcepts.map((k, i) => <li key={i}>{k}</li>)}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-1.5">
                    <h3 className="font-display text-sm font-bold">Quick Revision</h3>
                    <ul className="list-disc list-inside text-xs space-y-1">
                      {notes.revisionPoints.map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="saas-card p-12 text-center text-[#20243A]/60 dark:text-white/60 space-y-2">
              <NotebookPen className="mx-auto h-9 w-9 text-[#6655E8]" />
              <p className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Ready to Build Your Notes
              </p>
              <p className="text-sm">Paste a chapter or upload study material to generate organized revision notes.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
