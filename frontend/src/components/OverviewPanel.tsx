import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  FileCode2,
  Globe,
  HardDrive,
  Layers,
  PanelRightClose,
  RotateCcw,
  Send,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { BackendFlowOption, NodeId } from '../data/backendFlows';

export interface ExecutionResult {
  mode: 'live' | 'simulated';
  status: number;
  durationMs: number;
  correlationId: string;
  headers: Record<string, string>;
  data: unknown;
  executedAt: string;
  failedStepNumber?: number;
  failedStepTitle?: string;
  failedNodeId?: NodeId;
  errorMessage?: string;
}

interface OverviewPanelProps {
  flow: BackendFlowOption;
  currentStepIndex: number;
  selectedNodeId: NodeId | null;
  backendOnline: boolean;
  pathParams: Record<string, string>;
  onChangePathParam: (key: string, value: string) => void;
  queryParams: Record<string, string>;
  onChangeQueryParam: (key: string, value: string) => void;
  bodyText: string;
  onChangeBodyText: (val: string) => void;
  idempotencyKey: string;
  onRegenerateIdempotency: () => void;
  resolvedUrl: string;
  authHeaderPreview: string;
  executionResult: ExecutionResult | null;
  executionStatus: 'idle' | 'running' | 'success' | 'error';
  onExecute: () => void;
  onCollapse?: () => void;
  darkMode: boolean;
}

