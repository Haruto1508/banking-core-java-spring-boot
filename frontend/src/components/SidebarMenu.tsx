import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FileCheck2,
  Layers,
  PanelLeftClose,
  Server,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { BackendFlowOption, BackendModuleGroup } from '../data/backendFlows';

const MODULE_ICONS: Record<BackendFlowOption['moduleId'], React.ComponentType<{ className?: string }>> = {
  architecture: Layers,
  auth: ShieldCheck,
  customer: UserCheck,
  account: Wallet,
  transaction: ArrowLeftRight,
  payment: CreditCard,
  audit_reconcile: FileCheck2,
};

interface SidebarMenuProps {
  modules: BackendModuleGroup[];
  selectedFlow: BackendFlowOption;
  currentStepIndex: number;
  searchQuery: string;
  onSelectFlow: (flow: BackendFlowOption) => void;
  onJumpToStep: (idx: number) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onCollapse?: () => void;
  widthPx?: number;
  darkMode: boolean;
}

type FilterCategory = 'ALL' | 'CORE' | 'ACCOUNT' | 'TXN_PAY' | 'AUDIT';

export const SidebarMenu: React.FC<SidebarMenuProps> = ({
  modules,
  selectedFlow,
  currentStepIndex,
  searchQuery,
  onSelectFlow,
  onJumpToStep,
  mobileOpen,
  onCloseMobile,
  onCollapse,
  widthPx = 300,
  darkMode,
}) => {
  const [category, setCategory] = useState<FilterCategory>('ALL');
  const [expandedFlowId, setExpandedFlowId] = useState<string | null>(selectedFlow.id);

  const allFlows = useMemo(() => {
    return modules.flatMap((m) =>
      m.options.map((opt) => ({
        ...opt,
        moduleTitle: m.title,
      }))
    );
  }, [modules]);

  const counts = useMemo(() => {
    return {
      ALL: allFlows.length,
      CORE: allFlows.filter((f) => f.moduleId === 'architecture' || f.moduleId === 'auth').length,
      ACCOUNT: allFlows.filter((f) => f.moduleId === 'customer' || f.moduleId === 'account').length,
      TXN_PAY: allFlows.filter((f) => f.moduleId === 'transaction' || f.moduleId === 'payment').length,
      AUDIT: allFlows.filter((f) => f.moduleId === 'audit_reconcile').length,
    };
  }, [allFlows]);

  const visibleFlows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFlows.filter((f) => {
      if (category === 'CORE' && f.moduleId !== 'architecture' && f.moduleId !== 'auth') return false;
      if (category === 'ACCOUNT' && f.moduleId !== 'customer' && f.moduleId !== 'account') return false;
      if (category === 'TXN_PAY' && f.moduleId !== 'transaction' && f.moduleId !== 'payment') return false;
      if (category === 'AUDIT' && f.moduleId !== 'audit_reconcile') return false;

      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.endpointTemplate.toLowerCase().includes(q) ||
        f.nodeMeta.controllerFile.toLowerCase().includes(q) ||
        f.nodeMeta.serviceFile.toLowerCase().includes(q)
      );
    });
  }, [allFlows, category, searchQuery]);

  const renderPanel = () => (
    <div
      className={`flex flex-col h-full border ${
        darkMode ? 'bg-[#0f172a] border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
      }`}
    >
      {/* Top Panel Title */}
      <div
        className={`px-3 py-2 border-b flex items-center justify-between ${
          darkMode ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#154296] dark:text-blue-400 flex items-center gap-1.5">
          <Server className="h-3.5 w-3.5 shrink-0" />
          <span>Các Luồng Backend</span>
        </h2>
        <div className="flex items-center gap-1">
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="hidden lg:inline-flex p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              title="Thu gọn / Ẩn Sidebar trái"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1 rounded text-slate-400 hover:bg-slate-200/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Category Filter Tabs matching reference screenshot */}
      <div className={`px-2 py-2 border-b flex flex-wrap gap-1 ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
        {(
          [
            { id: 'ALL', label: 'TẤT CẢ', count: counts.ALL, Icon: Layers },
            { id: 'CORE', label: 'AUTH/GW', count: counts.CORE, Icon: ShieldCheck },
            { id: 'ACCOUNT', label: 'CIF/TK', count: counts.ACCOUNT, Icon: Users },
            { id: 'TXN_PAY', label: 'GD/PAY', count: counts.TXN_PAY, Icon: ArrowLeftRight },
            { id: 'AUDIT', label: 'AUDIT', count: counts.AUDIT, Icon: FileCheck2 },
          ] as const
        ).map((tab) => {
          const active = category === tab.id;
          const TabIcon = tab.Icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-2 py-1 rounded text-[10px] font-extrabold tracking-tight flex items-center gap-1 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#154296] text-white'
                  : darkMode
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <TabIcon className="h-3 w-3 shrink-0" />
              <span>{tab.label}</span>
              <span
                className={`px-1 rounded text-[9px] font-mono ${
                  active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Flows Accordion List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {visibleFlows.map((flow) => {
          const isSelected = flow.id === selectedFlow.id;
          const isExpanded = expandedFlowId === flow.id;
          const FlowIcon = MODULE_ICONS[flow.moduleId];
          return (
            <div
              key={flow.id}
              className={`rounded border transition-all ${
                isSelected
                  ? darkMode
                    ? 'border-rose-500 bg-slate-900'
                    : 'border-rose-400 bg-rose-50/20'
                  : darkMode
                  ? 'border-slate-800 bg-slate-900/50 hover:border-slate-600'
                  : 'border-slate-200 bg-white hover:border-blue-300'
              }`}
            >
              {/* Option Header (Click active tab toggles expand/collapse) */}
              <button
                type="button"
                onClick={() => {
                  if (isSelected) {
                    setExpandedFlowId((prev) => (prev === flow.id ? null : flow.id));
                  } else {
                    onSelectFlow(flow);
                    setExpandedFlowId(flow.id);
                    onCloseMobile();
                  }
                }}
                className="w-full px-2.5 py-2 flex items-start justify-between gap-2 text-left cursor-pointer"
                title={isExpanded ? 'Nhấn để đóng danh sách bước' : 'Nhấn để mở danh sách bước'}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <FlowIcon
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      isSelected ? 'text-rose-500' : 'text-[#154296] dark:text-blue-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[9px] font-mono font-extrabold px-1 py-0.2 rounded ${
                          flow.method === 'GET'
                            ? 'bg-sky-100 text-sky-700'
                            : flow.method === 'POST'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-purple-100 text-purple-700'
                        }`}
                      >
                        {flow.method}
                      </span>
                      <span className="text-xs font-extrabold truncate">{flow.name}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                      {flow.endpointTemplate}
                    </div>
                  </div>
                </div>
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-1" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-1" />
                )}
              </button>

              {/* Inline Expanded Steps inside Selected Flow */}
              {isExpanded && (
                <div className={`px-2.5 pb-2.5 pt-1 space-y-1.5 border-t ${darkMode ? 'border-slate-800' : 'border-rose-100'}`}>
                  {flow.steps.map((step, idx) => {
                    const isStepActive = idx === currentStepIndex;
                    return (
                      <button
                        key={step.stepNumber}
                        type="button"
                        onClick={() => onJumpToStep(idx)}
                        className={`w-full text-left flex items-start gap-2 px-1.5 py-1 rounded transition-colors cursor-pointer ${
                          isStepActive
                            ? darkMode
                              ? 'bg-blue-900/50 text-blue-200'
                              : 'bg-blue-50 text-[#154296]'
                            : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span
                          className={`h-4 w-4 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 mt-0.5 ${
                            isStepActive
                              ? 'bg-[#154296] text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {step.stepNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-extrabold uppercase tracking-tight leading-tight">
                            {step.title}
                          </div>
                          <div className="text-[9.5px] text-slate-500 truncate mt-0.5">
                            {step.filePath.split('/').pop()}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      <aside
        style={{ width: `${widthPx}px` }}
        className="hidden lg:block shrink-0 h-full overflow-hidden"
      >
        {renderPanel()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative w-80 max-w-[90vw] h-full z-10 shadow-xl">{renderPanel()}</div>
        </div>
      )}
    </>
  );
};
