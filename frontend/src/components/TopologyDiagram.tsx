import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Cpu,
  Crosshair,
  Database,
  FileCode2,
  FileJson2,
  Fullscreen,
  GitCommitHorizontal,
  GripHorizontal,
  HardDrive,
  Laptop,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Move,
  Network,
  Pause,
  Play,
  RotateCcw,
  Send,
  Server,
  ServerCog,
  ShieldCheck,
  Terminal,
  Workflow,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SPEED_OPTIONS, type BackendFlowOption, type EdgeKind, type FlowStep, type SpeedMultiplier } from '../data/backendFlows';
import {
  DIAGRAM_CANVAS_H,
  DIAGRAM_CANVAS_W,
  NODE_CENTER_META,
  buildTopologyForFlow,
  computeZoneBoxes,
  getDiagramNodeInfo,
  getNodeZone,
  resolveVisualNodeForStep,
  type DiagramEdgeConfig,
  type DiagramNodeConfig,
  type DiagramNodeId,
  type DiagramZoneId,
  type FlowTopologySpec,
} from '../data/flowTopologies';
import type { ExecutionResult } from './OverviewPanel';

interface TopologyDiagramProps {
  flow: BackendFlowOption;
  currentStepIndex: number;
  selectedNodeId: BackendFlowOption['steps'][number]['nodeId'] | null;
  onSelectNode: (nodeId: BackendFlowOption['steps'][number]['nodeId']) => void;
  onJumpToStep: (idx: number) => void;
  executionStatus: 'idle' | 'running' | 'success' | 'error';
  executionResult: ExecutionResult | null;
  failedStepIndex?: number | null;
  onOpenResponseModal?: () => void;
  resolvedUrl: string;
  bodyText: string;
  authHeaderPreview: string;
  idempotencyKey: string;
  onExecute: () => void;
  isPlaying: boolean;
  speedMultiplier: SpeedMultiplier;
  onChangeSpeed: (s: SpeedMultiplier) => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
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

const KIND_COLORS: Record<EdgeKind, string> = {
  http: '#d97706',
  internal: '#1d4ed8',
  sql: '#ea580c',
  async: '#7c3aed',
  response: '#059669',
};

const ZONE_STYLES: Record<
  DiagramZoneId,
  {
    strokeLight: string;
    strokeDark: string;
    fillLight: string;
    fillDark: string;
    badgeBgLight: string;
    badgeBgDark: string;
    badgeTextLight: string;
    badgeTextDark: string;
  }
> = {
  frontend: {
    strokeLight: 'rgba(2, 132, 199, 0.45)',
    strokeDark: 'rgba(56, 189, 248, 0.45)',
    fillLight: 'rgba(14, 165, 233, 0.04)',
    fillDark: 'rgba(14, 165, 233, 0.06)',
    badgeBgLight: '#e0f2fe',
    badgeBgDark: '#0c4a6e',
    badgeTextLight: '#0369a1',
    badgeTextDark: '#bae6fd',
  },
  backend: {
    strokeLight: 'rgba(37, 99, 235, 0.42)',
    strokeDark: 'rgba(96, 165, 250, 0.42)',
    fillLight: 'rgba(37, 99, 235, 0.032)',
    fillDark: 'rgba(37, 99, 235, 0.055)',
    badgeBgLight: '#dbeafe',
    badgeBgDark: '#1e3a8a',
    badgeTextLight: '#1d4ed8',
    badgeTextDark: '#bfdbfe',
  },
  database: {
    strokeLight: 'rgba(217, 119, 6, 0.5)',
    strokeDark: 'rgba(251, 191, 36, 0.45)',
    fillLight: 'rgba(245, 158, 11, 0.045)',
    fillDark: 'rgba(245, 158, 11, 0.06)',
    badgeBgLight: '#fef3c7',
    badgeBgDark: '#78350f',
    badgeTextLight: '#b45309',
    badgeTextDark: '#fde68a',
  },
  infra: {
    strokeLight: 'rgba(124, 58, 237, 0.45)',
    strokeDark: 'rgba(167, 139, 250, 0.45)',
    fillLight: 'rgba(124, 58, 237, 0.04)',
    fillDark: 'rgba(124, 58, 237, 0.06)',
    badgeBgLight: '#ede9fe',
    badgeBgDark: '#4c1d95',
    badgeTextLight: '#6d28d9',
    badgeTextDark: '#ddd6fe',
  },
};

function computeConnector(
  fromPos: { x: number; y: number },
  toPos: { x: number; y: number },
  fromMeta: { dx: number; dy: number; radius: number },
  toMeta: { dx: number; dy: number; radius: number },
  curveOffset = 0
): { d: string; midX: number; midY: number } {
  const fx = fromPos.x + fromMeta.dx;
  const fy = fromPos.y + fromMeta.dy;
  const tx = toPos.x + toMeta.dx;
  const ty = toPos.y + toMeta.dy;

  const dx = tx - fx;
  const dy = ty - fy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  const startTrim = Math.min(fromMeta.radius, dist * 0.32);
  const endTrim = Math.min(toMeta.radius, dist * 0.32);

  const x1 = fx + ux * startTrim;
  const y1 = fy + uy * startTrim;
  const x2 = tx - ux * endTrim;
  const y2 = ty - uy * endTrim;

  if (Math.abs(curveOffset) > 1) {
    const cx = (x1 + x2) / 2 - uy * curveOffset;
    const cy = (y1 + y2) / 2 + ux * curveOffset;
    // Point on quadratic curve at t = 0.5
    const midX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
    const midY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    return {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      midX,
      midY,
    };
  }

  return {
    d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    midX: (x1 + x2) / 2,
    midY: (y1 + y2) / 2,
  };
}

function resolveActiveEdge(
  step: FlowStep | null,
  stepIdx: number,
  steps: FlowStep[],
  topology: FlowTopologySpec,
  activeNode: DiagramNodeId | null
): DiagramEdgeConfig | null {
  if (!step || !activeNode) return null;
  const wantsReturn = step.edgeKind === 'response';

  if (stepIdx === 0) {
    return (
      topology.edges.find((e) => e.from === activeNode && e.direction !== 'return') ||
      topology.edges[0] ||
      null
    );
  }

  const prevNode = resolveVisualNodeForStep(steps[stepIdx - 1], topology);

  const exactDirMatch = topology.edges.find(
    (e) =>
      e.from === prevNode &&
      e.to === activeNode &&
      (wantsReturn ? e.direction === 'return' : e.direction !== 'return')
  );
  if (exactDirMatch) return exactDirMatch;

  const exactPair = topology.edges.find((e) => e.from === prevNode && e.to === activeNode);
  if (exactPair) return exactPair;

  const dirToMatch = topology.edges.find(
    (e) =>
      e.to === activeNode &&
      (wantsReturn ? e.direction === 'return' : e.direction !== 'return')
  );
  if (dirToMatch) return dirToMatch;

  const kindMatch = topology.edges.find(
    (e) => e.to === activeNode && e.kind === (step.edgeKind || 'internal')
  );
  if (kindMatch) return kindMatch;

  return topology.edges.find((e) => e.to === activeNode) || topology.edges[0] || null;
}

function getStationHeaderIcon(nodeId: DiagramNodeId): React.ReactNode {
  switch (nodeId) {
    case 'frontend':
      return <Laptop className="h-4 w-4" />;
    case 'gateway':
      return <Network className="h-4 w-4" />;
    case 'security':
      return <ShieldCheck className="h-4 w-4" />;
    case 'dto':
      return <FileJson2 className="h-4 w-4" />;
    case 'controller':
      return <Server className="h-4 w-4" />;
    case 'service':
      return <ServerCog className="h-4 w-4" />;
    case 'intermodule':
      return <Layers className="h-4 w-4" />;
    case 'repository':
      return <HardDrive className="h-4 w-4" />;
    case 'postgres':
      return <Database className="h-4 w-4" />;
    case 'redis':
      return <Zap className="h-4 w-4" />;
    case 'kafka':
      return <Workflow className="h-4 w-4" />;
  }
}

export const TopologyDiagram: React.FC<TopologyDiagramProps> = ({
  flow,
  currentStepIndex,
  selectedNodeId,
  onSelectNode,
  onJumpToStep,
  executionStatus,
  executionResult,
  failedStepIndex,
  onOpenResponseModal,
  resolvedUrl,
  bodyText,
  authHeaderPreview,
  idempotencyKey,
  onExecute,
  isPlaying,
  speedMultiplier,
  onChangeSpeed,
  onStepBack,
  onStepForward,
  onReset,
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
  const [directionFilter, setDirectionFilter] = useState<'all' | 'outbound' | 'return'>('all');

  // Build bespoke topology per flow/model
  const topology = useMemo(() => buildTopologyForFlow(flow), [flow]);

  // Pan & Zoom canvas state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  // Per-flow custom dragged positions (resets automatically per unique flow unless dragged by user)
  const [positionsByFlow, setPositionsByFlow] = useState<
    Record<string, Partial<Record<DiagramNodeId, { x: number; y: number }>>>
  >({});
  const [edgeCurvesByFlow, setEdgeCurvesByFlow] = useState<Record<string, Record<string, number>>>({});
  const [draggingNode, setDraggingNode] = useState<DiagramNodeId | null>(null);
  const [draggingZone, setDraggingZone] = useState<DiagramZoneId | null>(null);
  const [draggingEdge, setDraggingEdge] = useState<string | null>(null);
  const [inspectedNode, setInspectedNode] = useState<DiagramNodeId | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'steps' | 'request' | 'response'>('steps');

  // Floating Inspector Card position, size & zoom state
  const [cardPos, setCardPos] = useState<{ x: number; y: number }>({ x: 14, y: 12 });
  const [cardSize, setCardSize] = useState<{ w: number; h: number }>({ w: 400, h: 360 });
  const [cardZoom, setCardZoom] = useState<number>(1);
  const [cardMaximized, setCardMaximized] = useState(false);
  const [isDraggingCard, setIsDraggingCard] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const diagramRootRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const nodeDragRef = useRef<{
    nodeId: DiagramNodeId;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const zoneDragRef = useRef<{
    zone: DiagramZoneId;
    startClientX: number;
    startClientY: number;
    origPositions: Partial<Record<DiagramNodeId, { x: number; y: number }>>;
    moved: boolean;
  } | null>(null);

  const edgeDragRef = useRef<{
    edgeId: string;
    startClientX: number;
    startClientY: number;
    origCurve: number;
    ux: number;
    uy: number;
    moved: boolean;
  } | null>(null);

  const activeInspectedNode =
    inspectedNode && topology.nodes.some((n) => n.id === inspectedNode) ? inspectedNode : null;

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    if (!diagramRootRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await diagramRootRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      onToggleFocusMode();
    }
  };

  const packetAnimDuration = `${Math.max(0.18, Number((0.85 / speedMultiplier).toFixed(2)))}s`;

  const getNodePos = (nodeId: DiagramNodeId): { x: number; y: number } => {
    const custom = positionsByFlow[flow.id]?.[nodeId];
    if (custom) return custom;
    const found = topology.nodes.find((n) => n.id === nodeId);
    return found ? { x: found.x, y: found.y } : { x: 100, y: 100 };
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => Math.min(2.5, Math.max(0.5, Number((prev + delta).toFixed(2)))));
  };

  const getSvgInverseScale = (svgEl: SVGSVGElement): { invScaleX: number; invScaleY: number } => {
    const ctm = svgEl.getScreenCTM();
    if (ctm && ctm.a > 0 && ctm.d > 0) {
      return { invScaleX: 1 / ctm.a, invScaleY: 1 / ctm.d };
    }
    const rect = svgEl.getBoundingClientRect();
    const uniformScale = Math.min(rect.width / DIAGRAM_CANVAS_W, rect.height / DIAGRAM_CANVAS_H);
    const inv = uniformScale > 0 ? 1 / uniformScale : 1;
    return { invScaleX: inv, invScaleY: inv };
  };

  const handlePointerDownCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || nodeDragRef.current || zoneDragRef.current || edgeDragRef.current) return;
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const getEdgeCurveOffset = (edge: DiagramEdgeConfig): number => {
    const custom = edgeCurvesByFlow[flow.id]?.[edge.id];
    return custom !== undefined ? custom : edge.curveOffset || 0;
  };

