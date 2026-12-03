import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Crosshair,
  Database,
  FileCode2,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  Move,
  Network,
  Send,
  Terminal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BackendFlowOption, EdgeId, EdgeKind, FlowStep, NodeId } from '../data/backendFlows';
import type { ExecutionResult } from './OverviewPanel';

interface TopologyDiagramProps {
  flow: BackendFlowOption;
  currentStepIndex: number;
  selectedNodeId: NodeId | null;
  onSelectNode: (nodeId: NodeId) => void;
  onJumpToStep: (idx: number) => void;
  executionStatus: 'idle' | 'running' | 'success' | 'error';
  executionResult: ExecutionResult | null;
  resolvedUrl: string;
  bodyText: string;
  authHeaderPreview: string;
  idempotencyKey: string;
  onExecute: () => void;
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

const DEFAULT_STATION_POS: Record<IsoStationId, { x: number; y: number }> = {
  client: { x: 105, y: 245 },
  gateway: { x: 362, y: 165 },
  core: { x: 532, y: 62 },
  postgres: { x: 738, y: 36 },
  intermodule: { x: 658, y: 152 },
  asyncCloud: { x: 592, y: 245 },
};

const STATION_CENTER_OFFSET: Record<IsoStationId, { dx: number; dy: number; radius: number }> = {
  client: { dx: 55, dy: 28, radius: 52 },
  gateway: { dx: 46, dy: 34, radius: 46 },
  core: { dx: 48, dy: 42, radius: 48 },
  postgres: { dx: 50, dy: 55, radius: 48 },
  intermodule: { dx: 81, dy: 20, radius: 46 },
  asyncCloud: { dx: 74, dy: 52, radius: 56 },
};

const KIND_COLORS: Record<EdgeKind, string> = {
  http: '#d97706',
  internal: '#1d4ed8',
  sql: '#ea580c',
  async: '#7c3aed',
  response: '#059669',
};

const STATION_INFO: Record<
  IsoStationId,
  {
    title: string;
    subtitle: string;
    roleDesc: string;
    nodeIds: NodeId[];
  }
> = {
  client: {
    title: 'Frontend Client Workstation',
    subtitle: 'localhost:5173 · React + Axios',
    roleDesc: 'Khởi tạo HTTP Request, đính kèm JWT Access Token, Idempotency-Key và hiển thị JSON Response trả về.',
    nodeIds: ['frontend'],
  },
  gateway: {
    title: 'Edge API Gateway & Security Firewall',
    subtitle: ':8081 Netty Gateway · JWT & RateLimit',
    roleDesc: 'Định tuyến qua Spring Cloud Gateway, gắn X-Correlation-Id, kiểm tra giới hạn lưu lượng (RateLimitingFilter) và xác thực JWT + RBAC.',
    nodeIds: ['gateway', 'security'],
  },
  core: {
    title: 'Spring Boot Core Engine (:8080)',
    subtitle: 'Controller → ServiceImpl → JPA Repository',
    roleDesc: 'Tiếp nhận request (@Valid), thực thi nghiệp vụ giao dịch/tài khoản trong @Transactional và truy vấn Hibernate JPA.',
    nodeIds: ['controller', 'service', 'repository'],
  },
  intermodule: {
    title: 'Cross-Module & Double-Entry Ledger',
    subtitle: 'AccountApi · LedgerApi · AuditApi',
    roleDesc: 'Giao tiếp nội bộ giữa các module: khóa tài khoản chống Deadlock, ghi sổ cái kép DEBIT/CREDIT và lưu vết kiểm toán.',
    nodeIds: ['intermodule'],
  },
  postgres: {
    title: 'PostgreSQL ACID Storage (:5433)',
    subtitle: 'Database Tables & Double-Entry Persistence',
    roleDesc: 'Lưu trữ dữ liệu bền vững chuẩn ACID (SELECT ... FOR UPDATE, tài khoản, giao dịch, bút toán sổ cái bất biến).',
    nodeIds: ['postgres'],
  },
  asyncCloud: {
    title: 'Redis Cache (:6379) & Kafka Bus (:9092)',
    subtitle: 'In-Memory Cache & Async Event Streaming',
    roleDesc: 'Redis đếm giới hạn tốc độ Request (Rate Limiting); Kafka phát sự kiện giao dịch bất đồng bộ để gửi thông báo & email.',
    nodeIds: ['redis', 'kafka'],
  },
};

function computeConnector(
  fromPos: { x: number; y: number },
  toPos: { x: number; y: number },
  fromMeta: { dx: number; dy: number; radius: number },
  toMeta: { dx: number; dy: number; radius: number },
  perpShift = 0
): { d: string; x1: number; y1: number; x2: number; y2: number } {
  const fx = fromPos.x + fromMeta.dx;
  const fy = fromPos.y + fromMeta.dy;
  const tx = toPos.x + toMeta.dx;
  const ty = toPos.y + toMeta.dy;

  const dx = tx - fx;
  const dy = ty - fy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy * perpShift;
  const py = ux * perpShift;

  const startTrim = Math.min(fromMeta.radius, dist * 0.35);
  const endTrim = Math.min(toMeta.radius, dist * 0.35);

  const x1 = fx + ux * startTrim + px;
  const y1 = fy + uy * startTrim + py;
  const x2 = tx - ux * endTrim + px;
  const y2 = ty - uy * endTrim + py;

  return { x1, y1, x2, y2, d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}` };
}

function computeSelfLoop(pos: { x: number; y: number }, meta: { dx: number; dy: number }): string {
  const cx = pos.x + meta.dx;
  const cy = pos.y + meta.dy;
  return `M ${(cx - 18).toFixed(1)} ${(cy - 28).toFixed(1)} C ${(cx - 25).toFixed(1)} ${(cy - 64).toFixed(1)}, ${(cx + 25).toFixed(1)} ${(cy - 64).toFixed(1)}, ${(cx + 18).toFixed(1)} ${(cy - 28).toFixed(1)}`;
}

export const TopologyDiagram: React.FC<TopologyDiagramProps> = ({
  flow,
  currentStepIndex,
  selectedNodeId,
  onSelectNode,
  onJumpToStep,
  executionStatus,
  executionResult,
  resolvedUrl,
  bodyText,
  authHeaderPreview,
  idempotencyKey,
  onExecute,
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

  // Pan & Zoom state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  // Draggable Node Positions
  const [stationPos, setStationPos] = useState<Record<IsoStationId, { x: number; y: number }>>(DEFAULT_STATION_POS);
  const [draggingStation, setDraggingStation] = useState<IsoStationId | null>(null);
  const [inspectedStation, setInspectedStation] = useState<IsoStationId | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'steps' | 'request' | 'response'>('steps');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const nodeDragRef = useRef<{
    station: IsoStationId;
    startClientX: number;
    startClientY: number;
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
    if (e.button !== 0 || nodeDragRef.current) return;
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handleStartNodeDrag = (station: IsoStationId, e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    nodeDragRef.current = {
      station,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: stationPos[station].x,
      origY: stationPos[station].y,
      moved: false,
    };
    setDraggingStation(station);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    // 1. Handle Individual Node Dragging
    if (nodeDragRef.current && svgRef.current) {
      const ctx = nodeDragRef.current;
      const dxPx = e.clientX - ctx.startClientX;
      const dyPx = e.clientY - ctx.startClientY;
      if (!ctx.moved && Math.abs(dxPx) + Math.abs(dyPx) > 4) {
        ctx.moved = true;
      }
      if (ctx.moved) {
        const rect = svgRef.current.getBoundingClientRect();
        const scaleX = rect.width > 0 ? W / rect.width : 1;
        const scaleY = rect.height > 0 ? H / rect.height : 1;
        const nextX = Math.max(-40, Math.min(W - 90, ctx.origX + dxPx * scaleX));
        const nextY = Math.max(-20, Math.min(H - 80, ctx.origY + dyPx * scaleY));
        setStationPos((prev) => ({
          ...prev,
          [ctx.station]: { x: nextX, y: nextY },
        }));
      }
      return;
    }

    // 2. Handle Canvas Background Panning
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
    if (nodeDragRef.current) {
      const ctx = nodeDragRef.current;
      if (!ctx.moved) {
        // Pure click on node -> Inspect its processing details!
        onSelectNode(STATION_TO_DEFAULT_NODE[ctx.station]);
        setInspectedStation(ctx.station);
      }
      nodeDragRef.current = null;
      setDraggingStation(null);
      return;
    }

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
    setStationPos(DEFAULT_STATION_POS);
  };

  // Compute dynamic SVG edge paths based on current draggable node positions!
  const dynamicEdges = useMemo(() => {
    const lineClientGwFwd = computeConnector(stationPos.client, stationPos.gateway, STATION_CENTER_OFFSET.client, STATION_CENTER_OFFSET.gateway, -6);
    const lineClientGwBack = computeConnector(stationPos.gateway, stationPos.client, STATION_CENTER_OFFSET.gateway, STATION_CENTER_OFFSET.client, -6);

    const lineGwCoreFwd = computeConnector(stationPos.gateway, stationPos.core, STATION_CENTER_OFFSET.gateway, STATION_CENTER_OFFSET.core, -6);
    const lineGwCoreBack = computeConnector(stationPos.core, stationPos.gateway, STATION_CENTER_OFFSET.core, STATION_CENTER_OFFSET.gateway, -6);

    const lineCoreDbFwd = computeConnector(stationPos.core, stationPos.postgres, STATION_CENTER_OFFSET.core, STATION_CENTER_OFFSET.postgres, -6);
    const lineCoreDbBack = computeConnector(stationPos.postgres, stationPos.core, STATION_CENTER_OFFSET.postgres, STATION_CENTER_OFFSET.core, -6);

    const lineCoreMod = computeConnector(stationPos.core, stationPos.intermodule, STATION_CENTER_OFFSET.core, STATION_CENTER_OFFSET.intermodule, 0);
    const lineModCore = computeConnector(stationPos.intermodule, stationPos.core, STATION_CENTER_OFFSET.intermodule, STATION_CENTER_OFFSET.core, 6);

    const lineGwAsync = computeConnector(stationPos.gateway, stationPos.asyncCloud, STATION_CENTER_OFFSET.gateway, STATION_CENTER_OFFSET.asyncCloud, 0);
    const lineCoreAsync = computeConnector(stationPos.core, stationPos.asyncCloud, STATION_CENTER_OFFSET.core, STATION_CENTER_OFFSET.asyncCloud, 0);

    const loopGateway = computeSelfLoop(stationPos.gateway, STATION_CENTER_OFFSET.gateway);
    const loopCore = computeSelfLoop(stationPos.core, STATION_CENTER_OFFSET.core);

    const activePaths: Record<EdgeId, { d: string; kind: EdgeKind }> = {
      'req-edge': { d: lineClientGwFwd.d, kind: 'http' },
      'edge-sec': { d: loopGateway, kind: 'internal' },
      'sec-redis': { d: lineGwAsync.d, kind: 'async' },
      'sec-ctrl': { d: lineGwCoreFwd.d, kind: 'internal' },
      'ctrl-svc': { d: loopCore, kind: 'internal' },
      'svc-mod': { d: lineCoreMod.d, kind: 'internal' },
      'mod-repo': { d: lineModCore.d, kind: 'internal' },
      'svc-repo': { d: loopCore, kind: 'internal' },
      'repo-db': { d: lineCoreDbFwd.d, kind: 'sql' },
      'svc-kafka': { d: lineCoreAsync.d, kind: 'async' },
      'svc-redis': { d: lineCoreAsync.d, kind: 'async' },
      'ctrl-res': {
        d: `M ${(stationPos.core.x + STATION_CENTER_OFFSET.core.dx).toFixed(1)} ${(stationPos.core.y + STATION_CENTER_OFFSET.core.dy).toFixed(1)} L ${(stationPos.gateway.x + STATION_CENTER_OFFSET.gateway.dx).toFixed(1)} ${(stationPos.gateway.y + STATION_CENTER_OFFSET.gateway.dy).toFixed(1)} L ${(stationPos.client.x + STATION_CENTER_OFFSET.client.dx).toFixed(1)} ${(stationPos.client.y + STATION_CENTER_OFFSET.client.dy).toFixed(1)}`,
        kind: 'response',
      },
    };

    const baseLines = [
      lineClientGwFwd,
      lineClientGwBack,
      lineGwCoreFwd,
      lineGwCoreBack,
      lineCoreDbFwd,
      lineCoreDbBack,
      lineCoreMod,
      lineGwAsync,
      lineCoreAsync,
    ];

    return { activePaths, baseLines };
  }, [stationPos]);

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
    const isSel = selectedStation === station || draggingStation === station;
    const isVis = visitedStations.has(station);
    if (isAct) return executionStatus === 'error' ? '#dc2626' : '#2563eb';
    if (isSel) return '#d97706';
    if (isVis) return '#059669';
    return primaryStroke;
  };

  // Steps matching the inspected station for the Node Detail Card
  const inspectedMeta = inspectedStation ? STATION_INFO[inspectedStation] : null;
  const inspectedSteps = useMemo(() => {
    if (!inspectedStation) return [];
    const allowedNodes = new Set(STATION_INFO[inspectedStation].nodeIds);
    return flow.steps
      .map((s, idx) => ({ ...s, idx }))
      .filter((s) => allowedNodes.has(s.nodeId));
  }, [inspectedStation, flow.steps]);

  return (
    <div
      className={`relative border flex flex-col h-full overflow-hidden ${
        darkMode
          ? 'bg-[#0b1220] border-slate-700 blueprint-grid-dark'
          : 'bg-white border-slate-300 blueprint-grid'
      }`}
    >
      {/* Top-Left Switcher Pills (MẠNG | TRÌNH TỰ) */}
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

      {/* VIEW 1: ISOMETRIC NETWORK TOPOLOGY (DRAGGABLE ITEMS + PAN + ZOOM) */}
      {viewMode === 'network' ? (
        <div
          onWheel={handleWheelZoom}
          onPointerDown={handlePointerDownCanvas}
          onPointerMove={handlePointerMoveCanvas}
          onPointerUp={handlePointerUpCanvas}
          onPointerCancel={handlePointerUpCanvas}
          onDoubleClick={handleResetView}
          className={`relative flex-1 overflow-hidden flex items-center justify-center p-2 touch-none ${
            draggingStation || isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isPanning || draggingStation ? 'none' : 'transform 0.12s ease-out',
            }}
            className="w-full h-full flex items-center justify-center"
          >
            <svg
              ref={svgRef}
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