export const OverviewPanel: React.FC<OverviewPanelProps> = ({
  flow,
  currentStepIndex,
  selectedNodeId,
  backendOnline,
  pathParams,
  onChangePathParam,
  queryParams,
  onChangeQueryParam,
  bodyText,
  onChangeBodyText,
  idempotencyKey,
  onRegenerateIdempotency,
  resolvedUrl,
  authHeaderPreview,
  executionResult,
  executionStatus,
  onExecute,
  onCollapse,
  darkMode,
}) => {
  const [tab, setTab] = useState<'overview' | 'request' | 'response'>('overview');

  const activeStep =
    currentStepIndex >= 0 && currentStepIndex < flow.steps.length
      ? flow.steps[currentStepIndex]
      : null;

  const inspectedNode = selectedNodeId || activeStep?.nodeId;
  const nodeStep =
    (inspectedNode && flow.steps.find((s) => s.nodeId === inspectedNode)) || activeStep || null;

  return (
    <div
      className={`flex flex-col h-full border overflow-hidden ${
        darkMode ? 'bg-[#0f172a] border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
      }`}
    >
      {/* Panel Header */}
      <div
        className={`px-3 py-2 border-b flex items-center justify-between gap-1 ${
          darkMode ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#154296] dark:text-blue-400 truncate flex items-center gap-1.5">
          <Cpu className="h-3.5 w-3.5 shrink-0" />
          <span>Tổng Quan Luồng</span>
        </h2>
        <div className="flex items-center gap-1">
          {(['overview', 'request', 'response'] as const).map((tKey) => (
            <button
              key={tKey}
              type="button"
              onClick={() => setTab(tKey)}
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase cursor-pointer transition-colors ${
                tab === tKey
                  ? 'bg-[#154296] text-white'
                  : 'text-slate-500 hover:bg-slate-200/70'
              }`}
            >
              {tKey === 'overview' ? 'Chi tiết' : tKey === 'request' ? 'Payload' : 'JSON'}
            </button>
          ))}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="hidden lg:inline-flex p-1 ml-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              title="Thu gọn / Ẩn Bảng Tổng Quan"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Content Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {tab === 'overview' && (
          <>
            {/* Top Title + Green Status Pill matching reference screenshot */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xl font-black tracking-tight text-slate-900 dark:text-white leading-tight font-mono">
                  {flow.method}
                </div>
                <div className="text-xs font-bold text-slate-500 font-mono break-all mt-0.5">
                  {flow.endpointTemplate}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold uppercase shrink-0 ${
                  backendOnline
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    backendOnline ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {backendOnline ? 'LIVE :8081' : 'MÔ PHỎNG'}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {flow.shortDesc}
            </p>

            {/* Specification Key-Value Table matching screenshot */}
            <div className={`border-t divide-y text-xs ${darkMode ? 'border-slate-800 divide-slate-800' : 'border-slate-200 divide-slate-200'}`}>
              <SpecRow icon={Globe} label="CỔNG / ROUTE" value="8081 (Gateway) → 8080 (Core)" />
              <SpecRow icon={Server} label="CONTROLLER" value={flow.nodeMeta.controllerFile} mono />
              <SpecRow icon={Cpu} label="SERVICE" value={flow.nodeMeta.serviceFile} mono />
              {flow.nodeMeta.intermoduleFile && (
                <SpecRow icon={Layers} label="CROSS-MODULE" value={flow.nodeMeta.intermoduleFile} mono />
              )}
              <SpecRow icon={HardDrive} label="REPOSITORY" value={flow.nodeMeta.repositoryFile} mono />
              <SpecRow icon={Database} label="BẢNG DATABASE" value={flow.nodeMeta.dbTables.join(', ')} mono />
              <SpecRow icon={ShieldCheck} label="QUYỀN TRUY CẬP" value={flow.requiredRole} />
            </div>

            {/* Active Node / Step Code Box */}
            {nodeStep && (
              <div className={`p-2.5 rounded border space-y-1.5 ${darkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-[#154296] dark:text-blue-400">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>File thực thi (Bước {nodeStep.stepNumber})</span>
                </div>
                <div className="text-[10.5px] font-mono text-slate-800 dark:text-slate-200 break-all font-semibold">
                  {nodeStep.filePath}
                </div>
                <div className="text-[10px] font-mono text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-1 rounded break-all">
                  {nodeStep.methodSignature}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  {nodeStep.description}
                </div>
                {nodeStep.sqlOrOperation && (
                  <div className="text-[10px] font-mono bg-slate-900 text-amber-300 p-2 rounded overflow-x-auto">
                    {nodeStep.sqlOrOperation}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'request' && (
          <div className="space-y-3">
            <div>
              <div className="text-[10px] font-extrabold text-slate-400 uppercase mb-1">Target URL</div>
              <div className="p-2 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] break-all">
                {flow.method} {resolvedUrl}
              </div>
            </div>

            {Object.keys(pathParams).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-extrabold text-slate-400 uppercase">Path Params</div>
                {Object.entries(pathParams).map(([k, v]) => (
                  <div key={k} className="space-y-0.5">
                    <span className="text-[10px] font-mono text-slate-500">{`{${k}}`}</span>
                    <input
                      type="text"
                      value={v}
                      onChange={(e) => onChangePathParam(k, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-xs text-slate-800 bg-white"
                    />
                  </div>
                ))}
              </div>
            )}

            {Object.keys(queryParams).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-extrabold text-slate-400 uppercase">Query Params</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {Object.entries(queryParams).map(([k, v]) => (
                    <div key={k}>
                      <span className="text-[10px] font-mono text-slate-500">{k}</span>
                      <input
                        type="text"
                        value={v}
                        onChange={(e) => onChangeQueryParam(k, e.target.value)}
                        className="w-full px-2 py-1 rounded border border-slate-300 font-mono text-xs text-slate-800 bg-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="text-[10.5px] font-mono p-2 rounded border border-slate-200 bg-slate-50 text-slate-700 space-y-1">
              <div className="truncate">Auth: {authHeaderPreview}</div>
              {flow.defaultHeaders?.['Idempotency-Key'] && (
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate">Idem: {idempotencyKey}</span>
                  <button
                    type="button"
                    onClick={onRegenerateIdempotency}
                    className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-bold text-[9.5px] cursor-pointer flex items-center gap-0.5 shrink-0"
                  >
                    <RotateCcw className="h-2.5 w-2.5" /> New
                  </button>
                </div>
              )}
            </div>

            {flow.method !== 'GET' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase">JSON Body</span>
                  {flow.defaultBody && (
                    <button
                      type="button"
                      onClick={() => onChangeBodyText(JSON.stringify(flow.defaultBody, null, 2))}
                      className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Mẫu gốc
                    </button>
                  )}
                </div>
                <textarea
                  value={bodyText}
                  onChange={(e) => onChangeBodyText(e.target.value)}
                  rows={6}
                  spellCheck={false}
                  className="w-full p-2.5 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] border border-slate-700"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onExecute();
                setTab('response');
              }}
              disabled={executionStatus === 'running'}
              className="w-full py-2 rounded bg-[#154296] hover:bg-blue-700 text-white text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{executionStatus === 'running' ? 'Đang gửi...' : 'Thực thi Request'}</span>
            </button>
          </div>
        )}

        {tab === 'response' && (
          <div className="space-y-3">
            {!executionResult ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nhấn <strong>PHÁT</strong> ở dưới để nhận JSON Response.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  {executionResult.status >= 200 && executionResult.status < 300 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                      <CheckCircle2 className="h-3.5 w-3.5" /> HTTP {executionResult.status}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-xs font-extrabold">
                      <XCircle className="h-3.5 w-3.5" /> HTTP {executionResult.status || 'ERR'}
                    </span>
                  )}
                  <span className="text-[10.5px] font-mono text-slate-500">
                    {executionResult.durationMs}ms · {executionResult.mode.toUpperCase()}
                  </span>
                </div>
                <pre className="p-2.5 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-auto max-h-[270px]">
                  {JSON.stringify(executionResult.data, null, 2)}
                </pre>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const SpecRow: React.FC<{
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  mono?: boolean;
}> = ({ icon: Icon, label, value, mono }) => (
  <div className="py-2 grid grid-cols-12 gap-2 items-start">
    <div className="col-span-5 text-[10px] font-extrabold text-slate-400 uppercase tracking-wide pt-0.5 flex items-center gap-1.5">
      {Icon && <Icon className="h-3 w-3 text-[#154296] dark:text-blue-400 shrink-0" />}
      <span className="truncate">{label}</span>
    </div>
    <div className={`col-span-7 text-xs font-semibold break-all ${mono ? 'font-mono text-[11px]' : ''}`}>
      {value}
    </div>
  </div>
);
