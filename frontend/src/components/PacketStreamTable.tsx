import React, { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  Code2,
  Cpu,
  Database,
  FileCode2,
  HardDrive,
  Laptop,
  Layers,
  Lock,
  PanelBottomClose,
  Pause,
  Play,
  RotateCcw,
  Server,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { SPEED_OPTIONS, type BackendFlowOption, type EdgeKind, type NodeId, type SpeedMultiplier } from '../data/backendFlows';
import type { ExecutionResult } from './OverviewPanel';

interface PacketStreamTableProps {
  flow: BackendFlowOption;
  currentStepIndex: number;
  isPlaying: boolean;
  speedMultiplier: SpeedMultiplier;
  onChangeSpeed: (s: SpeedMultiplier) => void;
  onPlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onJumpToStep: (idx: number) => void;
  onCollapse?: () => void;
  heightPx?: number;
  resolvedUrl: string;
  bodyText: string;
  authHeaderPreview: string;
  idempotencyKey: string;
  executionResult: ExecutionResult | null;
  darkMode: boolean;
}

const NODE_ICONS: Record<NodeId, React.ComponentType<{ className?: string }>> = {
  frontend: Laptop,
  gateway: ShieldCheck,
  security: Lock,
  controller: Server,
  service: Cpu,
  intermodule: Layers,
  repository: HardDrive,
  postgres: Database,
  redis: Zap,
  kafka: Activity,
};

const NODE_DISPLAY: Record<NodeId, string> = {
  frontend: 'Frontend (5173)',
  gateway: 'Gateway (8081)',
  security: 'Security Filter',
  controller: 'Controller (8080)',
  service: 'ServiceImpl',
  intermodule: 'Module/Ledger',
  repository: 'JPA Repository',
  postgres: 'PostgreSQL (5433)',
  redis: 'Redis (6379)',
  kafka: 'Kafka (9092)',
};

const KIND_BADGE: Record<EdgeKind, { dot: string; label: string; badgeClass: string }> = {
  http: { dot: 'bg-amber-500', label: 'HTTP Req', badgeClass: 'bg-amber-500 text-white' },
  internal: { dot: 'bg-blue-600', label: 'Service/Java', badgeClass: 'bg-blue-600 text-white' },
  sql: { dot: 'bg-orange-500', label: 'SQL / DB', badgeClass: 'bg-orange-500 text-white' },
  async: { dot: 'bg-purple-600', label: 'Redis / Kafka', badgeClass: 'bg-purple-600 text-white' },
  response: { dot: 'bg-emerald-600', label: 'Response', badgeClass: 'bg-emerald-600 text-white' },
};

export const PacketStreamTable: React.FC<PacketStreamTableProps> = ({
  flow,
  currentStepIndex,
  isPlaying,
  speedMultiplier,
  onChangeSpeed,
  onPlay,
  onStepBack,
  onStepForward,
  onReset,
  onJumpToStep,
  onCollapse,
  heightPx = 240,
  resolvedUrl,
  bodyText,
  authHeaderPreview,
  idempotencyKey,
  executionResult,
  darkMode,
}) => {
  const [modalStepIdx, setModalStepIdx] = useState<number | null>(null);
  const inspectedRow =
    modalStepIdx !== null && modalStepIdx >= 0 && modalStepIdx < flow.steps.length
      ? flow.steps[modalStepIdx]
      : null;
  // Compute cumulative time & source/target pairs for each step purely
  const rows = flow.steps.map((step, idx) => {
    const cumulativeMs = flow.steps
      .slice(0, idx + 1)
      .reduce((sum, s) => sum + s.durationMs, 0);
    const prevNode = idx === 0 ? 'frontend' : flow.steps[idx - 1].nodeId;
    const kind: EdgeKind = step.edgeKind || 'internal';
    return {
      ...step,
      idx,
      timeSec: (cumulativeMs / 1000).toFixed(3) + 's',
      sourceNode: prevNode,
      targetNode: kind === 'response' ? ('frontend' as NodeId) : step.nodeId,
      source: idx === 0 ? 'Browser Client' : NODE_DISPLAY[prevNode],
      target: kind === 'response' ? 'Browser Client' : NODE_DISPLAY[step.nodeId],
      kind,
    };
  });

  return (
    <div
      style={{ height: `${heightPx}px` }}
      className={`border flex flex-col overflow-hidden shrink-0 ${
        darkMode ? 'bg-[#0f172a] border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
      }`}
    >
      {/* Header Bar matching LUỒNG GÓI TIN in reference screenshot */}
      <div
        className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${
          darkMode ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#154296] dark:text-blue-400 flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 shrink-0" />
            <span>Luồng Gói Tin &amp; Thực Thi</span>
          </h3>
          <div className="hidden sm:flex items-center gap-3 text-[11px] font-medium text-slate-500">
            {Object.entries(KIND_BADGE).map(([k, cfg]) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
                <span>{cfg.label}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Playback Controls matching screenshot: 1x | < | ▶ PHÁT | BƯỚC | ↻ ĐẶT LẠI */}
        <div className="flex items-center gap-1.5">
          <select
            value={speedMultiplier}
            onChange={(e) => onChangeSpeed(Number(e.target.value) as SpeedMultiplier)}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-xs font-mono font-bold cursor-pointer"
            title="Chọn tốc độ chạy mô phỏng"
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
            disabled={currentStepIndex < 0}
            className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 cursor-pointer"
            title="Lùi 1 bước"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onPlay}
            disabled={isPlaying}
            className="px-3.5 py-1 rounded bg-[#154296] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? <Pause className="h-3 w-3 animate-pulse" /> : <Play className="h-3 w-3 fill-current" />}
            <span>{isPlaying ? 'ĐANG CHẠY' : 'PHÁT'}</span>
          </button>

          <button
            type="button"
            onClick={onStepForward}
            disabled={currentStepIndex >= flow.steps.length - 1}
            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-xs font-extrabold uppercase cursor-pointer"
          >
            BƯỚC
          </button>

          <button
            type="button"
            onClick={onReset}
            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-extrabold uppercase flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>ĐẶT LẠI</span>
          </button>

          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="p-1.5 ml-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              title="Thu gọn / Ẩn Thanh Luồng Gói Tin"
            >
              <PanelBottomClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Packet / Execution Step Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[760px]">
          <thead
            className={`sticky top-0 text-[10px] font-extrabold uppercase tracking-wider border-b ${
              darkMode ? 'bg-slate-900 border-slate-700 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            <tr>
              <th className="py-2 px-3 w-14">STT</th>
              <th className="py-2 px-3 w-24">THỜI GIAN</th>
              <th className="py-2 px-3 w-36">NGUỒN</th>
              <th className="py-2 px-3 w-36">ĐÍCH</th>
              <th className="py-2 px-3 w-44">FILE / LỚP</th>
              <th className="py-2 px-3">THÔNG TIN XỬ LÝ</th>
              <th className="py-2 px-3 w-20 text-right">ĐỘ TRỄ</th>
              <th className="py-2 px-3 w-24 text-center">CHI TIẾT</th>
            </tr>
          </thead>
          <tbody className={`divide-y font-mono text-[11px] ${darkMode ? 'divide-slate-800' : 'divide-slate-100'}`}>
            {rows.map((r) => {
              const isAct = r.idx === currentStepIndex;
              const badge = KIND_BADGE[r.kind];
              return (
                <tr
                  key={r.stepNumber}
                  onClick={() => {
                    onJumpToStep(r.idx);
                    setModalStepIdx(r.idx);
                  }}
                  className={`cursor-pointer transition-colors ${
                    isAct
                      ? darkMode
                        ? 'bg-blue-950/60 text-white'
                        : 'bg-blue-50/90 text-slate-900 font-semibold'
                      : darkMode
                      ? 'hover:bg-slate-800/50 text-slate-300'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <td className="py-1.5 px-3">
                    <span
                      className={`inline-flex h-5 w-5 rounded-full text-[10px] font-black items-center justify-center ${badge.badgeClass}`}
                    >
                      {r.stepNumber}
                    </span>
                  </td>
                  <td className="py-1.5 px-3 text-slate-500">{r.timeSec}</td>
                  <td className="py-1.5 px-3 truncate">
                    <span className="inline-flex items-center gap-1.5">
                      {React.createElement(NODE_ICONS[r.sourceNode], {
                        className: 'h-3 w-3 text-slate-400 shrink-0',
                      })}
                      <span>{r.source}</span>
                    </span>
                  </td>
                  <td className="py-1.5 px-3 truncate font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {React.createElement(NODE_ICONS[r.targetNode], {
                        className: 'h-3 w-3 text-[#154296] dark:text-blue-400 shrink-0',
                      })}
                      <span>{r.target}</span>
                    </span>
                  </td>
                  <td className="py-1.5 px-3 text-[#154296] dark:text-blue-400 truncate max-w-[180px]">
                    {r.filePath.split('/').pop()}
                  </td>
                  <td className="py-1.5 px-3 font-sans text-xs truncate max-w-[300px]">
                    <span className="font-mono text-[10.5px] text-slate-500 mr-1.5">{r.methodSignature}</span>
                    {r.title}
                  </td>
                  <td className="py-1.5 px-3 text-right text-slate-500">{r.durationMs} ms</td>
                  <td className="py-1.5 px-3 text-center">
                    <span className="inline-block px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#154296] font-sans text-[10px] font-extrabold hover:bg-blue-100">
                      Req/Res
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── MODAL: STEP REQUEST & RESPONSE INSPECTOR ── */}
      {inspectedRow && modalStepIdx !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setModalStepIdx(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-4xl rounded border shadow-2xl overflow-hidden flex flex-col max-h-[85vh] ${
              darkMode ? 'bg-[#0f172a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
            }`}
          >
            {/* Modal Header */}
            <div className="px-4 py-3 bg-[#154296] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-extrabold truncate">
                  Bước {inspectedRow.stepNumber}/{flow.steps.length}: {inspectedRow.title}
                </div>
                <div className="text-[11px] font-mono text-blue-200 truncate">
                  {rows[modalStepIdx]?.source} → {rows[modalStepIdx]?.target} • {inspectedRow.filePath}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalStepIdx(null)}
                className="p-1 rounded hover:bg-white/20 text-white cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              {/* Description + Method */}
              <div className={`p-3 rounded border space-y-1.5 ${darkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[#154296] dark:text-blue-400 flex items-center gap-1.5">
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span className="font-mono">{inspectedRow.filePath}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">Thời gian: ~{inspectedRow.durationMs}ms</span>
                </div>
                <div className="font-mono text-[11px] text-indigo-700 dark:text-indigo-300 font-bold">
                  {inspectedRow.methodSignature}
                </div>
                <p className="text-slate-600 dark:text-slate-300">{inspectedRow.description}</p>
              </div>

              {/* 2-Column Request vs Response Comparison */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* LEFT: REQUEST / INPUT */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-amber-600">
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Request Đầu Vào (Input)</span>
                  </div>
                  <div className="p-2 rounded bg-slate-900 text-amber-300 font-mono text-[11px] break-all">
                    <span className="font-extrabold text-white mr-1.5">{flow.method}</span>
                    {resolvedUrl}
                  </div>
                  <div className="p-2 rounded border border-slate-200 bg-slate-50 font-mono text-[10.5px] text-slate-700 space-y-0.5">
                    <div className="truncate">Authorization: {authHeaderPreview}</div>
                    {flow.defaultHeaders?.['Idempotency-Key'] && (
                      <div className="truncate">Idempotency-Key: {idempotencyKey}</div>
                    )}
                    <div className="truncate">
                      X-Correlation-Id: {executionResult?.correlationId || 'Auto-assigned'}
                    </div>
                  </div>
                  {inspectedRow.sqlOrOperation ? (
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">
                        Thao tác SQL / Cache / Kafka
                      </div>
                      <pre className="p-2.5 rounded bg-slate-900 text-orange-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                        {inspectedRow.sqlOrOperation}
                      </pre>
                    </div>
                  ) : (
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Request Body JSON</div>
                      <pre className="p-2.5 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-auto max-h-48">
                        {flow.method === 'GET' && !bodyText ? '// HTTP GET (No Body)' : bodyText || '{}'}
                      </pre>
                    </div>
                  )}
                </div>

                {/* RIGHT: RESPONSE / OUTPUT */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-emerald-600">
                      <Terminal className="h-3.5 w-3.5" />
                      <span>Response Đầu Ra (Output)</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10.5px] font-extrabold ${
                        (executionResult?.status ?? flow.simulatedResponse.status) < 400
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      HTTP {executionResult?.status ?? flow.simulatedResponse.status} ({executionResult ? executionResult.mode.toUpperCase() : 'MÔ PHỎNG'})
                    </span>
                  </div>
                  <pre className="p-3 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-auto max-h-64 border border-slate-800">
                    {JSON.stringify(executionResult?.data ?? flow.simulatedResponse.body, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