              {/* ── Dynamic Dashed Isometric Links following dragged nodes ── */}
              {dynamicEdges.baseLines.map((ln, idx) => (
                <line
                  key={idx}
                  x1={ln.x1}
                  y1={ln.y1}
                  x2={ln.x2}
                  y2={ln.y2}
                  stroke="#93c5fd"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                  markerEnd="url(#iso-arrow-muted)"
                />
              ))}

              {/* ── Active Animated Edge Path & Travelling Packet ── */}
              {activeStep?.edgeId && dynamicEdges.activePaths[activeStep.edgeId] && (
                <g>
                  <path
                    d={dynamicEdges.activePaths[activeStep.edgeId].d}
                    fill="none"
                    stroke={KIND_COLORS[activeStep.edgeKind || dynamicEdges.activePaths[activeStep.edgeId].kind]}
                    strokeWidth="3"
                    className="animate-dash-march"
                    markerEnd={`url(#iso-arrow-${activeStep.edgeKind || dynamicEdges.activePaths[activeStep.edgeId].kind})`}
                  />
                  <circle
                    r="6"
                    fill={KIND_COLORS[activeStep.edgeKind || dynamicEdges.activePaths[activeStep.edgeId].kind]}
                    opacity="0.3"
                  >
                    <animateMotion
                      dur="0.85s"
                      repeatCount="indefinite"
                      path={dynamicEdges.activePaths[activeStep.edgeId].d}
                    />
                  </circle>
                  <circle
                    r="3.8"
                    fill="#ffffff"
                    stroke={KIND_COLORS[activeStep.edgeKind || dynamicEdges.activePaths[activeStep.edgeId].kind]}
                    strokeWidth="2.5"
                  >
                    <animateMotion
                      dur="0.85s"
                      repeatCount="indefinite"
                      path={dynamicEdges.activePaths[activeStep.edgeId].d}
                    />
                  </circle>
                </g>
              )}

