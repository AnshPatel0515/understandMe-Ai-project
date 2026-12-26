import { useEffect, useState } from 'react';
import { AlertCircle, FolderPlus, Loader2, Plus, Trash2, Users } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import {
  addWorkspaceNote,
  createWorkspace,
  deleteWorkspace,
  deleteWorkspaceNote,
  listAccessibleWorkspaces,
  listWorkspaceNotes,
  updateWorkspaceDetails,
} from '../lib/db';
import type { WorkspaceDoc, WorkspaceNoteDoc } from '../types';

export function StudyWorkspacePage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceDoc[]>([]);
  const [activeWs, setActiveWs] = useState<WorkspaceDoc | null>(null);
  const [notes, setNotes] = useState<WorkspaceNoteDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState<'note' | 'summary' | 'resource' | 'question'>('note');

  const loadWorkspaces = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const items = await listAccessibleWorkspaces(user.uid, user.email || '');
      setWorkspaces(items);
      if (items.length && !activeWs) setActiveWs(items[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load study workspaces.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setWorkspaces([]);
      setActiveWs(null);
      setNotes([]);
      return;
    }
    void loadWorkspaces();
  }, [user]);

  useEffect(() => {
    if (!activeWs) {
      setNotes([]);
      return;
    }
    listWorkspaceNotes(activeWs.id).then(setNotes).catch(() => setNotes([]));
  }, [activeWs?.id]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newTitle.trim()) return;
    setError('');
    try {
      const created = await createWorkspace({
        ownerId: user.uid,
        ownerEmail: user.email || '',
        title: newTitle.trim(),
        description: newDesc.trim(),
      });
      setWorkspaces((prev) => [created, ...prev]);
      setActiveWs(created);
      setNewTitle('');
      setNewDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace.');
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeWs || activeWs.ownerId !== user.uid) return;
    const clean = inviteEmail.trim().toLowerCase();
    if (!clean.includes('@')) {
      setError('Enter a valid email address to invite.');
      return;
    }
    const nextEmails = Array.from(new Set([...activeWs.memberEmails, clean]));
    try {
      await updateWorkspaceDetails(activeWs.id, {
        ownerId: activeWs.ownerId,
        ownerEmail: activeWs.ownerEmail,
        title: activeWs.title,
        description: activeWs.description,
        memberEmails: nextEmails,
        memberUids: activeWs.memberUids,
        createdAt: activeWs.createdAt,
      });
      const updated = { ...activeWs, memberEmails: nextEmails };
      setActiveWs(updated);
      setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      setInviteEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not invite member.');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeWs || !noteTitle.trim() || !noteContent.trim()) return;
    try {
      const added = await addWorkspaceNote({
        workspaceId: activeWs.id,
        authorId: user.uid,
        authorEmail: user.email || '',
        title: noteTitle.trim(),
        content: noteContent.trim(),
        category: noteCategory,
      });
      setNotes((prev) => [added, ...prev]);
      setNoteTitle('');
      setNoteContent('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save shared note.');
    }
  };

  if (!user) {
    return (
      <div className="pb-20">
        <PageHeader
          eyebrow="SHARED STUDY WORKSPACE"
          title="Collaborate on Study Notes Safely"
          subtitle="Create private study rooms, invite classmates by email, and share notes and revision resources with strict access control."
        />
        <div className="page-container mt-12 max-w-md text-center">
          <div className="saas-card p-8 space-y-4">
            <Users className="mx-auto h-10 w-10 text-[#6655E8]" />
            <h2 className="font-display text-xl font-bold">Sign in to access workspaces</h2>
            <p className="text-sm text-[#20243A]/70 dark:text-white/70">
              Shared workspaces are strictly private to the workspace owner and invited verified members.
            </p>
            <button type="button" onClick={() => onOpenAuth?.('signin')} className="btn-primary">
              Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="SHARED STUDY WORKSPACE"
        title="Shared Study Workspaces"
        subtitle="Create private spaces for classmates or teams, invite verified members by email, and organize shared notes."
      />

      <div className="page-container mt-8 space-y-5">
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-5">
            <form onSubmit={handleCreateWorkspace} className="saas-card p-5 space-y-3">
              <h2 className="font-display text-sm font-bold inline-flex items-center gap-1.5">
                <FolderPlus className="h-4 w-4 text-[#6655E8]" />
                Create Workspace
              </h2>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Workspace name (e.g., Physics Finals)"
                className="form-field"
                required
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="form-field"
              />
              <button type="submit" className="btn-primary w-full !py-2 !text-sm">
                Create Workspace
              </button>
            </form>

            <div className="saas-card p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8] px-1">
                Your Workspaces
              </p>
              {loading ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#6655E8]" />
                </div>
              ) : workspaces.length === 0 ? (
                <p className="text-xs text-[#20243A]/60 dark:text-white/60 px-1 py-3">
                  No workspaces yet. Create one above to get started.
                </p>
              ) : (
                workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    onClick={() => setActiveWs(ws)}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 cursor-pointer transition-colors ${
                      activeWs?.id === ws.id
                        ? 'bg-[#6655E8]/12 text-[#6655E8] font-semibold'
                        : 'hover:bg-[#F7F8FC] dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm truncate">{ws.title}</p>
                      <p className="text-[11px] opacity-65">
                        {ws.memberEmails.length} member(s) · {ws.ownerId === user.uid ? 'Owner' : 'Member'}
                      </p>
                    </div>
                    {ws.ownerId === user.uid && (
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await deleteWorkspace(ws.id);
                          const rest = workspaces.filter((w) => w.id !== ws.id);
                          setWorkspaces(rest);
                          if (activeWs?.id === ws.id) setActiveWs(rest[0] ?? null);
                        }}
                        className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-500"
                        aria-label="Delete workspace"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            {activeWs ? (
              <>
                <div className="saas-card p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold">{activeWs.title}</h2>
                    {activeWs.description && (
                      <p className="text-sm text-[#20243A]/70 dark:text-white/70 mt-1">{activeWs.description}</p>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">
                      Members ({activeWs.memberEmails.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {activeWs.memberEmails.map((em) => (
                        <span
                          key={em}
                          className="rounded-lg bg-white dark:bg-[#202235] border border-[#20243A]/10 dark:border-white/10 px-2.5 py-1 text-xs"
                        >
                          {em}
                        </span>
                      ))}
                    </div>

                    {activeWs.ownerId === user.uid && (
                      <form onSubmit={handleInviteMember} className="flex gap-2 pt-1">
                        <input
                          type="email"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="Invite verified member by email…"
                          className="form-field flex-1 !py-1.5 !text-xs"
                        />
                        <button type="submit" className="btn-secondary !py-1.5 !px-3 !text-xs">
                          Invite
                        </button>
                      </form>
                    )}
                  </div>
                </div>

                <form onSubmit={handleAddNote} className="saas-card p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold inline-flex items-center gap-1.5">
                    <Plus className="h-4 w-4 text-[#6655E8]" />
                    Share a Note or Resource
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Note title"
                      className="form-field sm:col-span-2"
                      required
                    />
                    <select
                      value={noteCategory}
                      onChange={(e) => setNoteCategory(e.target.value as typeof noteCategory)}
                      className="form-field"
                    >
                      <option value="note">Study Note</option>
                      <option value="summary">Summary</option>
                      <option value="resource">Resource Link</option>
                      <option value="question">Question</option>
                    </select>
                  </div>
                  <textarea
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    rows={3}
                    placeholder="Write shared notes, formulas, or discussion questions…"
                    className="form-field resize-y"
                    required
                  />
                  <button type="submit" className="btn-primary !py-2 !px-4 !text-sm">
                    Post to Workspace
                  </button>
                </form>

                <div className="space-y-3">
                  {notes.length === 0 ? (
                    <div className="saas-card p-8 text-center text-sm text-[#20243A]/60 dark:text-white/60">
                      No shared notes yet in this workspace.
                    </div>
                  ) : (
                    notes.map((n) => (
                      <div key={n.id} className="saas-card p-5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6655E8]">
                              {n.category} · {n.authorEmail}
                            </span>
                            <h4 className="font-display text-base font-bold mt-0.5">{n.title}</h4>
                          </div>
                          {(n.authorId === user.uid || activeWs.ownerId === user.uid) && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteWorkspaceNote(activeWs.id, n.id);
                                setNotes((prev) => prev.filter((x) => x.id !== n.id));
                              }}
                              className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-500"
                              aria-label="Delete note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-sm whitespace-pre-wrap leading-relaxed text-[#20243A]/82 dark:text-white/82">
                          {n.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="saas-card p-12 text-center text-[#20243A]/60 dark:text-white/60 space-y-2">
                <Users className="mx-auto h-9 w-9 text-[#6655E8]" />
                <p className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Select or create a study workspace
                </p>
                <p className="text-sm">Collaborate privately with classmates using email-verified invites.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
