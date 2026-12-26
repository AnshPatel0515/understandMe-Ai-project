import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  Download,
  FileText,
  FileType,
  Loader2,
} from 'lucide-react';
import {
  exportDocToPlainText,
  exportToDocx,
  exportToPdf,
  exportToTxt,
  type ExportDocument,
} from '../lib/exportUtils';
import { ListenToAnswer } from './ListenToAnswer';

interface ResultActionsBarProps {
  exportDoc: ExportDocument;
  language?: string;
  listenText?: string;
  onSaveHistory?: () => Promise<void> | void;
  isSaved?: boolean;
  saving?: boolean;
  canSave?: boolean;
  onRequireSignIn?: () => void;
  children?: React.ReactNode;
}

export function ResultActionsBar({
  exportDoc,
  language = 'English',
  listenText,
  onSaveHistory,
  isSaved = false,
  saving = false,
  canSave = true,
  onRequireSignIn,
  children,
}: ResultActionsBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'docx' | 'txt' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }
  }, [menuOpen]);

  const audioText = listenText ?? exportDocToPlainText(exportDoc);

  const handleExport = async (format: 'pdf' | 'docx' | 'txt') => {
    setExportError(null);
    setExporting(format);
    setMenuOpen(false);
    try {
      if (format === 'txt') {
        exportToTxt(exportDoc);
      } else if (format === 'pdf') {
        exportToPdf(exportDoc);
      } else {
        await exportToDocx(exportDoc);
      }
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Could not export this file right now.',
      );
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ListenToAnswer text={audioText} language={language} />

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          disabled={exporting !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E9F1] bg-white px-3 py-1.5 text-xs font-semibold text-[#20243A] hover:border-[#6655E8]/40 hover:bg-[#F7F8FC] dark:border-[#2D3048] dark:bg-[#202235] dark:text-white dark:hover:bg-[#272A40] transition-colors disabled:opacity-60 cursor-pointer"
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6655E8]" />
          ) : (
            <Download className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
          )}
          <span>{exporting ? `Exporting ${exporting.toUpperCase()}…` : 'Export'}</span>
          <ChevronDown className="h-3.5 w-3.5 text-[#6B7280]" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 z-30 mt-1.5 w-48 overflow-hidden rounded-xl border border-[#E8E9F1] bg-white py-1 shadow-xl dark:border-[#2D3048] dark:bg-[#202235]">
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-[#E2E4F0] dark:hover:bg-[#272A40] cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#DC4545]" />
              <span>Export PDF (.pdf)</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('docx')}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-[#E2E4F0] dark:hover:bg-[#272A40] cursor-pointer"
            >
              <FileType className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
              <span>Export Word (.docx)</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('txt')}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-[#E2E4F0] dark:hover:bg-[#272A40] cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#6B7280]" />
              <span>Export Text (.txt)</span>
            </button>
          </div>
        )}
      </div>

      {onSaveHistory && (
        <button
          type="button"
          onClick={() => {
            if (!canSave && onRequireSignIn) {
              onRequireSignIn();
              return;
            }
            void onSaveHistory();
          }}
          disabled={saving || isSaved}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isSaved
              ? 'border-[#16A37A]/35 bg-[#16A37A]/10 text-[#0F7B5B] dark:text-[#6EE7B7]'
              : 'border-[#E8E9F1] bg-white text-[#20243A] hover:border-[#6655E8]/40 hover:bg-[#F7F8FC] dark:border-[#2D3048] dark:bg-[#202235] dark:text-white dark:hover:bg-[#272A40]'
          } disabled:opacity-80`}
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6655E8]" />
          ) : isSaved ? (
            <Check className="h-3.5 w-3.5 text-[#16A37A]" />
          ) : (
            <Bookmark className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
          )}
          <span>{isSaved ? 'Saved' : saving ? 'Saving…' : 'Save'}</span>
        </button>
      )}

      {children}

      {exportError && (
        <span className="text-xs font-medium text-[#DC4545]">{exportError}</span>
      )}
    </div>
  );
}