              {/* ══════════════════════════════════════════════════
                  ITEM 1: LAPTOP (Frontend Client) - DRAGGABLE
                  ══════════════════════════════════════════════════ */}
              <g
                transform={`translate(${stationPos.client.x}, ${stationPos.client.y})`}
                onPointerDown={(e) => handleStartNodeDrag('client', e)}
                className={draggingStation === 'client' ? 'cursor-grabbing' : 'cursor-grab'}
              >
                {(activeStation === 'client' || inspectedStation === 'client') && (
                  <ellipse cx="48" cy="52" rx="68" ry="38" fill="rgba(37, 99, 235, 0.12)" stroke="#2563eb" strokeDasharray="4 3" />
                )}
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
                <text x="48" y="94" textAnchor="middle" fontSize="13" fontWeight="800" fill={labelColor}>
                  Frontend Client
                </text>
                <text x="48" y="110" textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono" fill={subLabelColor}>
                  localhost:5173 (React)
                </text>
              </g>

              {/* ══════════════════════════════════════════════════
                  ITEM 2: ROUTER / GATEWAY (:8081 & Security) - DRAGGABLE
                  ══════════════════════════════════════════════════ */}
              <g
                transform={`translate(${stationPos.gateway.x}, ${stationPos.gateway.y})`}
                onPointerDown={(e) => handleStartNodeDrag('gateway', e)}
                className={draggingStation === 'gateway' ? 'cursor-grabbing' : 'cursor-grab'}
              >
                {(activeStation === 'gateway' || inspectedStation === 'gateway') && (
                  <ellipse cx="42" cy="36" rx="66" ry="36" fill="rgba(37, 99, 235, 0.12)" stroke="#2563eb" strokeDasharray="4 3" />
                )}
                <line x1="65" y1="8" x2="65" y2="-22" stroke={stationHighlight('gateway')} strokeWidth="2.2" />
                <circle cx="65" cy="-24" r="3" fill={stationHighlight('gateway')} />
                <polygon
                  points="6,26 46,8 86,26 46,44"
                  fill={fillLight}
                  stroke={stationHighlight('gateway')}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <polygon
                  points="6,26 46,44 46,60 6,42"
                  fill={fillTint}
                  stroke={stationHighlight('gateway')}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <polygon
                  points="46,44 86,26 86,42 46,60"
                  fill="#ffffff"
                  stroke={stationHighlight('gateway')}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path d="M 36 26 L 56 26 M 46 19 L 46 33" stroke={stationHighlight('gateway')} strokeWidth="1.5" />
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
                  ITEM 3: CONTROLLER & SERVICE SERVER STACK - DRAGGABLE
                  ══════════════════════════════════════════════════ */}
              <g
                transform={`translate(${stationPos.core.x}, ${stationPos.core.y})`}
                onPointerDown={(e) => handleStartNodeDrag('core', e)}
                className={draggingStation === 'core' ? 'cursor-grabbing' : 'cursor-grab'}
              >
                {(activeStation === 'core' || inspectedStation === 'core') && (
                  <ellipse cx="45" cy="42" rx="70" ry="42" fill="rgba(37, 99, 235, 0.12)" stroke="#2563eb" strokeDasharray="4 3" />
                )}
                <polygon points="10,20 48,4 86,20 48,36" fill={fillLight} stroke={stationHighlight('core')} strokeWidth="2" />
                <polygon points="10,20 48,36 48,54 10,38" fill={fillTint} stroke={stationHighlight('core')} strokeWidth="2" />
                <polygon points="48,36 86,20 86,38 48,54" fill="#ffffff" stroke={stationHighlight('core')} strokeWidth="2" />
                <polygon points="10,44 48,60 48,78 10,62" fill={fillTint} stroke={stationHighlight('core')} strokeWidth="2" />
                <polygon points="48,60 86,44 86,62 48,78" fill="#ffffff" stroke={stationHighlight('core')} strokeWidth="2" />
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
                  ITEM 4: POSTGRESQL DATABASE TOWER (:5433) - DRAGGABLE
                  ══════════════════════════════════════════════════ */}
              <g
                transform={`translate(${stationPos.postgres.x}, ${stationPos.postgres.y})`}
                onPointerDown={(e) => handleStartNodeDrag('postgres', e)}
                className={draggingStation === 'postgres' ? 'cursor-grabbing' : 'cursor-grab'}
              >
                {(activeStation === 'postgres' || inspectedStation === 'postgres') && (
                  <ellipse cx="44" cy="56" rx="68" ry="48" fill="rgba(234, 88, 12, 0.12)" stroke="#ea580c" strokeDasharray="4 3" />
                )}
                <polygon points="12,24 50,6 88,24 50,42" fill={fillLight} stroke={stationHighlight('postgres')} strokeWidth="2" />
                <polygon points="12,24 50,42 50,104 12,86" fill={fillTint} stroke={stationHighlight('postgres')} strokeWidth="2" />
                <polygon points="50,42 88,24 88,86 50,104" fill="#ffffff" stroke={stationHighlight('postgres')} strokeWidth="2" />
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
                  ITEM 5: CROSS-MODULE / REPOSITORY HUB - DRAGGABLE
                  ══════════════════════════════════════════════════ */}
              {flow.nodeMeta.intermoduleFile && (
                <g
                  transform={`translate(${stationPos.intermodule.x}, ${stationPos.intermodule.y})`}
                  onPointerDown={(e) => handleStartNodeDrag('intermodule', e)}
                  className={draggingStation === 'intermodule' ? 'cursor-grabbing' : 'cursor-grab'}
                >
                  {(activeStation === 'intermodule' || inspectedStation === 'intermodule') && (
                    <rect
                      x="-5"
                      y="-5"
                      width="172"
                      height="50"
                      rx="7"
                      fill="rgba(37, 99, 235, 0.08)"
                      stroke="#2563eb"
                      strokeDasharray="4 3"
                    />
                  )}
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
                  ITEM 6: CLOUD (Kafka & Redis Event Bus) - DRAGGABLE
                  ══════════════════════════════════════════════════ */}
              <g
                transform={`translate(${stationPos.asyncCloud.x}, ${stationPos.asyncCloud.y})`}
                onPointerDown={(e) => handleStartNodeDrag('asyncCloud', e)}
                className={draggingStation === 'asyncCloud' ? 'cursor-grabbing' : 'cursor-grab'}
              >
                {(activeStation === 'asyncCloud' || inspectedStation === 'asyncCloud') && (
                  <ellipse cx="75" cy="54" rx="88" ry="48" fill="rgba(124, 58, 237, 0.1)" stroke="#7c3aed" strokeDasharray="4 3" />
                )}
                <path
                  d="M 32,76 C 12,76 4,62 12,48 C 14,34 32,26 48,32 C 58,14 92,14 104,34 C 122,30 138,44 134,62 C 138,74 126,84 112,84 L 36,84 Z"
                  fill={fillLight}
                  stroke={stationHighlight('asyncCloud')}
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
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

          {/* ── INTERACTIVE ITEM PROCESSING + REQUEST / RESPONSE INSPECTOR CARD ── */}
          {inspectedStation && inspectedMeta && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className={`absolute top-2.5 left-3 z-30 w-96 max-w-[94%] max-h-[85%] flex flex-col rounded border shadow-xl overflow-hidden ${
                darkMode
                  ? 'bg-[#0f172a]/95 border-blue-500/60 text-slate-100'
                  : 'bg-white/98 border-blue-400 text-slate-800 backdrop-blur-xs'
              }`}
            >
              {/* Card Header */}
              <div className="px-3 py-2 bg-[#154296] text-white flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">{inspectedMeta.title}</div>
                  <div className="text-[10px] font-mono text-blue-200 truncate">{inspectedMeta.subtitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedStation(null)}
                  className="p-0.5 rounded hover:bg-white/20 text-white cursor-pointer shrink-0"
                  title="Đóng chi tiết item"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* 3 Tabs inside Item Card: Chi tiết Xử lý | Request | Response */}
              <div
                className={`px-2 py-1.5 border-b flex items-center gap-1 ${
                  darkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setInspectorTab('steps')}
                  className={`px-2.5 py-1 rounded text-[10px] font-extrabold uppercase cursor-pointer transition-colors ${
                    inspectorTab === 'steps'
                      ? 'bg-[#154296] text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  Chi tiết xử lý ({inspectedSteps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('request')}
                  className={`px-2.5 py-1 rounded text-[10px] font-extrabold uppercase cursor-pointer transition-colors ${
                    inspectorTab === 'request'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  Request
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('response')}
                  className={`px-2.5 py-1 rounded text-[10px] font-extrabold uppercase cursor-pointer transition-colors flex items-center gap-1 ${
                    inspectorTab === 'response'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <span>Response</span>
                  {executionResult && (
                    <span className="px-1 rounded bg-white/25 font-mono text-[9px]">
                      {executionResult.status}
                    </span>
                  )}
                </button>
              </div>

              {/* Tab Content */}
              <div className="p-3 overflow-y-auto space-y-2.5 text-xs">
                {inspectorTab === 'steps' && (
                  <>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {inspectedMeta.roleDesc}
                    </p>

                    {inspectedStation === 'postgres' && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-extrabold uppercase text-orange-600 flex items-center gap-1">
                          <Database className="h-3 w-3" />
                          <span>Bảng SQL liên quan</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {flow.nodeMeta.dbTables.map((tbl) => (
                            <span
                              key={tbl}
                              className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-800 font-mono text-[10px] font-bold"
                            >
                              {tbl}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="text-[10px] font-extrabold uppercase text-slate-400 flex items-center gap-1">
                        <Code2 className="h-3 w-3 text-blue-600" />
                        <span>Các bước xử lý tại đây</span>
                      </div>

                      {inspectedSteps.length === 0 ? (
                        <div className="text-[11px] italic text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-2 rounded border border-slate-200 dark:border-slate-700">
                          Item này không tham gia trực tiếp trong luồng API đang chọn ({flow.method} {flow.endpointTemplate}).
                        </div>
                      ) : (
                        inspectedSteps.map((st) => (
                          <button
                            key={st.stepNumber}
                            type="button"
                            onClick={() => onJumpToStep(st.idx)}
                            className={`w-full text-left p-2 rounded border transition-colors cursor-pointer space-y-1 ${
                              st.idx === currentStepIndex
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60'
                                : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-extrabold text-[#154296] dark:text-blue-400">
                                Bước {st.stepNumber}: {st.title}
                              </span>
                              <span className="text-[9.5px] font-mono text-slate-400">~{st.durationMs}ms</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-700 dark:text-slate-300 flex items-start gap-1 break-all">
                              <FileCode2 className="h-3 w-3 text-cyan-600 shrink-0 mt-0.5" />
                              <span>{st.filePath}</span>
                            </div>
                            <div className="text-[10px] font-mono bg-slate-900 text-emerald-300 px-1.5 py-1 rounded break-all">
                              {st.methodSignature}
                            </div>
                            {st.sqlOrOperation && (
                              <div className="text-[9.5px] font-mono bg-amber-50 border border-amber-200 text-amber-900 px-1.5 py-1 rounded break-all">
                                {st.sqlOrOperation}
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </>
                )}

                {inspectorTab === 'request' && (
                  <div className="space-y-2.5">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-400 mb-1">
                        Endpoint &amp; Method
                      </div>
                      <div className="p-2 rounded bg-slate-900 text-amber-300 font-mono text-[10.5px] break-all">
                        <span className="font-extrabold text-white mr-1.5">{flow.method}</span>
                        {resolvedUrl}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-400 mb-1">
                        Request Headers
                      </div>
                      <div className="p-2 rounded border border-slate-200 bg-slate-50 font-mono text-[10px] text-slate-700 space-y-0.5">
                        <div className="truncate">
                          <span className="text-slate-400">Authorization:</span> {authHeaderPreview}
                        </div>
                        <div className="truncate">
                          <span className="text-slate-400">X-Correlation-Id:</span>{' '}
                          {executionResult?.correlationId || 'Auto-generated by Gateway'}
                        </div>
                        {flow.defaultHeaders?.['Idempotency-Key'] && (
                          <div className="truncate">
                            <span className="text-slate-400">Idempotency-Key:</span> {idempotencyKey}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-extrabold uppercase text-slate-400 mb-1">
                        {inspectedStation === 'postgres'
                          ? 'SQL Queries thực thi xuống Database'
                          : 'JSON Body / Đầu vào xử lý'}
                      </div>
                      {inspectedStation === 'postgres' ? (
                        <pre className="p-2 rounded bg-slate-900 text-orange-300 font-mono text-[10px] overflow-x-auto max-h-40 whitespace-pre-wrap">
                          {inspectedSteps
                            .map((s) => s.sqlOrOperation)
                            .filter(Boolean)
                            .join('\n\n') ||
                            flow.steps
                              .map((s) => s.sqlOrOperation)
                              .filter(Boolean)
                              .join('\n\n') ||
                            '-- Không có truy vấn SQL trực tiếp'}
                        </pre>
                      ) : flow.method === 'GET' && !bodyText ? (
                        <div className="p-2 rounded bg-slate-50 border border-slate-200 font-mono text-[10.5px] text-slate-500 italic">
                          GET request không có Body JSON (truyền qua URL / Query Params).
                        </div>
                      ) : (
                        <pre className="p-2 rounded bg-slate-900 text-emerald-300 font-mono text-[10px] overflow-x-auto max-h-40">
                          {bodyText || '{}'}
                        </pre>
                      )}
                    </div>
                  </div>
                )}

                {inspectorTab === 'response' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Terminal className="h-3.5 w-3.5 text-emerald-600" />
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10.5px] font-extrabold ${
                            (executionResult?.status ?? flow.simulatedResponse.status) < 400
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          HTTP {executionResult?.status ?? flow.simulatedResponse.status}
                        </span>
                        <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {executionResult ? executionResult.mode.toUpperCase() : 'MẪU MÔ PHỎNG'}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        {executionResult ? `${executionResult.durationMs}ms` : `~${flow.steps.reduce((a, s) => a + s.durationMs, 0)}ms`}
                      </span>
                    </div>

                    <pre className="p-2.5 rounded bg-slate-900 text-emerald-300 font-mono text-[10px] overflow-auto max-h-44">
                      {JSON.stringify(executionResult?.data ?? flow.simulatedResponse.body, null, 2)}
                    </pre>

                    <button
                      type="button"
                      onClick={onExecute}
                      disabled={executionStatus === 'running'}
                      className="w-full py-1.5 rounded bg-[#154296] hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-extrabold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                      <span>
                        {executionStatus === 'running'
                          ? 'Đang gửi Request...'
                          : 'Gửi Request & Cập nhật Response'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Pan, Drag & Zoom Hint Pill (Bottom-Left) */}
          <div className="pointer-events-none hidden sm:flex absolute bottom-2.5 left-3 z-20 items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200/90 bg-white/85 backdrop-blur-xs text-[10px] font-semibold text-slate-500 shadow-2xs">
            <Move className="h-3 w-3 text-[#154296]" />
            <span>Kéo thả từng Item hoặc nền • Click Item để xem chi tiết • Cuộn chuột để thu/phóng</span>
          </div>

          {/* Floating Zoom & Layout Reset Controls (Bottom-Right) */}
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
              title="Đặt lại 100% & vị trí các Item"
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
              title="Đặt lại vị trí Item & Zoom"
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
