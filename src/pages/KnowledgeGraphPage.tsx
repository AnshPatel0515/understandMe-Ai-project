import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  Network,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { LANGUAGES } from '../lib/constants';
import { requestKnowledgeGraph, type KnowledgeGraphResult } from '../lib/toolsApi';

const GROUP_COLORS: Record<string, string> = {
  core: '#6655E8',
  concept: '#0EA5E9',
  process: '#10B981',
  example: '#F59E0B',
  outcome: '#EC4899',
};

export function KnowledgeGraphPage(_props: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState('English');
  const [maxNodes, setMaxNodes] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [graph, setGraph] = useState<KnowledgeGraphResult | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      setError('Please enter a topic or paste study material.');
      return;
    }
    setLoading(true);
    setError('');
    setSelectedId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    try {
      const result = await requestKnowledgeGraph({
        topicOrText: topic.trim(),
        targetLanguage: language,
        maxNodes,
      });
      setGraph(result);
      if (result.nodes[0]) setSelectedId(result.nodes[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build knowledge graph.');
    } finally {
      setLoading(false);
    }
  };

  const positions = useMemo(() => {
    if (!graph) return new Map<string, { x: number; y: number }>();
    const map = new Map<string, { x: number; y: number }>();
    const cx = 460;
    const cy = 280;
    const core = graph.nodes.find((n) => n.group === 'core') ?? graph.nodes[0];
    const others = graph.nodes.filter((n) => n.id !== core?.id);
    if (core) map.set(core.id, { x: cx, y: cy });
    const radiusX = 310;
    const radiusY = 195;
    others.forEach((node, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(others.length, 1) - Math.PI / 2;
      map.set(node.id, {
        x: cx + Math.cos(angle) * radiusX,
        y: cy + Math.sin(angle) * radiusY,
      });
    });
    return map;
  }, [graph]);

  const selectedNode = graph?.nodes.find((n) => n.id === selectedId) ?? null;

  const exportSvg = () => {
    if (!svgRef.current || !graph) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(svgRef.current);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${graph.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-graph.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    if (!graph) return;
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${graph.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-graph.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="KNOWLEDGE GRAPH"
        title="Explore Connected Concepts Visually"
        subtitle="Turn any topic or document into an interactive concept map. Pan, zoom, inspect relationships, and export SVG or JSON."
      />

      <div className="page-container mt-8 space-y-6">
        <form onSubmit={handleGenerate} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Topic or Study Text</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Photosynthesis, Supply Chain Management, Indian Constitution"
                className="form-field"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Max Concepts</label>
              <select value={maxNodes} onChange={(e) => setMaxNodes(Number(e.target.value))} className="form-field">
                <option value={8}>8 Concepts</option>
                <option value={10}>10 Concepts</option>
                <option value={12}>12 Concepts</option>
                <option value={15}>15 Concepts</option>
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
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Network className="h-4 w-4" />}
            {loading ? 'Mapping Concepts…' : 'Generate Knowledge Graph'}
          </button>
        </form>

        {graph && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8 saas-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold">{graph.topic}</h2>
                  <p className="text-xs text-[#20243A]/62 dark:text-white/62">{graph.summary}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                    className="btn-secondary !p-2"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                    className="btn-secondary !p-2"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className="btn-secondary !p-2"
                    aria-label="Reset view"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={exportSvg} className="btn-secondary !py-1.5 !px-3 !text-xs inline-flex items-center gap-1">
                    <Download className="h-3.5 w-3.5" />
                    SVG
                  </button>
                  <button type="button" onClick={exportJson} className="btn-secondary !py-1.5 !px-3 !text-xs inline-flex items-center gap-1">
                    <Download className="h-3.5 w-3.5" />
                    JSON
                  </button>
                </div>
              </div>

              <div
                className="relative overflow-hidden rounded-2xl border border-[#20243A]/10 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#0D1127] cursor-grab active:cursor-grabbing select-none"
                onMouseDown={(e) => {
                  dragRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
                }}
                onMouseMove={(e) => {
                  if (!dragRef.current) return;
                  setPan({ x: e.clientX - dragRef.current.x, y: e.clientY - dragRef.current.y });
                }}
                onMouseUp={() => {
                  dragRef.current = null;
                }}
                onMouseLeave={() => {
                  dragRef.current = null;
                }}
              >
                <svg
                  ref={svgRef}
                  viewBox="0 0 920 560"
                  className="w-full h-[460px] block"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                    {graph.edges.map((edge, idx) => {
                      const a = positions.get(edge.source);
                      const b = positions.get(edge.target);
                      if (!a || !b) return null;
                      const mx = (a.x + b.x) / 2;
                      const my = (a.y + b.y) / 2;
                      return (
                        <g key={idx}>
                          <line
                            x1={a.x}
                            y1={a.y}
                            x2={b.x}
                            y2={b.y}
                            stroke="#6655E8"
                            strokeOpacity={0.35}
                            strokeWidth={2}
                          />
                          <text
                            x={mx}
                            y={my - 4}
                            textAnchor="middle"
                            fontSize={10}
                            fill="#64748B"
                            fontWeight={600}
                          >
                            {edge.label.slice(0, 22)}
                          </text>
                        </g>
                      );
                    })}

                    {graph.nodes.map((node) => {
                      const pos = positions.get(node.id);
                      if (!pos) return null;
                      const color = GROUP_COLORS[node.group] || '#6655E8';
                      const active = selectedId === node.id;
                      return (
                        <g
                          key={node.id}
                          transform={`translate(${pos.x}, ${pos.y})`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(node.id);
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={-68}
                            y={-24}
                            width={136}
                            height={48}
                            rx={12}
                            fill={active ? color : '#FFFFFF'}
                            stroke={color}
                            strokeWidth={active ? 3 : 2}
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize={12}
                            fontWeight={700}
                            fill={active ? '#FFFFFF' : '#20243A'}
                          >
                            {node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>
            </div>

            <div className="lg:col-span-4 saas-card p-5 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">Concept Details</p>
              {selectedNode ? (
                <div className="space-y-3">
                  <div>
                    <span
                      className="inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase text-white"
                      style={{ backgroundColor: GROUP_COLORS[selectedNode.group] || '#6655E8' }}
                    >
                      {selectedNode.group}
                    </span>
                    <h3 className="font-display text-xl font-bold mt-2">{selectedNode.label}</h3>
                  </div>
                  <p className="text-sm leading-relaxed text-[#20243A]/80 dark:text-white/80">
                    {selectedNode.description}
                  </p>
                  <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6655E8]">Key Fact</p>
                    <p className="text-sm mt-1">{selectedNode.keyFact}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#20243A]/60 dark:text-white/60">
                  Click any node in the graph to inspect its explanation and key fact.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