  const handleStartEdgeDrag = (edgeId: string, e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || nodeDragRef.current || zoneDragRef.current) return;
    const edge = topology.edges.find((item) => item.id === edgeId);
    if (!edge) return;
    e.stopPropagation();

    const fp = getNodePos(edge.from);
    const tp = getNodePos(edge.to);
    const fm = NODE_CENTER_META[edge.from];
    const tm = NODE_CENTER_META[edge.to];
    const dx = tp.x + tm.dx - (fp.x + fm.dx);
    const dy = tp.y + tm.dy - (fp.y + fm.dy);
    const dist = Math.hypot(dx, dy) || 1;

    edgeDragRef.current = {
      edgeId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origCurve: getEdgeCurveOffset(edge),
      ux: dx / dist,
      uy: dy / dist,
      moved: false,
    };
    setDraggingEdge(edgeId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const handleStartZoneDrag = (zone: DiagramZoneId, e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || nodeDragRef.current) return;
    e.stopPropagation();
    const origPositions: Partial<Record<DiagramNodeId, { x: number; y: number }>> = {};
    for (const n of topology.nodes) {
      if (getNodeZone(n.id) === zone) {
        origPositions[n.id] = getNodePos(n.id);
      }
    }
    zoneDragRef.current = {
      zone,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPositions,
      moved: false,
    };
    setDraggingZone(zone);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const handleStartNodeDrag = (nodeId: DiagramNodeId, e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const currentPos = getNodePos(nodeId);
    nodeDragRef.current = {
      nodeId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: currentPos.x,
      origY: currentPos.y,
      moved: false,
    };
    setDraggingNode(nodeId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    // 1. Free Dragging for Individual Diagram Nodes (Unbounded across SVG)
    if (nodeDragRef.current && svgRef.current) {
      const ctx = nodeDragRef.current;
      const dxPx = e.clientX - ctx.startClientX;
      const dyPx = e.clientY - ctx.startClientY;
      if (!ctx.moved && Math.abs(dxPx) + Math.abs(dyPx) > 4) {
        ctx.moved = true;
      }
      if (ctx.moved) {
        const { invScaleX, invScaleY } = getSvgInverseScale(svgRef.current);
        const nextX = Math.round(ctx.origX + dxPx * invScaleX);
        const nextY = Math.round(ctx.origY + dyPx * invScaleY);
        setPositionsByFlow((prev) => ({
          ...prev,
          [flow.id]: {
            ...prev[flow.id],
            [ctx.nodeId]: { x: nextX, y: nextY },
          },
        }));
      }
      return;
    }

    // 1b. Group Dragging for Architectural Zone Frames (moves all child nodes together)
    if (zoneDragRef.current && svgRef.current) {
      const ctx = zoneDragRef.current;
      const dxPx = e.clientX - ctx.startClientX;
      const dyPx = e.clientY - ctx.startClientY;
      if (!ctx.moved && Math.abs(dxPx) + Math.abs(dyPx) > 3) {
        ctx.moved = true;
      }
      if (ctx.moved) {
        const { invScaleX, invScaleY } = getSvgInverseScale(svgRef.current);
        const deltaX = Math.round(dxPx * invScaleX);
        const deltaY = Math.round(dyPx * invScaleY);
        setPositionsByFlow((prev) => {
          const nextFlowPos = { ...prev[flow.id] };
          for (const [id, orig] of Object.entries(ctx.origPositions)) {
            if (orig) {
              nextFlowPos[id as DiagramNodeId] = {
                x: orig.x + deltaX,
                y: orig.y + deltaY,
              };
            }
          }
          return {
            ...prev,
            [flow.id]: nextFlowPos,
          };
        });
      }
      return;
    }

    // 1c. Curve Dragging for Individual Wires & Labels
    if (edgeDragRef.current && svgRef.current) {
      const ctx = edgeDragRef.current;
      const dxPx = e.clientX - ctx.startClientX;
      const dyPx = e.clientY - ctx.startClientY;
      if (!ctx.moved && Math.abs(dxPx) + Math.abs(dyPx) > 2) {
        ctx.moved = true;
      }
      if (ctx.moved) {
        const { invScaleX, invScaleY } = getSvgInverseScale(svgRef.current);
        const dxSvg = dxPx * invScaleX;
        const dySvg = dyPx * invScaleY;
        const normalShift = -ctx.uy * dxSvg + ctx.ux * dySvg;
        const nextCurve = Math.round(Math.max(-340, Math.min(340, ctx.origCurve + normalShift * 2)));
        setEdgeCurvesByFlow((prev) => ({
          ...prev,
          [flow.id]: {
            ...prev[flow.id],
            [ctx.edgeId]: nextCurve,
          },
        }));
      }
      return;
    }

    // 2. Canvas Background Panning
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
        const mappedNode = ctx.nodeId === 'dto' ? 'controller' : ctx.nodeId;
        onSelectNode(mappedNode);
        setInspectedNode(ctx.nodeId);
      }
      nodeDragRef.current = null;
      setDraggingNode(null);
      return;
    }

    if (zoneDragRef.current) {
      zoneDragRef.current = null;
      setDraggingZone(null);
      return;
    }

    if (edgeDragRef.current) {
      edgeDragRef.current = null;
      setDraggingEdge(null);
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
    setPositionsByFlow((prev) => {
      const copy = { ...prev };
      delete copy[flow.id];
      return copy;
    });
    setEdgeCurvesByFlow((prev) => {
      const copy = { ...prev };
      delete copy[flow.id];
      return copy;
    });
  };

  // Drag Floating Inspector Card freely over Canvas
  const handleStartCardDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || cardMaximized) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origPos = { ...cardPos };
    setIsDraggingCard(true);

