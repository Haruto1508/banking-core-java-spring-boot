import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileJson2,
  Layers,
  ShieldAlert,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import type { BackendFlowOption } from '../data/backendFlows';
import type { ExecutionResult } from './OverviewPanel';

interface ResponseResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  flow: BackendFlowOption;
  resolvedUrl: string;
  executionResult: ExecutionResult | null;
  executionStatus: 'idle' | 'running' | 'success' | 'error';
  actorSummary: string;
  currentStepIndex: number;
  darkMode: boolean;
}

function flattenResponseFields(data: unknown): Array<{ key: string; value: string }> {
  if (!data || typeof data !== 'object') {
    return [{ key: 'raw', value: String(data ?? '') }];
  }
  const rows: Array<{ key: string; value: string }> = [];
  const obj = data as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const nested = v as Record<string, unknown>;
      const entries = Object.entries(nested);
      if (entries.length > 0 && entries.length <= 8) {
        for (const [nk, nv] of entries) {
          rows.push({
            key: `${k}.${nk}`,
            value: typeof nv === 'object' ? JSON.stringify(nv) : String(nv ?? 'null'),
          });
        }
        continue;
      }
    }
    rows.push({
      key: k,
      value: typeof v === 'object' ? JSON.stringify(v) : String(v ?? 'null'),
    });
  }
  return rows.slice(0, 14);
}

