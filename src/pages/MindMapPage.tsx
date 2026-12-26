import { useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { mindMapToExportDoc } from '../lib/exportUtils';
import { buildSourcePayload, requestMindMap, type MindMapData } from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';

export function MindMapPage() {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mapData, setMapData] = useState<MindMapData | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const exportDoc = useMemo(
    () => (mapData ? mindMapToExportDoc(mapData, targetLanguage) : null),
    [mapData, targetLanguage],
  );

  const persistMindMap = async (res: MindMapData) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'mindmap',
        toolLabel: 'Mind Map Generator',
        title: res.centralTopic,
        summary: res.summary,
        language: targetLanguage,
        data: res,
      });
      setSavedHistory(true);
    } catch {
      // Optional history save
    }
  };

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handleGenerate = async () => {
    if (loading) return;
    setError('');
    setSavedHistory(false);
    setLoading(true);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Mind Map Source',
      });
      const res = await requestMindMap({ source, targetLanguage });
      setMapData(res);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      if (user) void persistMindMap(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate mind map.');
    } finally {
      setLoading(false);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.ox + (e.clientX - dragRef.current.sx),
      y: dragRef.current.oy + (e.clientY - dragRef.current.sy),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleExportSvg = () => {
    if (!svgRef.current || !mapData) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = mapData.centralTopic.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'mindmap';
    a.download = `${safeName}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Compute radial SVG layout coordinates
  const width = 1040;
  const height = 640;
  const cx = width / 2;
  const cy = height / 2;
  const branchColors = ['#6655E8', '#0EA5E9', '#6366F1', '#14B8A6', '#8B5CF6', '#3B82F6'];

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Mind Map"
        title="See big ideas visually at a glance."
        subtitle="Convert documents or notes into an interactive mind map. Zoom, pan across branches, and export your map as an SVG file."
      />

      <section className="page-container py-10 lg:py-14 space-y-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 saas-card p-6 sm:p-8">
            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload notes, PDF, DOCX, or image"
              onError={setError}
            />
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="form-field"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div
                role="alert"
                className="flex flex-col gap-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/50 p-3.5 text-xs text-red-700 dark:text-red-300"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading}
                  className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
                >
                  Retry
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="btn-primary w-full !py-3.5"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building mind map…
                </>
              ) : (
                <>
                  <Network className="h-4 w-4" />
                  Create Mind Map
                </>
              )}
            </button>
          </div>
        </div>

        {mapData && exportDoc && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
                  {mapData.centralTopic}
                </h2>
                <p className="mt-1 text-sm text-[#20243A]/66 dark:text-white/66">{mapData.summary}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                  aria-label="Zoom out"
                  className="btn-secondary !p-2.5"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[48px] text-center font-mono text-xs font-semibold tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                  aria-label="Zoom in"
                  className="btn-secondary !p-2.5"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  aria-label="Reset view"
                  className="btn-secondary !p-2.5"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="btn-primary !py-2 !px-4 !text-xs !rounded-xl"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export SVG
                </button>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={user ? () => persistMindMap(mapData) : undefined}
                  isSaved={savedHistory}
                />
              </div>
            </div>

            <SmartSuggestions
              suggestions={[
                `How do these branches connect to "${mapData.centralTopic}"?`,
                `Turn this mind map into a simple study summary`,
                `Which branch should I learn first?`,
              ]}
              chatContext={{
                title: mapData.centralTopic,
                summary: mapData.summary,
                explanation: mapData.branches
                  .map((b) => `${b.title}: ${b.children.join(', ')}`)
                  .join('\n'),
              }}
            />

            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="saas-card overflow-hidden bg-[#F7F8FC] dark:bg-[#0D1024] cursor-grab active:cursor-grabbing select-none"
              style={{ height: '540px' }}
            >
              <svg
                ref={svgRef}
                xmlns="http://www.w3.org/2000/svg"
                viewBox={`0 0 ${width} ${height}`}
                className="h-full w-full"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                <rect width={width} height={height} fill="#F7F8FC" />
                {mapData.branches.map((branch, idx) => {
                  const total = mapData.branches.length;
                  const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
                  const bx = cx + Math.cos(angle) * 245;
                  const by = cy + Math.sin(angle) * 165;
                  const color = branchColors[idx % branchColors.length];
                  return (
                    <g key={idx}>
                      <line
                        x1={cx}
                        y1={cy}
                        x2={bx}
                        y2={by}
                        stroke={color}
                        strokeWidth="2.5"
                        strokeOpacity="0.55"
                      />
                      {branch.children.map((child, cIdx) => {
                        const offset = (cIdx - (branch.children.length - 1) / 2) * 38;
                        const dirX = Math.cos(angle) >= 0 ? 1 : -1;
                        const tx = bx + dirX * 150;
                        const ty = by + offset;
                        return (
                          <g key={cIdx}>
                            <line
                              x1={bx}
                              y1={by}
                              x2={tx}
                              y2={ty}
                              stroke={color}
                              strokeWidth="1.5"
                              strokeOpacity="0.35"
                            />
                            <circle cx={tx} cy={ty} r="4" fill={color} />
                            <text
                              x={tx + dirX * 10}
                              y={ty + 4}
                              textAnchor={dirX > 0 ? 'start' : 'end'}
                              fontSize="11.5"
                              fontFamily="Arial, sans-serif"
                              fill="#2A2D45"
                            >
                              {child.slice(0, 32)}
                            </text>
                          </g>
                        );
                      })}
                      <rect
                        x={bx - 82}
                        y={by - 20}
                        width="164"
                        height="40"
                        rx="12"
                        fill="#FFFFFF"
                        stroke={color}
                        strokeWidth="2"
                      />
                      <text
                        x={bx}
                        y={by + 4}
                        textAnchor="middle"
                        fontSize="12.5"
                        fontWeight="bold"
                        fontFamily="Arial, sans-serif"
                        fill="#20243A"
                      >
                        {branch.title.slice(0, 22)}
                      </text>
                    </g>
                  );
                })}
                <rect
                  x={cx - 102}
                  y={cy - 30}
                  width="204"
                  height="60"
                  rx="18"
                  fill="#20243A"
                />
                <text
                  x={cx}
                  y={cy + 5}
                  textAnchor="middle"
                  fontSize="14.5"
                  fontWeight="bold"
                  fontFamily="Arial, sans-serif"
                  fill="#FFFFFF"
                >
                  {mapData.centralTopic.slice(0, 26)}
                </text>
              </svg>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {mapData.branches.map((b, i) => (
                <div key={i} className="saas-card p-5 space-y-2">
                  <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    {b.title}
                  </h3>
                  <p className="text-xs text-[#20243A]/62 dark:text-white/62">{b.note}</p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#20243A]/80 dark:text-white/80">
                    {b.children.map((c, j) => (
                      <li key={j}>{c}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