    const onMove = (ev: PointerEvent) => {
      const wrapRect = canvasWrapRef.current?.getBoundingClientRect();
      const maxX = wrapRect ? Math.max(40, wrapRect.width - 140) : 900;
      const maxY = wrapRect ? Math.max(40, wrapRect.height - 60) : 500;
      setCardPos({
        x: Math.max(0, Math.min(maxX, origPos.x + (ev.clientX - startX))),
        y: Math.max(0, Math.min(maxY, origPos.y + (ev.clientY - startY))),
      });
    };

    const onUp = () => {
      setIsDraggingCard(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Resize Floating Inspector Card freely via corner grip
  const handleStartCardResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (cardMaximized) setCardMaximized(false);
    const startX = e.clientX;
    const startY = e.clientY;
    const origSize = { ...cardSize };

    const onMove = (ev: PointerEvent) => {
      const wrapRect = canvasWrapRef.current?.getBoundingClientRect();
      const maxW = wrapRect ? Math.max(320, wrapRect.width - cardPos.x - 12) : 760;
      const maxH = wrapRect ? Math.max(240, wrapRect.height - cardPos.y - 12) : 640;
      setCardSize({
        w: Math.max(290, Math.min(maxW, origSize.w + (ev.clientX - startX))),
        h: Math.max(220, Math.min(maxH, origSize.h + (ev.clientY - startY))),
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activeStep: FlowStep | null =
    currentStepIndex >= 0 && currentStepIndex < flow.steps.length
      ? flow.steps[currentStepIndex]
      : null;

  const activeDiagramNode: DiagramNodeId | null = activeStep
    ? resolveVisualNodeForStep(activeStep, topology)
    : null;

  const failedDiagramNode: DiagramNodeId | null =
    executionStatus === 'error'
      ? failedStepIndex !== null && failedStepIndex !== undefined && flow.steps[failedStepIndex]
        ? resolveVisualNodeForStep(flow.steps[failedStepIndex], topology)
        : activeDiagramNode
      : null;

  const visitedDiagramNodes = new Set(
    (currentStepIndex >= 0 ? flow.steps.slice(0, currentStepIndex + 1) : []).map((s) =>
      resolveVisualNodeForStep(s, topology)
    )
  );

  const selectedDiagramNode: DiagramNodeId | null = activeInspectedNode
    ? activeInspectedNode
    : selectedNodeId && topology.nodes.some((n) => n.id === selectedNodeId)
    ? selectedNodeId
    : null;

  const activeEdgeConfig = resolveActiveEdge(
    activeStep,
    currentStepIndex,
    flow.steps,
    topology,
    activeDiagramNode
  );

  const zoneBoxes = useMemo(() => {
    return computeZoneBoxes(topology.nodes, getNodePos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topology, positionsByFlow, flow.id]);

  const renderedEdges = useMemo(() => {
    return topology.edges.map((edge) => {
      const customCurve = edgeCurvesByFlow[flow.id]?.[edge.id];
      const p = computeConnector(
        getNodePos(edge.from),
        getNodePos(edge.to),
        NODE_CENTER_META[edge.from],
        NODE_CENTER_META[edge.to],
        customCurve !== undefined ? customCurve : edge.curveOffset || 0
      );
      return { ...edge, ...p };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topology, positionsByFlow, edgeCurvesByFlow, flow.id]);

  const activePacketPath = useMemo(() => {
    if (!activeStep || !activeEdgeConfig) return null;

    if (currentStepIndex > 0 && activeStep.edgeKind !== 'response') {
      const prevNode = resolveVisualNodeForStep(flow.steps[currentStepIndex - 1], topology);
      if (
        prevNode === 'security' &&
        activeDiagramNode === 'controller' &&
        topology.nodes.some((n) => n.id === 'dto') &&
        !topology.edges.some((e) => e.from === 'security' && e.to === 'controller')
      ) {
        const pts = (['security', 'dto', 'controller'] as DiagramNodeId[]).map((id) => {
          const p = getNodePos(id);
          const m = NODE_CENTER_META[id];
          return `${(p.x + m.dx).toFixed(1)} ${(p.y + m.dy).toFixed(1)}`;
        });
        return {
          d: `M ${pts.join(' L ')}`,
          kind: activeStep.edgeKind || 'internal',
        };
      }
    }

    const found = renderedEdges.find((e) => e.id === activeEdgeConfig.id);
    if (!found) return null;
    return {
      d: found.d,
      kind: activeStep.edgeKind || found.kind,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStep, activeEdgeConfig, currentStepIndex, activeDiagramNode, renderedEdges, topology, positionsByFlow, flow.id]);

  const primaryStroke = darkMode ? '#60a5fa' : '#154296';
  const fillTint = darkMode ? '#1e3a8a' : '#dbeafe';
  const fillLight = darkMode ? '#172554' : '#eff6ff';
  const faceBright = darkMode ? '#0f172a' : '#ffffff';
  const labelColor = darkMode ? '#e2e8f0' : '#0f172a';
  const subLabelColor = darkMode ? '#94a3b8' : '#475569';

  const nodeHighlight = (nodeId: DiagramNodeId) => {
    if (failedDiagramNode === nodeId) return '#dc2626';
    if (activeDiagramNode === nodeId) return '#2563eb';
    if (selectedDiagramNode === nodeId || draggingNode === nodeId) return '#d97706';
    if (visitedDiagramNodes.has(nodeId)) return '#059669';
    return primaryStroke;
  };

  // Steps matching the inspected diagram node
  const inspectedMeta = activeInspectedNode ? getDiagramNodeInfo(activeInspectedNode, flow) : null;
  const inspectedSteps = useMemo(() => {
    if (!activeInspectedNode) return [];
    return flow.steps
      .map((s, idx) => ({ ...s, idx }))
      .filter((s) => {
        const mapped = resolveVisualNodeForStep(s, topology);
        if (activeInspectedNode === 'controller' && mapped === 'dto') return true;
        return mapped === activeInspectedNode;
      });
  }, [activeInspectedNode, flow.steps, topology]);

  return (
    <div
      ref={diagramRootRef}
      className={`relative border flex flex-col h-full overflow-hidden ${
        darkMode
          ? 'bg-[#0b1220] border-slate-700 blueprint-grid-dark'
          : 'bg-white border-slate-300 blueprint-grid'
      }`}
    >
      {/* Top Bar: Switcher + Model/Architecture Tag + Focus Mode */}
      <div className="px-3 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-1 p-0.5 rounded bg-slate-100/80 dark:bg-slate-800/40 border border-slate-300/80 shrink-0">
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
              <span>Mạng Backend</span>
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

          <div
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded border border-indigo-200 bg-indigo-50/90 text-indigo-800 text-[10px] font-extrabold uppercase tracking-wider truncate"
            title={topology.layoutTitle}
          >
            <Activity className="h-3 w-3 shrink-0" />
            <span>{topology.modelTag}</span>
            <span className="font-mono font-semibold text-indigo-600">
              ({topology.nodes.length} nodes)
            </span>
          </div>
        </div>

        {/* Active Step Pill + Direction Tag + Quick Run/Speed + Focus Mode + Native Fullscreen */}
        <div className="flex items-center gap-1.5 min-w-0">
          {activeStep ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`px-1.5 py-1 rounded text-[9.5px] font-extrabold uppercase shrink-0 border ${
                  activeStep.edgeKind === 'response'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-amber-50 border-amber-300 text-amber-800'
                }`}
              >
                {activeStep.edgeKind === 'response' ? '← Luồng về' : '→ Luồng đi'}
              </span>
              <div className="px-2.5 py-1 rounded border border-blue-300 bg-blue-50 text-[#154296] text-[11px] font-mono font-bold truncate max-w-[230px]">
                [{activeStep.stepNumber}/{flow.steps.length}] {activeStep.title}
              </div>
            </div>
          ) : (
            <div className="px-2.5 py-1 rounded border border-slate-200 bg-white/90 text-slate-500 text-[11px] font-mono truncate">
              {flow.method} {flow.endpointTemplate}
            </div>
          )}

          {/* Quick Run + Speed Pill always reachable at Diagram Top Bar */}
          <div className="flex items-center border border-blue-300 bg-white rounded overflow-hidden shrink-0 shadow-2xs">
            <select
              value={speedMultiplier}
              onChange={(e) => onChangeSpeed(Number(e.target.value) as SpeedMultiplier)}
              className="px-1.5 py-1 text-[10px] font-mono font-extrabold text-slate-700 bg-slate-50 border-r border-slate-200 cursor-pointer focus:outline-none"
              title="Tốc độ chạy (0.25x - 5x)"
            >
              {SPEED_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onExecute}
              disabled={isPlaying}
              className="px-2.5 py-1 bg-[#154296] hover:bg-blue-700 disabled:opacity-65 text-white text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors"
              title="Chạy mô phỏng luồng & gửi Request"
            >
              {isPlaying ? <Pause className="h-3 w-3 animate-pulse" /> : <Play className="h-3 w-3 fill-current" />}
              <span>{isPlaying ? 'ĐANG CHẠY' : 'RUN'}</span>
            </button>
          </div>

          {executionResult && onOpenResponseModal && (
            <button
              type="button"
              onClick={onOpenResponseModal}
              className={`px-2.5 py-1 rounded border text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                executionStatus === 'error'
                  ? 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700'
                  : 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
              }`}
              title="Mở bảng kết quả Response JSON & Chi tiết HTTP"
            >
              <FileJson2 className="h-3.5 w-3.5" />
              <span>Response ({executionResult.status || 'ERR'})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFocusMode}
            className={`px-2 py-1 rounded border text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
              isFocusMode
                ? 'bg-[#154296] text-white border-[#154296]'
                : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400 hover:text-[#154296]'
            }`}
            title={isFocusMode ? 'Khôi phục các thanh điều khiển' : 'Mở rộng Sơ đồ (Ẩn tất cả các bar)'}
          >
            {isFocusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFocusMode ? 'Thu nhỏ' : 'Mở rộng'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className={`p-1 rounded border text-[10px] font-extrabold uppercase flex items-center cursor-pointer transition-colors shrink-0 ${
              isFullscreen
                ? 'bg-[#154296] text-white border-[#154296]'
                : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400 hover:text-[#154296]'
            }`}
            title={isFullscreen ? 'Thoát Toàn màn hình (Esc)' : 'Xem Toàn màn hình (Fullscreen)'}
          >
            <Fullscreen className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Direction Filter & Visual Legend Bar (Luồng Đi vs Luồng Về) */}
      {viewMode === 'network' && (
        <div className="px-3 pb-1.5 flex flex-wrap items-center justify-between gap-2 z-10">
          {executionStatus === 'error' && executionResult && (
            <div className="w-full px-3 py-1.5 rounded border border-rose-300 bg-rose-50 dark:bg-rose-950/60 dark:border-rose-700 text-rose-900 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2 text-[11px] font-bold min-w-0">
                <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span className="truncate">
                  DỪNG TẠI BƯỚC #{executionResult.failedStepNumber ?? currentStepIndex + 1} (
                  {executionResult.failedNodeId || failedDiagramNode || 'backend'}):{' '}
                  {executionResult.errorMessage || `HTTP ${executionResult.status}`}
                </span>
              </div>
              {onOpenResponseModal && (
                <button
                  type="button"
                  onClick={onOpenResponseModal}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-extrabold uppercase cursor-pointer shrink-0"
                >
                  Xem Bảng Response
                </button>
              )}
            </div>
          )}
          <div className="inline-flex items-center gap-1 bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setDirectionFilter('all')}
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer transition-colors ${
                directionFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Đi + Về
            </button>
            <button
              type="button"
              onClick={() => {
                setDirectionFilter('outbound');
                const firstOut = flow.steps.findIndex((s) => s.edgeKind !== 'response');
                if (firstOut >= 0 && activeStep?.edgeKind === 'response') onJumpToStep(firstOut);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer transition-colors flex items-center gap-1 ${
                directionFilter === 'outbound'
                  ? 'bg-blue-600 text-white'
                  : 'text-blue-700 hover:bg-blue-50'
              }`}
              title="Chỉ làm nổi bật Luồng Đi (Request vào Gateway → Backend → DB)"
            >
              <span>→ Luồng Đi (Request)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDirectionFilter('return');
                const respIdx = flow.steps.findIndex((s) => s.edgeKind === 'response');
                if (respIdx >= 0) onJumpToStep(respIdx);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer transition-colors flex items-center gap-1 ${
                directionFilter === 'return'
                  ? 'bg-emerald-600 text-white'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
              title="Chỉ làm nổi bật Luồng Về (DB Result → Controller → Response trả Frontend)"
            >
              <span>← Luồng Về (Response)</span>
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-3 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-white/85 dark:bg-slate-900/80 px-2.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-blue-600 inline-block relative" />
              <span>Luồng Đi (Request / SQL)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 border-t-2 border-dashed border-emerald-500 inline-block" />
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">Luồng Về (DB Result / JSON Response)</span>
            </span>
          </div>
        </div>
      )}

      {/* VIEW 1: PER-FLOW GRANULAR BACKEND TOPOLOGY */}
      {viewMode === 'network' ? (
        <div
          ref={canvasWrapRef}
          onWheel={handleWheelZoom}
          onPointerDown={handlePointerDownCanvas}
          onPointerMove={handlePointerMoveCanvas}
          onPointerUp={handlePointerUpCanvas}
          onPointerCancel={handlePointerUpCanvas}
          onDoubleClick={handleResetView}
          className={`relative flex-1 overflow-hidden flex items-center justify-center p-2 touch-none ${
            draggingNode || draggingZone || draggingEdge || isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: isPanning || draggingNode || draggingZone || draggingEdge ? 'none' : 'transform 0.12s ease-out',
            }}
            className="w-full h-full flex items-center justify-center"
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${DIAGRAM_CANVAS_W} ${DIAGRAM_CANVAS_H}`}
              style={{ overflow: 'visible' }}
              className="w-full h-full min-w-[680px] max-h-full select-none overflow-visible"
            >
              <defs>
                <marker id="iso-arrow-muted" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                  <path d="M 0 0.5 L 6 3 L 0 5.5 z" fill="#93c5fd" />
                </marker>
                <marker id="iso-arrow-error" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                  <path d="M 0 0.5 L 6.5 3.5 L 0 6.5 z" fill="#dc2626" />
                </marker>
                {Object.entries(KIND_COLORS).map(([k, color]) => (
                  <marker key={k} id={`iso-arrow-${k}`} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                    <path d="M 0 0.5 L 6.5 3.5 L 0 6.5 z" fill={color} />
                  </marker>
                ))}
              </defs>

              {/* Layer 0: Dynamic Architectural Zone Boundaries (Frontend | Backend | Database | Cache & Kafka) */}
              {zoneBoxes.map((box) => {
                const st = ZONE_STYLES[box.zone];
                const isZoneDragging = draggingZone === box.zone;
                const stroke = darkMode ? st.strokeDark : st.strokeLight;
                const fill = darkMode ? st.fillDark : st.fillLight;
                const badgeBg = darkMode ? st.badgeBgDark : st.badgeBgLight;
                const badgeText = darkMode ? st.badgeTextDark : st.badgeTextLight;
                const pillW = Math.round(box.title.length * 6.3 + 34);
                return (
                  <g
                    key={`zone-${box.zone}`}
                    onPointerDown={(e) => handleStartZoneDrag(box.zone, e)}
                    className={isZoneDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  >
                    <rect
                      x={box.x}
                      y={box.y}
                      width={box.w}
                      height={box.h}
                      rx={14}
                      ry={14}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isZoneDragging ? 2.4 : 1.6}
                      strokeDasharray={isZoneDragging ? undefined : '6 4'}
                    />
                    <rect
                      x={box.x + 14}
                      y={box.y - 10}
                      width={pillW}
                      height={20}
                      rx={6}
                      fill={badgeBg}
                      stroke={stroke}
                      strokeWidth={isZoneDragging ? 1.8 : 1.2}
                    />
                    <text
                      x={box.x + 22}
                      y={box.y + 3.2}
                      textAnchor="start"
                      fontSize="9.5"
                      fontWeight="800"
                      fontFamily="JetBrains Mono"
                      fill={badgeText}
                      style={{ pointerEvents: 'none' }}
                    >
                      {`⠿ ${box.title}`}
                    </text>
                  </g>
                );
              })}

              {/* Layer 1: Base Per-Flow Links (Draggable Outbound Request vs Dashed Emerald Return) */}
              {renderedEdges.map((edge) => {
                const isResponse = edge.direction === 'return' || edge.kind === 'response';
                const isAsyncEdge = edge.kind === 'async';
                const isHttpEdge = edge.kind === 'http';
                const isSqlEdge = edge.kind === 'sql';
                const isEdgeDragging = draggingEdge === edge.id;
                const dimmed =
                  (directionFilter === 'outbound' && isResponse) ||
                  (directionFilter === 'return' && !isResponse);

                const strokeCol = isResponse
                  ? '#10b981'
                  : isAsyncEdge
                  ? '#8b5cf6'
                  : isHttpEdge
                  ? '#f59e0b'
                  : isSqlEdge
                  ? '#f97316'
                  : '#60a5fa';

                return (
                  <g
                    key={edge.id}
                    onPointerDown={(e) => handleStartEdgeDrag(edge.id, e)}
                    className={isEdgeDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  >
                    <path d={edge.d} fill="none" stroke="transparent" strokeWidth={14} />
                    <path
                      d={edge.d}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={isEdgeDragging ? '3' : isResponse ? '2.1' : '1.9'}
                      strokeDasharray={isResponse || isAsyncEdge || edge.dashed ? '6 4' : undefined}
                      markerEnd={
                        isResponse
                          ? 'url(#iso-arrow-response)'
                          : isAsyncEdge
                          ? 'url(#iso-arrow-async)'
                          : isHttpEdge
                          ? 'url(#iso-arrow-http)'
                          : isSqlEdge
                          ? 'url(#iso-arrow-sql)'
                          : 'url(#iso-arrow-internal)'
                      }
                      opacity={isEdgeDragging ? 1 : dimmed ? 0.14 : isResponse ? 0.92 : 0.85}
                    />
                  </g>
                );
              })}

              {/* Layer 2: Active Step Animated Marching Edge + Travelling Packet (Turns Crimson on Error Stop) */}
              {activePacketPath && (
                <g style={{ pointerEvents: 'none' }}>
                  <path
                    d={activePacketPath.d}
                    fill="none"
                    stroke={executionStatus === 'error' ? '#dc2626' : KIND_COLORS[activePacketPath.kind]}
                    strokeWidth="3.2"
                    className={executionStatus === 'error' ? undefined : 'animate-dash-march'}
                    markerEnd={
                      executionStatus === 'error'
                        ? 'url(#iso-arrow-error)'
                        : `url(#iso-arrow-${activePacketPath.kind})`
                    }
                  />
                  {executionStatus !== 'error' && (
                    <>
                      <circle r="6.5" fill={KIND_COLORS[activePacketPath.kind]} opacity="0.28">
                        <animateMotion dur={packetAnimDuration} repeatCount="indefinite" path={activePacketPath.d} />
                      </circle>
                      <circle
                        r="4"
                        fill="#ffffff"
                        stroke={KIND_COLORS[activePacketPath.kind]}
                        strokeWidth="2.4"
                      >
                        <animateMotion dur={packetAnimDuration} repeatCount="indefinite" path={activePacketPath.d} />
                      </circle>
                    </>
                  )}
                </g>
              )}

              {/* Layer 3: Draggable Edge Info Pills rendered ABOVE all wires & packets */}
              {renderedEdges.map((edge) => {
                if (!edge.label) return null;
                const isResponse = edge.direction === 'return' || edge.kind === 'response';
                const isAsyncEdge = edge.kind === 'async';
                const isActiveEdge = activeEdgeConfig?.id === edge.id;
                const isEdgeDragging = draggingEdge === edge.id;
                const dimmed =
                  (directionFilter === 'outbound' && isResponse) ||
                  (directionFilter === 'return' && !isResponse);
                const strokeCol = isEdgeDragging
                  ? '#d97706'
                  : isActiveEdge
                  ? KIND_COLORS[activeStep?.edgeKind || edge.kind]
                  : isResponse
                  ? '#10b981'
                  : isAsyncEdge
                  ? '#8b5cf6'
                  : '#3b82f6';
                const pillWidth = Math.max(64, Math.round(edge.label.length * 5.8 + 16));
                return (
                  <g
                    key={`lbl-${edge.id}`}
                    transform={`translate(${edge.midX.toFixed(1)}, ${edge.midY.toFixed(1)})`}
                    opacity={isEdgeDragging ? 1 : dimmed ? 0.15 : 1}
                    onPointerDown={(e) => handleStartEdgeDrag(edge.id, e)}
                    className={isEdgeDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  >
                    <rect
                      x={(-pillWidth / 2).toFixed(1)}
                      y="-9.5"
                      width={pillWidth}
                      height="17"
                      rx="4.5"
                      fill={isResponse ? (darkMode ? '#064e3b' : '#ecfdf5') : darkMode ? '#0f172a' : '#ffffff'}
                      fillOpacity={1}
                      stroke={strokeCol}
                      strokeWidth={isActiveEdge || isEdgeDragging ? '1.7' : '1.1'}
                    />
                    <text
                      x="0"
                      y="2.5"
                      textAnchor="middle"
                      fontSize="8.5"
                      fontFamily="JetBrains Mono"
                      fontWeight="800"
                      fill={isResponse ? (darkMode ? '#a7f3d0' : '#065f46') : darkMode ? '#f1f5f9' : '#1e293b'}
                      style={{ pointerEvents: 'none' }}
                    >
                      {edge.label}
                    </text>
                  </g>
                );
              })}

              {/* Granular Draggable Nodes Specific to This Flow */}
              {topology.nodes.map((node) => {
                const pos = getNodePos(node.id);
                const isAct = activeDiagramNode === node.id;
                const isInspected = activeInspectedNode === node.id || selectedDiagramNode === node.id;
                const stroke = nodeHighlight(node.id);
                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onPointerDown={(e) => handleStartNodeDrag(node.id, e)}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className={draggingNode === node.id ? 'cursor-grabbing' : 'cursor-grab'}
                  >
                    <BlueprintNodeShape
                      node={node}
                      stroke={stroke}
                      fillTint={fillTint}
                      fillLight={fillLight}
                      faceBright={faceBright}
                      labelColor={labelColor}
                      subLabelColor={subLabelColor}
                      isActiveOrInspected={isAct || isInspected}
                      isErrorNode={failedDiagramNode === node.id}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* ── DRAGGABLE & RESIZABLE / ZOOMABLE ITEM INSPECTOR CARD ── */}
          {activeInspectedNode && inspectedMeta && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              style={
                cardMaximized
                  ? { left: '12px', top: '10px', right: '12px', bottom: '46px' }
                  : {
                      left: `${cardPos.x}px`,
                      top: `${cardPos.y}px`,
                      width: `${cardSize.w}px`,
                      height: `${cardSize.h}px`,
                    }
              }
              className={`absolute z-30 flex flex-col rounded border shadow-2xl overflow-hidden ${
                darkMode
                  ? 'bg-[#0f172a]/96 border-blue-500/70 text-slate-100'
                  : 'bg-white/98 border-blue-500 text-slate-800 backdrop-blur-xs'
              }`}
            >
              {/* Draggable Card Header Bar */}
              <div
                onPointerDown={handleStartCardDrag}
                className={`px-3 py-2 bg-[#154296] text-white flex items-center justify-between gap-2 select-none ${
                  cardMaximized ? '' : isDraggingCard ? 'cursor-grabbing' : 'cursor-move'
                }`}
                title="Kéo thanh tiêu đề để di chuyển bảng • Dùng +/- hoặc góc phải dưới để thu phóng"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GripHorizontal className="h-3.5 w-3.5 text-blue-200 shrink-0" />
                  <div className="h-6 w-6 rounded bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                    {getStationHeaderIcon(activeInspectedNode)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{inspectedMeta.title}</div>
                    <div className="text-[9.5px] font-mono text-blue-200 truncate">{inspectedMeta.subtitle}</div>
                  </div>
                </div>

                {/* Zoom Scale + Maximize + Close Controls */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setCardZoom((z) => Math.max(0.8, Number((z - 0.1).toFixed(2))))}
                    className="p-1 rounded hover:bg-white/20 text-white cursor-pointer"
                    title="Thu nhỏ nội dung (-)"
                  >
                    <ZoomOut className="h-3 w-3" />
                  </button>
                  <span className="text-[9.5px] font-mono font-bold px-1 bg-white/15 rounded">
                    {Math.round(cardZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setCardZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                    className="p-1 rounded hover:bg-white/20 text-white cursor-pointer"
                    title="Phóng to nội dung (+)"
                  >
                    <ZoomIn className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardMaximized((m) => !m)}
                    className="p-1 rounded hover:bg-white/20 text-white cursor-pointer"
                    title={cardMaximized ? 'Thu về kích thước cửa sổ' : 'Phóng to tối đa'}
                  >
                    {cardMaximized ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectedNode(null)}
                    className="p-1 rounded hover:bg-rose-500/80 text-white cursor-pointer"
                    title="Đóng bảng chi tiết"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 3 Tabs: Chi tiết xử lý | Request | Response */}
              <div
                className={`px-2 py-1.5 border-b flex items-center gap-1 shrink-0 ${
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

              {/* Scrollable + Zoom-Scalable Tab Body */}
              <div className="flex-1 overflow-auto p-3">
                <div
                  style={{
                    fontSize: `${Math.round(12 * cardZoom)}px`,
                    transform: cardZoom !== 1 ? `scale(${cardZoom})` : undefined,
                    transformOrigin: 'top left',
                    width: cardZoom !== 1 ? `${100 / cardZoom}%` : '100%',
                  }}
                  className="space-y-2.5"
                >
                  {inspectorTab === 'steps' && (
                    <>
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                        {inspectedMeta.roleDesc}
                      </p>

                      {activeInspectedNode === 'postgres' && (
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
                          <span>Các bước xử lý tại node này</span>
                        </div>

                        {inspectedSteps.length === 0 ? (
                          <div className="text-[11px] italic text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-2 rounded border border-slate-200 dark:border-slate-700">
                            Component kiến trúc hỗ trợ luồng {flow.method} {flow.endpointTemplate}.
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
                          {activeInspectedNode === 'postgres'
                            ? 'SQL Queries thực thi xuống Database'
                            : activeInspectedNode === 'redis'
                            ? 'Redis Command (Cache / RateLimit)'
                            : activeInspectedNode === 'kafka'
                            ? 'Kafka Event Topic / Consumer'
                            : 'DTO JSON Body / Đầu vào xử lý'}
                        </div>
                        {activeInspectedNode === 'postgres' || activeInspectedNode === 'redis' || activeInspectedNode === 'kafka' ? (
                          <pre className="p-2 rounded bg-slate-900 text-orange-300 font-mono text-[10px] overflow-x-auto max-h-44 whitespace-pre-wrap">
                            {inspectedSteps
                              .map((s) => s.sqlOrOperation)
                              .filter(Boolean)
                              .join('\n\n') ||
                              flow.steps
                                .map((s) => s.sqlOrOperation)
                                .filter(Boolean)
                                .join('\n\n') ||
                              inspectedMeta.subtitle}
                          </pre>
                        ) : flow.method === 'GET' && !bodyText ? (
                          <div className="p-2 rounded bg-slate-50 border border-slate-200 font-mono text-[10.5px] text-slate-500 italic">
                            GET request không có Body JSON (truyền qua URL / Query Params).
                          </div>
                        ) : (
                          <pre className="p-2 rounded bg-slate-900 text-emerald-300 font-mono text-[10px] overflow-x-auto max-h-44">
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

                      <pre className="p-2.5 rounded bg-slate-900 text-emerald-300 font-mono text-[10px] overflow-auto max-h-52">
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

              {/* Bottom-Right Resize Corner Grip Handle */}
              {!cardMaximized && (
                <div
                  onPointerDown={handleStartCardResize}
                  className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-400 hover:text-[#154296]"
                  title="Kéo để thay đổi kích thước bảng"
                >
                  <svg viewBox="0 0 12 12" className="w-3 h-3">
                    <line x1="3" y1="11" x2="11" y2="3" stroke="currentColor" strokeWidth="1.5" />
                    <line x1="7" y1="11" x2="11" y2="7" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </div>
              )}
            </div>
          )}

          {/* Fullscreen / Focus-Mode Floating Playback & Speed Dock */}
          {(isFocusMode || isFullscreen || !showPacketStream) && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border shadow-lg backdrop-blur-xs ${
                !showPacketStream && !isFullscreen ? 'bottom-8' : 'bottom-3'
              } ${
                darkMode
                  ? 'bg-slate-900/95 border-blue-500/60 text-slate-100'
                  : 'bg-white/95 border-blue-300 text-slate-800'
              }`}
            >
              <select
                value={speedMultiplier}
                onChange={(e) => onChangeSpeed(Number(e.target.value) as SpeedMultiplier)}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-mono font-bold cursor-pointer"
                title="Chọn tốc độ chạy (0.25x - 5x)"
              >
                {SPEED_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onStepBack}
                disabled={currentStepIndex <= 0}
                className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 cursor-pointer"
                title="Lùi 1 bước"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onExecute}
                disabled={isPlaying}
                className="px-3.5 py-1 rounded bg-[#154296] hover:bg-blue-700 disabled:opacity-65 text-white text-[11px] font-extrabold uppercase flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                {isPlaying ? <Pause className="h-3 w-3 animate-pulse" /> : <Play className="h-3 w-3 fill-current" />}
                <span>{isPlaying ? 'ĐANG CHẠY' : 'RUN LUỒNG'}</span>
              </button>

              <button
                type="button"
                onClick={onStepForward}
                disabled={currentStepIndex >= flow.steps.length - 1}
                className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-[11px] font-extrabold uppercase cursor-pointer"
                title="Tiến 1 bước"
              >
                BƯỚC
              </button>

              <button
                type="button"
                onClick={onReset}
                className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                title="Đặt lại từ đầu"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Pan, Drag & Zoom Hint Pill (Bottom-Left) */}
          <div
            className={`pointer-events-none absolute bottom-2.5 left-3 z-20 items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200/90 bg-white/85 backdrop-blur-xs text-[10px] font-semibold text-slate-500 shadow-2xs max-w-[320px] ${
              isFocusMode || isFullscreen || !showPacketStream ? 'hidden xl:flex' : 'hidden sm:flex'
            }`}
          >
            <Move className="h-3 w-3 text-[#154296] shrink-0" />
            <span className="truncate">{topology.layoutTitle} • Kéo thả Node hoặc bảng Inspector</span>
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
        <div onWheel={handleWheelZoom} className="relative flex-1 overflow-auto p-4">
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              width: `${100 / zoom}%`,
            }}
            className="min-w-[680px] transition-transform duration-100"
          >
            <div className="grid grid-cols-6 gap-2 text-center mb-3">
              {[
                { label: 'Frontend', Icon: Laptop },
                { label: 'Gateway :8081', Icon: ShieldCheck },
                { label: 'Security', Icon: Lock },
                { label: 'Controller', Icon: Server },
                { label: 'Service', Icon: Cpu },
                { label: 'DB / Kafka', Icon: Database },
              ].map(({ label, Icon }) => (
                <div
                  key={label}
                  className="py-1.5 px-2 rounded border border-blue-300 bg-blue-50 text-[#154296] text-[11px] font-extrabold font-mono flex items-center justify-center gap-1.5"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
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
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[9.5px] font-extrabold uppercase px-1.5 py-0.5 rounded border ${
                          step.edgeKind === 'response'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-blue-50 border-blue-200 text-blue-700'
                        }`}
                      >
                        {step.edgeKind === 'response' ? '← Về' : '→ Đi'}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        ~{step.durationMs}ms
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── FLOATING EDGE RESTORE TABS ── */}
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

interface BlueprintNodeShapeProps {
  node: DiagramNodeConfig;
  stroke: string;
  fillTint: string;
  fillLight: string;
  faceBright: string;
  labelColor: string;
  subLabelColor: string;
  isActiveOrInspected: boolean;
  isErrorNode?: boolean;
}

const BlueprintNodeShape: React.FC<BlueprintNodeShapeProps> = ({
  node,
  stroke,
  fillTint,
  fillLight,
  faceBright,
  labelColor,
  subLabelColor,
  isActiveOrInspected,
  isErrorNode = false,
}) => {
  const center = NODE_CENTER_META[node.id];

  return (
    <>
      {(isActiveOrInspected || isErrorNode) && (
        <ellipse
          cx={center.dx}
          cy={center.dy + 6}
          rx={center.radius + 14}
          ry={Math.round(center.radius * 0.72)}
          fill={isErrorNode ? 'rgba(220, 38, 38, 0.16)' : 'rgba(37, 99, 235, 0.12)'}
          stroke={isErrorNode ? '#dc2626' : '#2563eb'}
          strokeWidth={isErrorNode ? 2 : 1.2}
          strokeDasharray="4 3"
        />
      )}
      {isErrorNode && (
        <g transform={`translate(${center.dx}, -26)`}>
          <rect x="-36" y="-9" width="72" height="16" rx="4" fill="#dc2626" />
          <text
            x="0"
            y="2"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="900"
            fontFamily="JetBrains Mono"
            fill="#ffffff"
          >
            ✖ LỖI LUỒNG
          </text>
        </g>
      )}

      {/* 1. FRONTEND LAPTOP */}
      {node.id === 'frontend' && (
        <>
          <polygon points="24,0 78,-20 78,24 24,44" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="29,5 73,-12 73,19 29,36" fill={fillTint} stroke={stroke} strokeWidth="1" />
          <circle cx="34" cy="7" r="1.4" fill="#ef4444" />
          <circle cx="39" cy="5" r="1.4" fill="#f59e0b" />
          <circle cx="44" cy="3" r="1.4" fill="#10b981" />
          <line x1="34" y1="15" x2="62" y2="5" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="34" y1="22" x2="54" y2="14" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          <polygon points="24,44 78,24 106,40 52,60" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="24,44 52,60 52,66 24,50" fill={fillTint} stroke={stroke} strokeWidth="1.5" />
          <polygon points="52,60 106,40 106,46 52,66" fill={fillTint} stroke={stroke} strokeWidth="1.5" />
        </>
      )}

      {/* 2. API GATEWAY ROUTER CHASSIS */}
      {node.id === 'gateway' && (
        <>
          <polygon points="6,24 44,8 82,24 44,40" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="6,24 44,40 44,54 6,38" fill={fillTint} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="44,40 82,24 82,38 44,54" fill={faceBright} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <path d="M 30 24 L 58 24 M 52 20 L 58 24 L 52 28" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <rect x="14" y="33" width="4.5" height="3.5" rx="0.7" fill="#10b981" />
          <rect x="21" y="36" width="4.5" height="3.5" rx="0.7" fill="#2563eb" />
          <rect x="28" y="39" width="4.5" height="3.5" rx="0.7" fill="#f59e0b" />
        </>
      )}

      {/* 3. SECURITY SHIELD & LOCK */}
      {node.id === 'security' && (
        <>
          <polygon points="10,44 42,30 74,44 42,58" fill={fillTint} stroke={stroke} strokeWidth="1.6" />
          <path
            d="M 42 -4 L 62 5 L 62 22 C 62 34 52 43 42 47 C 32 43 22 34 22 22 L 22 5 Z"
            fill={fillLight}
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <rect x="34" y="21" width="16" height="12" rx="2" fill={faceBright} stroke="#059669" strokeWidth="1.7" />
          <path d="M 37 21 L 37 16 A 5 5 0 0 1 47 16 L 47 21" fill="none" stroke="#059669" strokeWidth="1.7" />
        </>
      )}

      {/* 4. DTO VALIDATION & REQUEST MAPPING CARD */}
      {node.id === 'dto' && (
        <>
          <polygon points="10,16 52,0 82,18 40,34" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="10,16 40,34 40,46 10,28" fill={fillTint} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="40,34 82,18 82,30 40,46" fill={faceBright} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <text x="46" y="20" textAnchor="middle" fontSize="10" fontWeight="900" fontFamily="JetBrains Mono" fill="#d97706">
            {`{DTO}`}
          </text>
          <rect x="28" y="-12" width="36" height="14" rx="4" fill="#059669" />
          <text x="46" y="-2" textAnchor="middle" fontSize="8" fontWeight="900" fontFamily="JetBrains Mono" fill="#ffffff">
            @Valid
          </text>
        </>
      )}

      {/* 5. REST CONTROLLER APPLIANCE */}
      {node.id === 'controller' && (
        <>
          <polygon points="8,18 44,2 80,18 44,34" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="8,18 44,34 44,54 8,38" fill={fillTint} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="44,34 80,18 80,38 44,54" fill={faceBright} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <rect x="22" y="-10" width="44" height="16" rx="4" fill="#1d4ed8" />
          <text x="44" y="1" textAnchor="middle" fontSize="8.5" fontWeight="900" fontFamily="JetBrains Mono" fill="#ffffff">
            @RestCtrl
          </text>
          <circle cx="17" cy="30" r="2.2" fill="#10b981" />
          <line x1="23" y1="33" x2="36" y2="39" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {/* 6. SPRING BOOT SERVICE BACKEND SERVER RACK (3-BLADE TOWER) */}
      {node.id === 'service' && (
        <>
          <polygon points="8,14 46,0 84,14 46,28" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="8,14 46,28 46,80 8,66" fill={fillTint} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="46,28 84,14 84,66 46,80" fill={faceBright} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <line x1="8" y1="32" x2="46" y2="46" stroke={stroke} strokeWidth="1.4" />
          <line x1="46" y1="46" x2="84" y2="32" stroke={stroke} strokeWidth="1.4" />
          <line x1="8" y1="49" x2="46" y2="63" stroke={stroke} strokeWidth="1.4" />
          <line x1="46" y1="63" x2="84" y2="49" stroke={stroke} strokeWidth="1.4" />
          <circle cx="16" cy="24" r="2" fill="#10b981" />
          <circle cx="16" cy="41" r="2" fill="#2563eb" />
          <circle cx="16" cy="58" r="2" fill="#f59e0b" />
          <line x1="22" y1="26" x2="38" y2="32" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="22" y1="43" x2="38" y2="49" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="22" y1="60" x2="38" y2="66" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <rect x="28" y="-12" width="36" height="17" rx="4" fill="#154296" stroke="#ffffff" strokeWidth="1.3" />
          <text x="46" y="0" textAnchor="middle" fontSize="9.5" fontWeight="900" fontFamily="JetBrains Mono" fill="#ffffff">
            &lt;/&gt;
          </text>
        </>
      )}

      {/* 7. CROSS-MODULE / LEDGER ISOMETRIC HUB */}
      {node.id === 'intermodule' && (
        <>
          <polygon points="6,24 52,4 98,24 52,44" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="6,24 52,44 52,54 6,34" fill={fillTint} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="52,44 98,24 98,34 52,54" fill={faceBright} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="37" cy="24" r="4.5" fill={faceBright} stroke={stroke} strokeWidth="1.8" />
          <circle cx="67" cy="24" r="4.5" fill={faceBright} stroke={stroke} strokeWidth="1.8" />
          <path d="M 43 24 L 61 24" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
        </>
      )}

      {/* 8. JPA REPOSITORY BRIDGE */}
      {node.id === 'repository' && (
        <>
          <polygon points="8,20 44,6 80,20 44,34" fill={fillLight} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="8,20 44,34 44,48 8,34" fill={fillTint} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="44,34 80,20 80,34 44,48" fill={faceBright} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <text x="44" y="23" textAnchor="middle" fontSize="9.5" fontWeight="900" fontFamily="JetBrains Mono" fill="#c2410c">
            JPA/ORM
          </text>
          <circle cx="16" cy="31" r="2" fill="#f97316" />
          <line x1="22" y1="33" x2="36" y2="39" stroke={stroke} strokeWidth="1.6" />
        </>
      )}

      {/* 9. POSTGRESQL 3-TIER SQL CYLINDER DATABASE */}
      {node.id === 'postgres' && (
        <>
          <path d="M 12,58 L 12,73 A 34,12 0 0,0 80,73 L 80,58 Z" fill={fillTint} stroke={stroke} strokeWidth="2" />
          <path d="M 12,38 L 12,55 A 34,12 0 0,0 80,55 L 80,38 Z" fill={faceBright} stroke={stroke} strokeWidth="2" />
          <path d="M 12,18 L 12,35 A 34,12 0 0,0 80,35 L 80,18 Z" fill={fillTint} stroke={stroke} strokeWidth="2" />
          <ellipse cx="46" cy="18" rx="34" ry="12" fill={fillLight} stroke={stroke} strokeWidth="2" />
          <text x="46" y="21.5" textAnchor="middle" fontSize="9.5" fontWeight="900" fontFamily="JetBrains Mono" fill="#c2410c">
            SQL
          </text>
          <circle cx="22" cy="32" r="2" fill="#f97316" />
          <circle cx="22" cy="52" r="2" fill="#10b981" />
          <circle cx="22" cy="70" r="2" fill="#2563eb" />
        </>
      )}

      {/* 10. REDIS IN-MEMORY CACHE + LIGHTNING */}
      {node.id === 'redis' && (
        <>
          <path d="M 12,24 L 12,52 A 30,11 0 0,0 72,52 L 72,24 Z" fill="#fef2f2" stroke="#dc2626" strokeWidth="2" />
          <ellipse cx="42" cy="24" rx="30" ry="11" fill="#fee2e2" stroke="#dc2626" strokeWidth="2" />
          <polygon
            points="44,18 35,34 42,34 38,50 51,32 43,32"
            fill="#fef3c7"
            stroke="#d97706"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </>
      )}

      {/* 11. KAFKA ASYNC EVENT BUS CLUSTER */}
      {node.id === 'kafka' && (
        <>
          <path
            d="M 24,62 C 8,62 2,50 8,38 C 10,25 24,19 38,24 C 46,8 74,8 84,25 C 100,22 112,34 108,49 C 112,59 102,67 90,67 L 28,67 Z"
            fill="#f5f3ff"
            stroke="#7c3aed"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <line x1="42" y1="42" x2="68" y2="32" stroke="#7c3aed" strokeWidth="1.8" />
          <line x1="42" y1="42" x2="68" y2="42" stroke="#7c3aed" strokeWidth="1.8" />
          <line x1="42" y1="42" x2="68" y2="52" stroke="#7c3aed" strokeWidth="1.8" />
          <circle cx="42" cy="42" r="5" fill="#ffffff" stroke="#7c3aed" strokeWidth="2" />
          <circle cx="70" cy="32" r="3.8" fill="#ffffff" stroke="#7c3aed" strokeWidth="1.8" />
          <circle cx="70" cy="42" r="3.8" fill="#ffffff" stroke="#7c3aed" strokeWidth="1.8" />
          <circle cx="70" cy="52" r="3.8" fill="#ffffff" stroke="#7c3aed" strokeWidth="1.8" />
        </>
      )}

      {/* Node Title + Subtitle */}
      <text
        x={center.dx}
        y={node.id === 'service' ? 98 : node.id === 'postgres' ? 102 : node.id === 'frontend' ? 84 : 76}
        textAnchor="middle"
        fontSize="11.5"
        fontWeight="800"
        fill={labelColor}
      >
        {node.title}
      </text>
      <text
        x={center.dx}
        y={node.id === 'service' ? 113 : node.id === 'postgres' ? 117 : node.id === 'frontend' ? 98 : 90}
        textAnchor="middle"
        fontSize="9.5"
        fontFamily="JetBrains Mono"
        fill={subLabelColor}
      >
        {node.subtitle}
      </text>
    </>
  );
};
