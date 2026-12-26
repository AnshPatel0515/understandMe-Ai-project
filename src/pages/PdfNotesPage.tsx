import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileText,
  Highlighter,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import {
  deletePdfNote,
  listPdfNotes,
  saveHistoryItem,
  savePdfNote,
  updatePdfNote,
} from '../lib/db';
import type { PdfNoteAnnotationDoc } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

type HighlightColor = 'yellow' | 'purple' | 'blue' | 'green';

const COLOR_STYLES: Record<HighlightColor, { chip: string; bg: string; border: string; label: string }> = {
  yellow: {
    chip: 'bg-amber-300',
    bg: 'bg-amber-50 dark:bg-amber-950/30',
    border: 'border-amber-300 dark:border-amber-700/60',
    label: 'Yellow',
  },
  purple: {
    chip: 'bg-[#6655E8]',
    bg: 'bg-[#F0EEFE]/60 dark:bg-[#6655E8]/18',
    border: 'border-[#6655E8]/40',
    label: 'Purple',
  },
  blue: {
    chip: 'bg-sky-400',
    bg: 'bg-sky-50 dark:bg-sky-950/30',
    border: 'border-sky-300 dark:border-sky-700/60',
    label: 'Blue',
  },
  green: {
    chip: 'bg-emerald-400',
    bg: 'bg-emerald-50 dark:bg-emerald-950/30',
    border: 'border-emerald-300 dark:border-emerald-700/60',
    label: 'Green',
  },
};

