import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  Move,
  Network,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BackendFlowOption, EdgeId, EdgeKind, FlowStep, NodeId } from '../data/backendFlows';

interface TopologyDiagramProps {
  flow: BackendFlowOption;
  currentStepIndex: number;
  selectedNodeId: NodeId | null;
  onSelectNode: (nodeId: NodeId) => void;
  onJumpToStep: (idx: number) => void;
  executionStatus: 'idle' | 'running' | 'success' | 'error';
  darkMode: boolean;
  showSidebar: boolean;
  onOpenSidebar: () => void;
  showOverview: boolean;
  onOpenOverview: () => void;
  showPacketStream: boolean;
  onOpenPacketStream: () => void;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
}

const W = 920;
const H = 430;

// Map each logical NodeId to one of the 6 Isometric Blueprint stations on the canvas
type IsoStationId = 'client' | 'gateway' | 'core' | 'intermodule' | 'postgres' | 'asyncCloud';

const NODE_TO_STATION: Record<NodeId, IsoStationId> = {
  frontend: 'client',
  gateway: 'gateway',
  security: 'gateway',
  controller: 'core',
  service: 'core',
  repository: 'core',
  intermodule: 'intermodule',
  postgres: 'postgres',
  redis: 'asyncCloud',
  kafka: 'asyncCloud',
};

const STATION_TO_DEFAULT_NODE: Record<IsoStationId, NodeId> = {
  client: 'frontend',
  gateway: 'gateway',
  core: 'controller',
  intermodule: 'intermodule',
  postgres: 'postgres',
  asyncCloud: 'kafka',
};

const EDGE_PATHS: Record<EdgeId, { d: string; kind: EdgeKind }> = {
  'req-edge': { d: 'M 215 275 L 365 215', kind: 'http' },
  'edge-sec': { d: 'M 365 215 L 430 188 L 405 225', kind: 'internal' },
  'sec-redis': { d: 'M 438 228 L 620 295', kind: 'async' },
  'sec-ctrl': { d: 'M 435 190 L 555 125', kind: 'internal' },
  'ctrl-svc': { d: 'M 555 125 L 590 108 L 575 135', kind: 'internal' },
  'svc-mod': { d: 'M 615 110 L 705 130', kind: 'internal' },
  'mod-repo': { d: 'M 705 130 L 620 120', kind: 'internal' },
  'svc-repo': { d: 'M 580 138 L 605 128', kind: 'internal' },
  'repo-db': { d: 'M 625 98 L 745 86', kind: 'sql' },
  'svc-kafka': { d: 'M 605 148 L 655 268', kind: 'async' },
  'svc-redis': { d: 'M 590 148 L 642 272', kind: 'async' },
  'ctrl-res': { d: 'M 545 106 L 380 185 L 205 256', kind: 'response' },
};

const KIND_COLORS: Record<EdgeKind, string> = {
  http: '#d97706',
  internal: '#1d4ed8',
  sql: '#ea580c',
  async: '#7c3aed',
  response: '#059669',
};

