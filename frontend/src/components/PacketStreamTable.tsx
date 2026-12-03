import React from 'react';
import { ChevronLeft, PanelBottomClose, Play, Pause, RotateCcw } from 'lucide-react';
import type { BackendFlowOption, EdgeKind, NodeId } from '../data/backendFlows';

interface PacketStreamTableProps {
  flow: BackendFlowOption;
  currentStepIndex: number;
  isPlaying: boolean;
  speedMultiplier: 0.5 | 1 | 2;
  onChangeSpeed: (s: 0.5 | 1 | 2) => void;
  onPlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onReset: () => void;
  onJumpToStep: (idx: number) => void;
  onCollapse?: () => void;
  heightPx?: number;
  darkMode: boolean;
}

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
  darkMode,
}) => {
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
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#154296] dark:text-blue-400">
            Luồng Gói Tin &amp; Thực Thi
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
            onChange={(e) => onChangeSpeed(Number(e.target.value) as 0.5 | 1 | 2)}
            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-xs font-mono font-bold cursor-pointer"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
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
              <th className="py-2 px-3 w-24 text-right">ĐỘ TRỄ</th>
            </tr>
          </thead>
          <tbody className={`divide-y font-mono text-[11px] ${darkMode ? 'divide-slate-800' : 'divide-slate-100'}`}>
            {rows.map((r) => {
              const isAct = r.idx === currentStepIndex;
              const badge = KIND_BADGE[r.kind];
              return (
                <tr
                  key={r.stepNumber}
                  onClick={() => onJumpToStep(r.idx)}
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
                  <td className="py-1.5 px-3 truncate">{r.source}</td>
                  <td className="py-1.5 px-3 truncate font-semibold">{r.target}</td>
                  <td className="py-1.5 px-3 text-[#154296] dark:text-blue-400 truncate max-w-[180px]">
                    {r.filePath.split('/').pop()}
                  </td>
                  <td className="py-1.5 px-3 font-sans text-xs truncate max-w-[340px]">
                    <span className="font-mono text-[10.5px] text-slate-500 mr-1.5">{r.methodSignature}</span>
                    {r.title}
                  </td>
                  <td className="py-1.5 px-3 text-right text-slate-500">{r.durationMs} ms</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