export function PdfNotesPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [documentName, setDocumentName] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [pageText, setPageText] = useState('');
  const [rendering, setRendering] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [manualZoom, setManualZoom] = useState<number>(1);
  const [fitMode, setFitMode] = useState<boolean>(true);

  const [selectedText, setSelectedText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [color, setColor] = useState<HighlightColor>('yellow');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [notes, setNotes] = useState<PdfNoteAnnotationDoc[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [filterDoc, setFilterDoc] = useState('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editColor, setEditColor] = useState<HighlightColor>('yellow');

  const loadNotes = useCallback(async () => {
    if (!user) {
      setNotes([]);
      return;
    }
    setLoadingNotes(true);
    try {
      const list = await listPdfNotes(user.uid);
      setNotes(list);
    } catch {
      // non-blocking
    } finally {
      setLoadingNotes(false);
    }
  }, [user]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const renderPage = useCallback(
    async (doc: pdfjsLib.PDFDocumentProxy, num: number, scaleValue: number, useFit: boolean) => {
      setRendering(true);
      setError('');
      try {
        const page = await doc.getPage(num);
        const baseViewport = page.getViewport({ scale: 1 });
        let effectiveScale = scaleValue;
        if (useFit) {
          const containerWidth = viewerRef.current?.clientWidth
            ? Math.max(240, viewerRef.current.clientWidth - 16)
            : Math.min(720, Math.max(280, window.innerWidth - 64));
          effectiveScale = Math.min(1.6, Math.max(0.5, containerWidth / baseViewport.width));
          setZoom(Number(effectiveScale.toFixed(2)));
        } else {
          setZoom(Number(effectiveScale.toFixed(2)));
        }
        const viewport = page.getViewport({ scale: effectiveScale });
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          }
        }
        const textContent = await page.getTextContent();
        const extracted = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        setPageText(extracted);
      } catch {
        setError('Could not render this PDF page. Please try another PDF file.');
      } finally {
        setRendering(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (pdfDoc) {
      void renderPage(pdfDoc, pageNumber, manualZoom, fitMode);
    }
  }, [pdfDoc, pageNumber, fitMode, manualZoom, renderPage]);

  const handleUploadPdf = async (file?: File) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setError('Please upload a valid PDF document.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('PDF file is larger than 15 MB. Please choose a smaller PDF.');
      return;
    }
    setError('');
    try {
      const arrayBuffer = await file.arrayBuffer();
      const loaded = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      setPdfDoc(loaded);
      setDocumentName(file.name);
      setNumPages(loaded.numPages);
      setPageNumber(1);
      setFitMode(true);
      setFilterDoc(file.name);
    } catch {
      setError('Unable to open this PDF. It may be encrypted or corrupted.');
    }
  };

  const handleCaptureSelection = () => {
    const sel = window.getSelection()?.toString().trim() || '';
    if (!sel) {
      setError('Select some text in the page text box first, then click Capture Highlight.');
      return;
    }
    setError('');
    setSelectedText(sel.slice(0, 1800));
  };

  const handleSaveAnnotation = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!selectedText.trim() && !noteText.trim()) {
      setError('Add a highlight excerpt or personal note before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await savePdfNote({
        ownerId: user.uid,
        documentName: documentName.trim() || 'Manual Study Notes.pdf',
        pageNumber,
        selectedText: selectedText.trim(),
        noteText: noteText.trim(),
        color,
      });
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'pdf-notes',
        toolLabel: 'PDF Notes',
        title: `${saved.documentName} (p.${saved.pageNumber})`,
        summary: saved.noteText || saved.selectedText.slice(0, 200),
        language: 'English',
        data: saved,
      }).catch(() => {});
      setSelectedText('');
      setNoteText('');
      setNotes((prev) => [saved, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save highlight & note.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateNote = async (id: string) => {
    if (!user) return;
    try {
      await updatePdfNote(user.uid, id, { noteText: editDraft, color: editColor });
      setNotes((prev) =>
        prev.map((n) => (n.id === id ? { ...n, noteText: editDraft, color: editColor } : n)),
      );
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update note.');
    }
  };

  const handleDeleteNote = async (id: string) => {
    if (!user) return;
    try {
      await deletePdfNote(user.uid, id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete note.');
    }
  };

  const docNames = Array.from(new Set(notes.map((n) => n.documentName)));
  const visibleNotes =
    filterDoc === 'all' ? notes : notes.filter((n) => n.documentName === filterDoc);

  return (
    <div>
      <PageHeader
        eyebrow="MANAGE · HIGHLIGHT & ANNOTATE"
        title="PDF Highlight & Notes"
        subtitle="Open any PDF, highlight important passages by color, attach personal notes to specific pages, and reopen or edit your saved annotations anytime."
      />

      <div className="page-container py-7 sm:py-14 space-y-6 sm:space-y-8">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* PDF Viewer Column */}
          <div className="lg:col-span-7 space-y-5 min-w-0">
            <div className="saas-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-[#6655E8] shrink-0" />
                  <p className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                    {documentName || 'No PDF loaded'}
                  </p>
                </div>
                <label className="btn-secondary !min-h-[40px] !py-2 !px-3.5 !text-xs cursor-pointer shrink-0">
                  <Upload className="h-3.5 w-3.5" />
                  {pdfDoc ? 'Open Another PDF' : 'Upload PDF'}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    onChange={(e) => void handleUploadPdf(e.target.files?.[0])}
                  />
                </label>
              </div>

              {!pdfDoc ? (
                <label className="block rounded-2xl border-2 border-dashed border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC]/70 dark:bg-[#191B2B]/60 p-8 sm:p-12 text-center cursor-pointer hover:border-[#6655E8]/45 transition">
                  <Upload className="mx-auto h-7 w-7 text-[#6655E8]" />
                  <p className="mt-3 font-display text-sm font-bold text-[#20243A] dark:text-white">
                    Choose a PDF file to view and highlight
                  </p>
                  <p className="mt-1 text-xs text-[#20243A]/56 dark:text-white/56">
                    Standard PDFs up to 15 MB. You can also add manual notes on the right.
                  </p>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    onChange={(e) => void handleUploadPdf(e.target.files?.[0])}
                  />
                </label>
              ) : (
                <div className="space-y-3 sm:space-y-4">
                  <div className="flex flex-col gap-2 rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={pageNumber <= 1}
                        onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                        className="btn-secondary !min-h-[40px] !py-1.5 !px-3 !text-xs disabled:opacity-45"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" /> Prev
                      </button>
                      <span className="text-xs font-semibold text-[#20243A] dark:text-white tabular-nums px-1">
                        {pageNumber} / {numPages}
                      </span>
                      <button
                        type="button"
                        disabled={pageNumber >= numPages}
                        onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
                        className="btn-secondary !min-h-[40px] !py-1.5 !px-3 !text-xs disabled:opacity-45"
                      >
                        Next <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-center gap-1 border-t border-[#E8E9F1] dark:border-[#2D3048] pt-2 sm:border-t-0 sm:pt-0">
                      <button
                        type="button"
                        aria-label="Zoom out PDF"
                        onClick={() => {
                          setFitMode(false);
                          setManualZoom(Math.max(0.5, Number((zoom - 0.2).toFixed(2))));
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-white/10 cursor-pointer"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[46px] text-center text-[11px] font-semibold text-[#20243A]/75 dark:text-white/75 tabular-nums">
                        {Math.round(zoom * 100)}%
                      </span>
                      <button
                        type="button"
                        aria-label="Zoom in PDF"
                        onClick={() => {
                          setFitMode(false);
                          setManualZoom(Math.min(2.4, Number((zoom + 0.2).toFixed(2))));
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-white/10 cursor-pointer"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Fit PDF to screen width"
                        title="Fit width"
                        onClick={() => setFitMode(true)}
                        className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                          fitMode
                            ? 'border-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#6655E8] dark:text-[#C4BCFF]'
                            : 'border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] text-[#20243A]/75 dark:text-white/75'
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" /> Fit
                      </button>
                    </div>
                  </div>

                  <div
                    ref={viewerRef}
                    className="relative overflow-auto mobile-scroll-x rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white p-2 max-h-[65dvh] sm:max-h-[580px]"
                  >
                    {rendering && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/75">
                        <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
                      </div>
                    )}
                    <canvas
                      ref={canvasRef}
                      className={`block mx-auto rounded h-auto ${fitMode ? 'max-w-full' : 'max-w-none'}`}
                    />
                  </div>
                  {!fitMode && (
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9EA3B8] sm:hidden">
                      Swipe inside the document frame to pan across zoomed pages.
                    </p>
                  )}

                  <div className="space-y-2 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] p-3.5 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#20243A]/75 dark:text-white/75">
                        Selectable text (Page {pageNumber})
                      </p>
                      <button
                        type="button"
                        onClick={handleCaptureSelection}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#6655E8] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Highlighter className="h-3.5 w-3.5" /> Capture Highlight
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-[#20243A]/82 dark:text-white/82 max-h-40 overflow-y-auto select-text whitespace-pre-wrap">
                      {pageText || 'No embedded text found on this page (it may be a scanned image). Use OCR Scanner or type your quote manually.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Annotation Composer + Saved Notes */}
          <div className="lg:col-span-5 space-y-5">
            <div className="saas-card p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white flex items-center gap-2">
                <Highlighter className="h-4 w-4 text-[#6655E8]" />
                Add Highlight &amp; Note
              </h2>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#20243A]/65 dark:text-white/65 mb-1">
                    Document Name
                  </label>
                  <input
                    type="text"
                    value={documentName}
                    onChange={(e) => setDocumentName(e.target.value)}
                    placeholder="e.g., Physics_Chapter_3.pdf"
                    className="form-field !py-2 !text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#20243A]/65 dark:text-white/65 mb-1">
                    Page #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={pageNumber}
                    onChange={(e) => setPageNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="form-field !py-2 !text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#20243A]/65 dark:text-white/65 mb-1">
                  Highlighted Passage
                </label>
                <textarea
                  rows={2}
                  value={selectedText}
                  onChange={(e) => setSelectedText(e.target.value)}
                  placeholder="Select text from the PDF or paste the quote you want to highlight…"
                  className="form-field !text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#20243A]/65 dark:text-white/65 mb-1">
                  Personal Note
                </label>
                <textarea
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Write your takeaway, question, or reminder…"
                  className="form-field !text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {(Object.keys(COLOR_STYLES) as HighlightColor[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      title={COLOR_STYLES[c].label}
                      aria-label={`Highlight color ${COLOR_STYLES[c].label}`}
                      className={`h-6 w-6 rounded-full ${COLOR_STYLES[c].chip} transition cursor-pointer ${
                        color === c ? 'ring-2 ring-offset-2 ring-[#20243A] dark:ring-white' : 'opacity-70'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveAnnotation()}
                  disabled={saving}
                  className="btn-primary !py-2 !px-4 !text-xs disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  {user ? 'Save Note' : 'Sign In to Save'}
                </button>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Saved Notes List */}
            <div className="saas-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                  Saved Highlights &amp; Notes ({visibleNotes.length})
                </h3>
                {docNames.length > 1 && (
                  <select
                    value={filterDoc}
                    onChange={(e) => setFilterDoc(e.target.value)}
                    className="rounded-lg border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#191B2B] px-2 py-1 text-[11px]"
                  >
                    <option value="all">All documents</option>
                    {docNames.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {!user ? (
                <p className="text-xs text-[#20243A]/60 dark:text-white/60">
                  Sign in to save, reopen, edit, and delete your PDF highlights across devices.
                </p>
              ) : loadingNotes ? (
                <div className="flex items-center gap-2 text-xs text-[#20243A]/60">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6655E8]" /> Loading notes…
                </div>
              ) : visibleNotes.length === 0 ? (
                <p className="text-xs text-[#20243A]/60 dark:text-white/60">
                  No saved annotations yet for this view.
                </p>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {visibleNotes.map((n) => {
                    const style = COLOR_STYLES[n.color] || COLOR_STYLES.yellow;
                    const isEditing = editingId === n.id;
                    return (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-3.5 text-xs space-y-2 ${style.bg} ${style.border}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#20243A] dark:text-white truncate">
                            {n.documentName} · p.{n.pageNumber}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(n.id);
                                setEditDraft(n.noteText);
                                setEditColor(n.color);
                              }}
                              aria-label="Edit note"
                              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteNote(n.id)}
                              aria-label="Delete note"
                              className="p-1 rounded text-red-600 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {n.selectedText && (
                          <blockquote className="border-l-2 border-current/40 pl-2.5 italic opacity-85">
                            &ldquo;{n.selectedText}&rdquo;
                          </blockquote>
                        )}

                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="form-field !text-xs !py-1.5"
                            />
                            <div className="flex items-center justify-between">
                              <div className="flex gap-1.5">
                                {(Object.keys(COLOR_STYLES) as HighlightColor[]).map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() => setEditColor(c)}
                                    className={`h-4 w-4 rounded-full ${COLOR_STYLES[c].chip} ${
                                      editColor === c ? 'ring-2 ring-[#20243A]' : 'opacity-65'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="text-[11px] font-semibold opacity-70 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateNote(n.id)}
                                  className="rounded-lg bg-[#20243A] text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          n.noteText && <p className="leading-relaxed">{n.noteText}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