export const ResponseResultModal: React.FC<ResponseResultModalProps> = ({
  isOpen,
  onClose,
  flow,
  resolvedUrl,
  executionResult,
  executionStatus,
  actorSummary,
  currentStepIndex,
  darkMode,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !executionResult) return null;

  const isSuccess = executionStatus === 'success' && executionResult.status >= 200 && executionResult.status < 300;
  const formattedJson = JSON.stringify(executionResult.data, null, 2);
  const summaryFields = flattenResponseFields(executionResult.data);
  const headerEntries = Object.entries(executionResult.headers || {});

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* noop */
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-3xl max-h-[88vh] rounded-lg border shadow-2xl flex flex-col overflow-hidden ${
          darkMode ? 'bg-[#0f172a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
        }`}
      >
        {/* Top Modal Banner */}
        <div
          className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${
            isSuccess
              ? darkMode
                ? 'bg-emerald-950/50 border-emerald-800/60'
                : 'bg-emerald-50 border-emerald-200'
              : darkMode
              ? 'bg-rose-950/50 border-rose-800/60'
              : 'bg-rose-50 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isSuccess ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black uppercase tracking-wide">
                  {isSuccess ? 'Bảng Kết Quả Response API' : 'Luồng Bị Dừng — Thông Báo Lỗi'}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-black ${
                    isSuccess
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  HTTP {executionResult.status || 'ERR'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono font-extrabold uppercase ${
                    darkMode ? 'bg-slate-800 border-slate-600 text-slate-200' : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  {executionResult.mode === 'live' ? 'LIVE DOCKER' : 'SIMULATED'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {flow.method} {resolvedUrl} · {flow.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            title="Đóng bảng Response (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Error Stop Callout (when stopped early at a failing step) */}
          {!isSuccess && (
            <div
              className={`p-3 rounded-md border flex items-start gap-2.5 ${
                darkMode
                  ? 'bg-rose-950/40 border-rose-700/70 text-rose-200'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs font-extrabold flex items-center gap-2 flex-wrap">
                  <span>
                    Dừng ngay tại Bước #{executionResult.failedStepNumber ?? currentStepIndex + 1}/
                    {flow.steps.length}:{' '}
                    {executionResult.failedStepTitle || flow.steps[currentStepIndex]?.title || 'Backend Stage'}
                  </span>
                  {executionResult.failedNodeId && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] uppercase">
                      Node: {executionResult.failedNodeId}
                    </span>
                  )}
                </div>
                <p className="text-xs font-medium">
                  {executionResult.errorMessage ||
                    'Yêu cầu gặp lỗi tại tầng xử lý này nên luồng đã dừng tức thì và không tiếp tục sang các bước sau.'}
                </p>
              </div>
            </div>
          )}

          {/* Section 1: Metadata & Execution Summary Table */}
          <div>
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[#154296] dark:text-blue-400" />
              <span>Thông Số Giao Dịch & Trạng Thái Luồng</span>
            </div>
            <div className="border rounded-md overflow-hidden border-slate-200 dark:border-slate-700">
              <table className="w-full text-xs border-collapse">
                <tbody>
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <td className="px-3 py-2 font-bold text-slate-500 dark:text-slate-400 w-44 bg-slate-50 dark:bg-slate-900/60">
                      Endpoint Thực Thi
                    </td>
                    <td className="px-3 py-2 font-mono font-bold">
                      <span className="text-[#154296] dark:text-blue-400 mr-1.5">{flow.method}</span>
                      {resolvedUrl}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <td className="px-3 py-2 font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                      Tiến Trình Chạy
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      {isSuccess ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Hoàn tất {flow.steps.length}/{flow.steps.length} bước (Đi → Backend/DB → Về Client)
                        </span>
                      ) : (
                        <span className="text-rose-700 dark:text-rose-400 inline-flex items-center gap-1">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Ngắt tại bước {executionResult.failedStepNumber ?? currentStepIndex + 1}/{flow.steps.length}{' '}
                          ({executionResult.failedNodeId || flow.steps[currentStepIndex]?.nodeId})
                        </span>
                      )}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <td className="px-3 py-2 font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                      Actor / Role
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{actorSummary}</td>
                  </tr>
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <td className="px-3 py-2 font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                      Thời Gian & Trace ID
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-blue-300">
                        <Clock className="h-3 w-3" /> {executionResult.durationMs}ms
                      </span>
                      <span>X-Correlation-Id: {executionResult.correlationId}</span>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60">
                      Thời Điểm Ghi Nhận
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {new Date(executionResult.executedAt).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 2: Flattened Key-Value Response Table */}
          {summaryFields.length > 0 && (
            <div>
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[#154296] dark:text-blue-400" />
                <span>Bảng Dữ Liệu Phản Hồi (Response Fields)</span>
              </div>
              <div className="border rounded-md overflow-hidden border-slate-200 dark:border-slate-700 max-h-52 overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <tr className="text-left text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-300">
                      <th className="px-3 py-1.5 w-52">Trường Dữ Liệu (Field)</th>
                      <th className="px-3 py-1.5">Giá Trị (Value)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryFields.map((row) => (
                      <tr
                        key={row.key}
                        className="border-b last:border-b-0 border-slate-200/80 dark:border-slate-700/70"
                      >
                        <td className="px-3 py-1.5 font-mono text-[11px] font-bold text-[#154296] dark:text-blue-300 break-all">
                          {row.key}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-[11px] break-all">{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Section 3: Full JSON Payload */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <FileJson2 className="h-3.5 w-3.5 text-[#154296] dark:text-blue-400" />
                <span>Raw JSON Response Body</span>
              </div>
              <button
                type="button"
                onClick={handleCopyJson}
                className={`px-2 py-1 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                  copied
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-blue-500'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:border-blue-400'
                }`}
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Đã Copy' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre
              className={`p-3 rounded-md font-mono text-[11.5px] overflow-auto max-h-56 border ${
                isSuccess
                  ? 'bg-slate-950 text-emerald-300 border-slate-800'
                  : 'bg-slate-950 text-rose-300 border-rose-900/60'
              }`}
            >
              {formattedJson}
            </pre>
          </div>

          {/* Optional Response Headers */}
          {headerEntries.length > 0 && (
            <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-slate-200 dark:border-slate-700">
              {headerEntries.slice(0, 6).map(([hk, hv]) => (
                <span key={hk}>
                  <strong className="text-slate-600 dark:text-slate-300">{hk}:</strong> {hv}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-4 py-2.5 border-t flex items-center justify-end gap-2 ${
            darkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-[#154296] hover:bg-blue-700 text-white text-xs font-extrabold uppercase cursor-pointer"
          >
            Đóng Bảng
          </button>
        </div>
      </div>
    </div>
  );
};