export const TopologyDiagram: React.FC<TopologyDiagramProps> = ({
  flow,
  currentStepIndex,
  selectedNodeId,
  onSelectNode,
  onJumpToStep,
  executionStatus,
  darkMode,
  showSidebar,
  onOpenSidebar,
  showOverview,
  onOpenOverview,
  showPacketStream,
  onOpenPacketStream,
  isFocusMode,
  onToggleFocusMode,
}) => {
  const [viewMode, setViewMode] = useState<'network' | 'sequence'>('network');

  // Pan & Zoom state for interactive canvas navigation
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => Math.min(2.5, Math.max(0.5, Number((prev + delta).toFixed(2)))));
  };

  const handlePointerDownCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    const ctx = panRef.current;
    if (!ctx) return;
    const dx = e.clientX - ctx.startX;
    const dy = e.clientY - ctx.startY;
    if (!ctx.moved && Math.abs(dx) + Math.abs(dy) > 4) {
      ctx.moved = true;
      setIsPanning(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    }
    if (ctx.moved) {
      setPan({ x: ctx.origX + dx, y: ctx.origY + dy });
    }
  };

  const handlePointerUpCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panRef.current?.moved) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    }
    panRef.current = null;
    setIsPanning(false);
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const activeStep: FlowStep | null =
    currentStepIndex >= 0 && currentStepIndex < flow.steps.length
      ? flow.steps[currentStepIndex]
      : null;

  const activeStation: IsoStationId | null = activeStep ? NODE_TO_STATION[activeStep.nodeId] : null;
  const selectedStation: IsoStationId | null = selectedNodeId ? NODE_TO_STATION[selectedNodeId] : null;
  const visitedStations = new Set(
    (currentStepIndex >= 0 ? flow.steps.slice(0, currentStepIndex + 1) : []).map(
      (s) => NODE_TO_STATION[s.nodeId]
    )
  );

  const primaryStroke = darkMode ? '#60a5fa' : '#154296';
  const fillTint = darkMode ? '#1e3a8a' : '#dbeafe';
  const fillLight = darkMode ? '#172554' : '#eff6ff';
  const labelColor = darkMode ? '#e2e8f0' : '#0f172a';
  const subLabelColor = darkMode ? '#94a3b8' : '#475569';

  const stationHighlight = (station: IsoStationId) => {
    const isAct = activeStation === station;
    const isSel = selectedStation === station;
    const isVis = visitedStations.has(station);
    if (isAct) return executionStatus === 'error' ? '#dc2626' : '#2563eb';
    if (isSel) return '#d97706';
    if (isVis) return '#059669';
    return primaryStroke;
  };

  return (
    <div
      className={`relative border flex flex-col h-full overflow-hidden ${
        darkMode
          ? 'bg-[#0b1220] border-slate-700 blueprint-grid-dark'
          : 'bg-white border-slate-300 blueprint-grid'
      }`}
    >
      {/* Top-Left Switcher Pills (MẠNG | TRÌNH TỰ) exact match to reference screenshot */}
      <div className="px-3 pt-3 flex items-center justify-between gap-2 z-10">
        <div className="inline-flex items-center gap-1 p-0.5 rounded bg-slate-100/80 dark:bg-slate-800/40 border border-slate-300/80">
          <button
            type="button"
            onClick={() => setViewMode('network')}
            className={`px-3 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'network'
                ? 'bg-[#154296] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 bg-white'
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            <span>Mạng</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('sequence')}
            className={`px-3 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'sequence'
                ? 'bg-[#154296] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 bg-white'
            }`}
          >
            <GitCommitHorizontal className="h-3.5 w-3.5" />
            <span>Trình tự</span>
          </button>
        </div>

        {/* Active Step Pill + Focus Mode Toggle */}
        <div className="flex items-center gap-1.5 min-w-0">
          {activeStep ? (
            <div className="px-2.5 py-1 rounded border border-blue-300 bg-blue-50 text-[#154296] text-[11px] font-mono font-bold truncate max-w-[380px]">
              [{activeStep.stepNumber}/{flow.steps.length}] {activeStep.title} — {activeStep.filePath.split('/').pop()}
            </div>
          ) : (
            <div className="px-2.5 py-1 rounded border border-slate-200 bg-white/90 text-slate-500 text-[11px] font-mono truncate">
              {flow.method} {flow.endpointTemplate}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleFocusMode}
            className={`px-2 py-1 rounded border text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
              isFocusMode
                ? 'bg-[#154296] text-white border-[#154296]'
                : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400 hover:text-[#154296]'
            }`}
            title={isFocusMode ? 'Khôi phục các thanh điều khiển' : 'Phóng to Sơ đồ (Ẩn tất cả các bar)'}
          >
            {isFocusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFocusMode ? 'Thu nhỏ' : 'Mở rộng'}</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: ISOMETRIC NETWORK TOPOLOGY (PAN + ZOOM ENABLED) */}
      {viewMode === 'network' ? (
        <div
          onWheel={handleWheelZoom}
          onPointerDown={handlePointerDownCanvas}
          onPointerMove={handlePointerMoveCanvas}
          onPointerUp={handlePointerUpCanvas}
          onPointerCancel={handlePointerUpCanvas}
          onDoubleClick={handleResetView}
          className={`relative flex-1 overflow-hidden flex items-center justify-center p-2 touch-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isPanning ? 'none' : 'transform 0.12s ease-out',
            }}
            className="w-full h-full flex items-center justify-center"
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-full min-w-[640px] max-h-full select-none"
            >
            <defs>
              <marker id="iso-arrow-muted" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                <path d="M 0 0.5 L 6 3 L 0 5.5 z" fill="#93c5fd" />
              </marker>
              {Object.entries(KIND_COLORS).map(([k, color]) => (
                <marker key={k} id={`iso-arrow-${k}`} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                  <path d="M 0 0.5 L 6.5 3.5 L 0 6.5 z" fill={color} />
                </marker>
              ))}
            </defs>

            {/* ── Base Dashed Isometric Links matching screenshot ── */}
            {/* Client <-> Gateway */}
            <line x1="212" y1="276" x2="368" y2="214" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />
            <line x1="362" y1="202" x2="206" y2="264" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />

            {/* Gateway <-> Core Server */}
            <line x1="436" y1="184" x2="538" y2="128" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />
            <line x1="528" y1="118" x2="426" y2="174" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />

            {/* Core Server <-> PostgreSQL DB */}
            <line x1="628" y1="100" x2="736" y2="88" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />
            <line x1="736" y1="100" x2="628" y2="112" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />

            {/* Core Server <-> Cross-Module (below/between) */}
            <line x1="618" y1="138" x2="676" y2="176" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" />

            {/* Gateway <-> Async Cloud (Redis / Kafka) */}
            <line x1="440" y1="224" x2="592" y2="294" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />
            <line x1="598" y1="148" x2="652" y2="262" stroke="#93c5fd" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#iso-arrow-muted)" />

            {/* ── Active Animated Edge Path & Travelling Packet ── */}
            {activeStep?.edgeId && EDGE_PATHS[activeStep.edgeId] && (
              <g>
                <path
                  d={EDGE_PATHS[activeStep.edgeId].d}
                  fill="none"
                  stroke={KIND_COLORS[activeStep.edgeKind || EDGE_PATHS[activeStep.edgeId].kind]}
                  strokeWidth="3"
                  className="animate-dash-march"
                  markerEnd={`url(#iso-arrow-${activeStep.edgeKind || EDGE_PATHS[activeStep.edgeId].kind})`}
                />
                <circle
                  r="6"
                  fill={KIND_COLORS[activeStep.edgeKind || EDGE_PATHS[activeStep.edgeId].kind]}
                  opacity="0.3"
                >
                  <animateMotion
                    dur="0.85s"
                    repeatCount="indefinite"
                    path={EDGE_PATHS[activeStep.edgeId].d}
                  />
                </circle>
                <circle
                  r="3.8"
                  fill="#ffffff"
                  stroke={KIND_COLORS[activeStep.edgeKind || EDGE_PATHS[activeStep.edgeId].kind]}
                  strokeWidth="2.5"
                >
                  <animateMotion
                    dur="0.85s"
                    repeatCount="indefinite"
                    path={EDGE_PATHS[activeStep.edgeId].d}
                  />
                </circle>
              </g>
            )}

            {/* ══════════════════════════════════════════════════
                ISOMETRIC NODE 1: LAPTOP (Frontend Client)
                ══════════════════════════════════════════════════ */}
            <g
              transform="translate(105, 245)"
              onClick={() => onSelectNode(STATION_TO_DEFAULT_NODE.client)}
              className="cursor-pointer"
            >
              {activeStation === 'client' && (
                <ellipse cx="48" cy="52" rx="68" ry="38" fill="rgba(37, 99, 235, 0.12)" stroke="#2563eb" strokeDasharray="4 3" />
              )}
              {/* Screen */}
              <polygon
                points="28,0 82,-22 82,25 28,48"
                fill={fillLight}
                stroke={stationHighlight('client')}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <polygon
                points="33,5 77,-13 77,20 33,39"
                fill={fillTint}
                stroke={stationHighlight('client')}
                strokeWidth="1"
              />
              {/* Keyboard base */}
              <polygon
                points="28,48 82,25 112,42 58,66"
                fill={fillLight}
                stroke={stationHighlight('client')}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <polygon
                points="28,48 58,66 58,72 28,54"
                fill={fillTint}
                stroke={stationHighlight('client')}
                strokeWidth="1.5"
              />
              <polygon
                points="58,66 112,42 112,48 58,72"
                fill={fillTint}
                stroke={stationHighlight('client')}
                strokeWidth="1.5"
              />
              {/* Labels */}
              <text x="48" y="94" textAnchor="middle" fontSize="13" fontWeight="800" fill={labelColor}>
                Frontend Client
              </text>
              <text x="48" y="110" textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono" fill={subLabelColor}>
                localhost:5173 (React)
              </text>
            </g>

            {/* ══════════════════════════════════════════════════
                ISOMETRIC NODE 2: ROUTER / GATEWAY (:8081 & Security)
                ══════════════════════════════════════════════════ */}
            <g
              transform="translate(362, 165)"
              onClick={() => onSelectNode('gateway')}
              className="cursor-pointer"
            >
              {activeStation === 'gateway' && (
                <ellipse cx="42" cy="36" rx="66" ry="36" fill="rgba(37, 99, 235, 0.12)" stroke="#2563eb" strokeDasharray="4 3" />
              )}
              {/* Antenna */}
              <line x1="65" y1="8" x2="65" y2="-22" stroke={stationHighlight('gateway')} strokeWidth="2.2" />
              <circle cx="65" cy="-24" r="3" fill={stationHighlight('gateway')} />
              {/* Router top */}
              <polygon
                points="6,26 46,8 86,26 46,44"
                fill={fillLight}
                stroke={stationHighlight('gateway')}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Router left face */}
              <polygon
                points="6,26 46,44 46,60 6,42"
                fill={fillTint}
                stroke={stationHighlight('gateway')}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Router right face */}
              <polygon
                points="46,44 86,26 86,42 46,60"
                fill="#ffffff"
                stroke={stationHighlight('gateway')}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Top shield/arrows */}
              <path d="M 36 26 L 56 26 M 46 19 L 46 33" stroke={stationHighlight('gateway')} strokeWidth="1.5" />
              {/* Front ports */}
              <circle cx="18" cy="40" r="2.2" fill={stationHighlight('gateway')} />
              <circle cx="27" cy="44" r="2.2" fill={stationHighlight('gateway')} />
              <text x="46" y="82" textAnchor="middle" fontSize="13" fontWeight="800" fill={labelColor}>
                Gateway &amp; Security
              </text>
              <text x="46" y="98" textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono" fill={subLabelColor}>
                :8081 • JWT • RateLimit
              </text>
            </g>

            {/* ══════════════════════════════════════════════════
                ISOMETRIC NODE 3: CONTROLLER & SERVICE SERVER STACK
                ══════════════════════════════════════════════════ */}
            <g
              transform="translate(532, 62)"
              onClick={() => onSelectNode('controller')}
              className="cursor-pointer"
            >
              {activeStation === 'core' && (
                <ellipse cx="45" cy="42" rx="70" ry="42" fill="rgba(37, 99, 235, 0.12)" stroke="#2563eb" strokeDasharray="4 3" />
              )}
              {/* Top server */}
              <polygon points="10,20 48,4 86,20 48,36" fill={fillLight} stroke={stationHighlight('core')} strokeWidth="2" />
              <polygon points="10,20 48,36 48,54 10,38" fill={fillTint} stroke={stationHighlight('core')} strokeWidth="2" />
              <polygon points="48,36 86,20 86,38 48,54" fill="#ffffff" stroke={stationHighlight('core')} strokeWidth="2" />
              {/* Bottom server */}
              <polygon points="10,44 48,60 48,78 10,62" fill={fillTint} stroke={stationHighlight('core')} strokeWidth="2" />
              <polygon points="48,60 86,44 86,62 48,78" fill="#ffffff" stroke={stationHighlight('core')} strokeWidth="2" />
              {/* Server LEDs */}
              <circle cx="20" cy="33" r="2" fill="#10b981" />
              <circle cx="20" cy="57" r="2" fill="#2563eb" />
              <line x1="28" y1="36" x2="40" y2="41" stroke={stationHighlight('core')} strokeWidth="1.5" />
              <line x1="28" y1="60" x2="40" y2="65" stroke={stationHighlight('core')} strokeWidth="1.5" />

              <text x="48" y="-8" textAnchor="middle" fontSize="13" fontWeight="800" fill={labelColor}>
                {flow.nodeMeta.controllerFile}
              </text>
              <text x="48" y="96" textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono" fill={subLabelColor}>
                {flow.nodeMeta.serviceFile} (:8080)
              </text>
            </g>

            {/* ══════════════════════════════════════════════════
                ISOMETRIC NODE 4: POSTGRESQL DATABASE TOWER (:5433)
                ══════════════════════════════════════════════════ */}
            <g
              transform="translate(738, 36)"
              onClick={() => onSelectNode('postgres')}
              className="cursor-pointer"
            >
              {activeStation === 'postgres' && (
                <ellipse cx="44" cy="56" rx="68" ry="48" fill="rgba(234, 88, 12, 0.12)" stroke="#ea580c" strokeDasharray="4 3" />
              )}
              <polygon points="12,24 50,6 88,24 50,42" fill={fillLight} stroke={stationHighlight('postgres')} strokeWidth="2" />
              <polygon points="12,24 50,42 50,104 12,86" fill={fillTint} stroke={stationHighlight('postgres')} strokeWidth="2" />
              <polygon points="50,42 88,24 88,86 50,104" fill="#ffffff" stroke={stationHighlight('postgres')} strokeWidth="2" />
              {/* Rack bays */}
              <line x1="18" y1="40" x2="44" y2="52" stroke={stationHighlight('postgres')} strokeWidth="2" />
              <line x1="18" y1="54" x2="44" y2="66" stroke={stationHighlight('postgres')} strokeWidth="2" />
              <line x1="18" y1="68" x2="44" y2="80" stroke={stationHighlight('postgres')} strokeWidth="2" />
              <circle cx="58" cy="48" r="2.2" fill="#f97316" />
              <circle cx="58" cy="60" r="2.2" fill="#f97316" />

              <text x="50" y="-4" textAnchor="middle" fontSize="13" fontWeight="800" fill={labelColor}>
                PostgreSQL DB
              </text>
              <text x="50" y="122" textAnchor="middle" fontSize="10.5" fontFamily="JetBrains Mono" fill="#c2410c" fontWeight="700">
                :5433 ({flow.nodeMeta.dbTables.slice(0, 2).join(', ')})
              </text>
            </g>

            {/* ══════════════════════════════════════════════════
                ISOMETRIC NODE 5: CROSS-MODULE / REPOSITORY HUB
                ══════════════════════════════════════════════════ */}
            {flow.nodeMeta.intermoduleFile && (
              <g
                transform="translate(658, 152)"
                onClick={() => onSelectNode('intermodule')}
                className="cursor-pointer"
              >
                <rect
                  x="0"
                  y="0"
                  width="162"
                  height="40"
                  rx="4"
                  fill={fillLight}
                  stroke={stationHighlight('intermodule')}
                  strokeWidth="1.8"
                />
                <text x="81" y="16" textAnchor="middle" fontSize="10.5" fontWeight="800" fill={labelColor}>
                  Cross-Module / Ledger
                </text>
                <text x="81" y="31" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono" fill={subLabelColor}>
                  {flow.nodeMeta.intermoduleFile.slice(0, 24)}
                </text>
              </g>
            )}

            {/* ══════════════════════════════════════════════════
                ISOMETRIC NODE 6: CLOUD (Kafka & Redis Event Bus)
                ══════════════════════════════════════════════════ */}
            <g
              transform="translate(592, 245)"
              onClick={() => onSelectNode('kafka')}
              className="cursor-pointer"
            >
              {activeStation === 'asyncCloud' && (
                <ellipse cx="75" cy="54" rx="88" ry="48" fill="rgba(124, 58, 237, 0.1)" stroke="#7c3aed" strokeDasharray="4 3" />
              )}
              <path
                d="M 32,76 C 12,76 4,62 12,48 C 14,34 32,26 48,32 C 58,14 92,14 104,34 C 122,30 138,44 134,62 C 138,74 126,84 112,84 L 36,84 Z"
                fill={fillLight}
                stroke={stationHighlight('asyncCloud')}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {/* Wireframe globe inside cloud */}
              <circle cx="88" cy="54" r="18" fill="#ffffff" stroke={stationHighlight('asyncCloud')} strokeWidth="1.6" />
              <ellipse cx="88" cy="54" rx="8" ry="18" fill="none" stroke={stationHighlight('asyncCloud')} strokeWidth="1.2" />
              <line x1="70" y1="54" x2="106" y2="54" stroke={stationHighlight('asyncCloud')} strokeWidth="1.2" />
              <line x1="74" y1="45" x2="102" y2="45" stroke={stationHighlight('asyncCloud')} strokeWidth="1" />
              <line x1="74" y1="63" x2="102" y2="63" stroke={stationHighlight('asyncCloud')} strokeWidth="1" />

              <text x="74" y="106" textAnchor="middle" fontSize="13" fontWeight="800" fill={labelColor}>
                Redis &amp; Kafka Bus
              </text>
              <text x="74" y="122" textAnchor="middle" fontSize="10.5" fontFamily="JetBrains Mono" fill={subLabelColor}>
                :6379 Cache • :9092 Events
              </text>
            </g>
          </svg>
          </div>

          {/* Pan & Zoom Hint Pill (Bottom-Left) */}
          <div className="pointer-events-none hidden sm:flex absolute bottom-2.5 left-3 z-20 items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200/90 bg-white/85 backdrop-blur-xs text-[10px] font-semibold text-slate-500 shadow-2xs">
            <Move className="h-3 w-3 text-[#154296]" />
            <span>Kéo thả để di chuyển • Cuộn chuột để thu/phóng • Nhấp đúp đặt lại</span>
          </div>

          {/* Floating Zoom Controls (Bottom-Right) */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-2.5 right-3 z-20 flex items-center border border-slate-300 bg-white/95 rounded shadow-sm overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Thu nhỏ (-)"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="px-2 py-1 border-x border-slate-200 text-[10.5px] font-mono font-extrabold text-[#154296] hover:bg-blue-50 cursor-pointer min-w-[46px] text-center"
              title="Đặt lại tỷ lệ 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Phóng to (+)"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="p-1.5 border-l border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Căn giữa & Reset Zoom"
            >
              <Crosshair className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        /* VIEW 2: UML SEQUENCE DIAGRAM (ZOOMABLE + SCROLLABLE) */
        <div
          onWheel={handleWheelZoom}
          className="relative flex-1 overflow-auto p-4"
        >
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              width: `${100 / zoom}%`,
            }}
            className="min-w-[680px] transition-transform duration-100"
          >
            {/* Lifeline Headers */}
            <div className="grid grid-cols-6 gap-2 text-center mb-3">
              {['Frontend', 'Gateway :8081', 'Security', 'Controller', 'Service', 'DB / Kafka'].map((col) => (
                <div
                  key={col}
                  className="py-1.5 px-2 rounded border border-blue-300 bg-blue-50 text-[#154296] text-[11px] font-extrabold font-mono"
                >
                  {col}
                </div>
              ))}
            </div>

            {/* Step Sequence Rows */}
            <div className="space-y-2 relative">
              {flow.steps.map((step, idx) => {
                const isAct = idx === currentStepIndex;
                return (
                  <button
                    key={step.stepNumber}
                    type="button"
                    onClick={() => onJumpToStep(idx)}
                    className={`w-full text-left p-2.5 rounded border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      isAct
                        ? 'border-blue-600 bg-blue-50 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                          isAct ? 'bg-[#154296] text-white' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {step.stepNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">{step.title}</div>
                        <div className="text-[10.5px] font-mono text-blue-700 truncate">
                          {step.filePath} → {step.methodSignature}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                      ~{step.durationMs}ms
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── FLOATING EDGE RESTORE TABS (Thẻ đóng/mở khi Panel bị ẩn) ── */}
      {!showSidebar && (
        <button
          type="button"
          onClick={onOpenSidebar}
          className="hidden lg:flex absolute left-0 top-1/2 -translate-y-1/2 z-20 items-center gap-1 py-3 px-1.5 rounded-r border border-l-0 border-blue-300 bg-white/95 hover:bg-blue-50 text-[#154296] shadow-md cursor-pointer transition-all"
          title="Mở lại Sidebar Luồng Backend"
        >
          <ChevronRight className="h-4 w-4" />
          <span className="text-[10px] font-extrabold uppercase [writing-mode:vertical-rl] rotate-180 tracking-wider">
            Menu Luồng
          </span>
        </button>
      )}

      {!showOverview && (
        <button
          type="button"
          onClick={onOpenOverview}
          className="hidden lg:flex absolute right-0 top-1/2 -translate-y-1/2 z-20 items-center gap-1 py-3 px-1.5 rounded-l border border-r-0 border-blue-300 bg-white/95 hover:bg-blue-50 text-[#154296] shadow-md cursor-pointer transition-all"
          title="Mở lại Bảng Tổng Quan"
        >
          <span className="text-[10px] font-extrabold uppercase [writing-mode:vertical-rl] tracking-wider">
            Tổng Quan
          </span>
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      {!showPacketStream && (
        <button
          type="button"
          onClick={onOpenPacketStream}
          className="flex absolute bottom-0 left-1/2 -translate-x-1/2 z-20 items-center gap-1.5 px-4 py-1 rounded-t border border-b-0 border-blue-300 bg-white/95 hover:bg-blue-50 text-[#154296] shadow-md cursor-pointer transition-all"
          title="Mở lại Thanh Luồng Gói Tin"
        >
          <ChevronUp className="h-3.5 w-3.5" />
          <span className="text-[10px] font-extrabold uppercase tracking-wider">
            Mở Luồng Gói Tin ({flow.steps.length})
          </span>
        </button>
      )}
    </div>
  );
};
