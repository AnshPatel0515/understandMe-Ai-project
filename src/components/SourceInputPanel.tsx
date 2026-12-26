import { useState, type DragEvent } from 'react';
import { FileText, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { ALLOWED_EXTENSIONS, FIELD_LIMITS, formatBytes } from '../lib/constants';
import { validateToolFile } from '../lib/toolsApi';

interface SourceInputPanelProps {
  mode: 'file' | 'text';
  onModeChange: (m: 'file' | 'text') => void;
  file: File | null;
  onFileChange: (f: File | null) => void;
  text: string;
  onTextChange: (t: string) => void;
  fileLabel?: string;
  textPlaceholder?: string;
  onError?: (msg: string) => void;
}

export function SourceInputPanel({
  mode,
  onModeChange,
  file,
  onFileChange,
  text,
  onTextChange,
  fileLabel = 'Drop a file here to get started',
  textPlaceholder = 'Paste your text content here…',
  onError,
}: SourceInputPanelProps) {
  const [dragActive, setDragActive] = useState(false);

  const acceptFile = (next: File | undefined) => {
    if (!next) return;
    const err = validateToolFile(next);
    if (err) {
      onError?.(err);
      return;
    }
    onError?.('');
    onFileChange(next);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    acceptFile(e.dataTransfer.files?.[0]);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-1 dark:border-[#2D3048] dark:bg-[#151622]">
        <button
          type="button"
          onClick={() => onModeChange('file')}
          className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'file'
              ? 'bg-white text-[#20243A] shadow-xs dark:bg-[#202235] dark:text-white'
              : 'text-[#6B7280] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:text-white'
          }`}
        >
          Upload File
        </button>
        <button
          type="button"
          onClick={() => onModeChange('text')}
          className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'text'
              ? 'bg-white text-[#20243A] shadow-xs dark:bg-[#202235] dark:text-white'
              : 'text-[#6B7280] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:text-white'
          }`}
        >
          Paste Text
        </button>
      </div>

      {mode === 'file' ? (
        !file ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`rounded-2xl border border-dashed p-5 sm:p-8 text-center transition-colors ${
              dragActive
                ? 'border-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/15'
                : 'border-[#D6D9E8] bg-[#F7F8FC] hover:border-[#6655E8]/50 dark:border-[#3B3F5C] dark:bg-[#151622]'
            }`}
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-[#E8E9F1] text-[#6655E8] shadow-xs dark:bg-[#202235] dark:border-[#2D3048] dark:text-[#A599FA]">
              <Upload className="h-5 w-5" />
            </div>
            <p className="mt-3.5 font-display text-sm font-bold text-[#20243A] dark:text-white">
              {fileLabel}
            </p>
            <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
              PDF, DOCX, TXT, JPG, PNG, WEBP · Max 12 MB
            </p>
            <label className="btn-secondary mt-4 w-full sm:w-auto !min-h-[44px] !py-2.5 !px-4 !text-xs cursor-pointer">
              Choose File
              <input
                type="file"
                accept={ALLOWED_EXTENSIONS.join(',')}
                className="sr-only"
                onChange={(e) => acceptFile(e.target.files?.[0])}
              />
            </label>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 sm:p-4 dark:border-[#2D3048] dark:bg-[#151622]">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#A599FA]">
                {file.type.startsWith('image/') ? (
                  <ImageIcon className="h-4 w-4" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-semibold text-[#20243A] dark:text-white">
                  {file.name}
                </p>
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8] tabular-nums">
                  {formatBytes(file.size)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onFileChange(null)}
              aria-label="Remove file"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#DC4545] hover:bg-[#DC4545]/10 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )
      ) : (
        <textarea
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          rows={7}
          maxLength={FIELD_LIMITS.PASTED_TEXT_MAX}
          placeholder={textPlaceholder}
          className="form-field leading-relaxed"
        />
      )}
    </div>
  );
}
