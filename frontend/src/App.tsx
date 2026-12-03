import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Search,
  ServerCog,
  Sun,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BASE_URL, apiClient, extractErrorPayload } from './api/client';
import { BACKEND_MODULES, type BackendFlowOption, type NodeId, type SpeedMultiplier } from './data/backendFlows';
import { SidebarMenu } from './components/SidebarMenu';
import { TopologyDiagram } from './components/TopologyDiagram';
import { OverviewPanel, type ExecutionResult } from './components/OverviewPanel';
import { PacketStreamTable } from './components/PacketStreamTable';
import { ResponseResultModal } from './components/ResponseResultModal';
import type { Role } from './types/banking';

interface ActorSession {
  username: string;
  role: Role;
  token: string;
  isSimulated?: boolean;
}

const DEMO_ACTORS: Array<{ username: string; password: string; role: Role; short: string }> = [
  { username: 'demo_user', password: 'Password@123', role: 'CUSTOMER', short: 'CUSTOMER' },
  { username: 'teller', password: 'Password@123', role: 'STAFF', short: 'STAFF' },
  { username: 'admin', password: 'Password@123', role: 'ADMIN', short: 'ADMIN' },
];

const NODE_TO_LAYER: Record<NodeId, number> = {
  frontend: 1,
  gateway: 2,
  security: 3,
  controller: 4,
  service: 5,
  intermodule: 5,
  repository: 6,
  postgres: 7,
  redis: 7,
  kafka: 7,
};

const LAYER_NAMES: Record<number, string> = {
  1: 'CLIENT',
  2: 'GATEWAY',
  3: 'SECURITY',
  4: 'CONTROLLER',
  5: 'SERVICE',
  6: 'REPO',
  7: 'DB/ASYNC',
};

function extractErrorSummary(status: number, data: unknown): string {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const msg = obj.message || obj.error || obj.detail;
    const code = obj.errorCode ? `[${String(obj.errorCode)}] ` : '';
    if (typeof msg === 'string' && msg.trim()) return `${code}${msg}`;
  }
  if (status === 0) return 'Không thể kết nối tới Edge Gateway / Backend (:8081).';
  return `Yêu cầu thất bại với mã HTTP ${status}.`;
}

function resolveFailureStop(
  flow: BackendFlowOption,
  status: number,
  data: unknown
): { stopStepIndex: number; failedNodeId: NodeId; errorMessage: string } {
  const payloadUpper = JSON.stringify(data ?? '').toUpperCase();
  let targetNode: NodeId = 'service';

  if (status === 0 || status === 502 || status === 503 || status === 504) {
    targetNode = 'gateway';
  } else if (status === 429) {
    targetNode = flow.nodeMeta.usesRedis ? 'redis' : 'security';
  } else if (status === 401 || status === 403) {
    targetNode = 'security';
  } else if (status === 400 || status === 422) {
    if (
      payloadUpper.includes('SQL') ||
      payloadUpper.includes('CONSTRAINT') ||
      payloadUpper.includes('POSTGRES')
    ) {
      targetNode = 'postgres';
    } else if (
      payloadUpper.includes('VALIDATION') ||
      payloadUpper.includes('VALID') ||
      payloadUpper.includes('JSON') ||
      payloadUpper.includes('MISSING') ||
      payloadUpper.includes('TYPE_MISMATCH')
    ) {
      targetNode = 'controller';
    } else {
      targetNode = flow.steps.some((s) => s.nodeId === 'service') ? 'service' : 'controller';
    }
  } else if (status === 404 || status === 409) {
    if (payloadUpper.includes('SQL') || payloadUpper.includes('CONSTRAINT') || payloadUpper.includes('LOCK')) {
      targetNode = 'postgres';
    } else {
      targetNode = flow.steps.some((s) => s.nodeId === 'service') ? 'service' : 'controller';
    }
  } else if (status >= 500) {
    if (
      payloadUpper.includes('SQL') ||
      payloadUpper.includes('JDBC') ||
      payloadUpper.includes('HIBERNATE') ||
      payloadUpper.includes('POSTGRES') ||
      payloadUpper.includes('CONSTRAINT')
    ) {
      targetNode = 'postgres';
    } else if (payloadUpper.includes('KAFKA')) {
      targetNode = 'kafka';
    } else {
      targetNode = flow.steps.some((s) => s.nodeId === 'service') ? 'service' : 'gateway';
    }
  }

  let stopStepIndex = flow.steps.findIndex((s) => s.edgeKind !== 'response' && s.nodeId === targetNode);
  if (stopStepIndex < 0) {
    const lastOutboundIdx = flow.steps.reduce(
      (acc, s, idx) => (s.edgeKind !== 'response' ? idx : acc),
      0
    );
    stopStepIndex = lastOutboundIdx;
  }

  return {
    stopStepIndex,
    failedNodeId: flow.steps[stopStepIndex]?.nodeId ?? targetNode,
    errorMessage: extractErrorSummary(status, data),
  };
}

export function App() {
  const defaultFlow = BACKEND_MODULES[4].options[0]; // Transfer ACID flow

  const [selectedFlow, setSelectedFlow] = useState<BackendFlowOption>(defaultFlow);
  const [searchQuery, setSearchQuery] = useState('');
  const [darkMode, setDarkMode] = useState(false);

  // Panel Visibility Toggles & Resizable Dimensions
  const [showSidebar, setShowSidebar] = useState(true);
  const [showOverview, setShowOverview] = useState(true);
  const [showPacketStream, setShowPacketStream] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [sidebarWidth, setSidebarWidth] = useState(300);
  const [overviewWidth, setOverviewWidth] = useState(340);
  const [packetHeight, setPacketHeight] = useState(230);
  const [activeDrag, setActiveDrag] = useState<'sidebar' | 'overview' | 'packet' | null>(null);

  const dragStartRef = useRef<{
    type: 'sidebar' | 'overview' | 'packet';
    startX: number;
    startY: number;
    initialSize: number;
  } | null>(null);
  const savedPanelsRef = useRef({ sidebar: true, overview: true, packet: true });

  const isFocusMode = !showSidebar && !showOverview && !showPacketStream;

  const handleToggleFocusMode = () => {
    if (!isFocusMode) {
      savedPanelsRef.current = {
        sidebar: showSidebar,
        overview: showOverview,
        packet: showPacketStream,
      };
      setShowSidebar(false);
      setShowOverview(false);
      setShowPacketStream(false);
    } else {
      const prev = savedPanelsRef.current;
      const anyVisible = prev.sidebar || prev.overview || prev.packet;
      setShowSidebar(anyVisible ? prev.sidebar : true);
      setShowOverview(anyVisible ? prev.overview : true);
      setShowPacketStream(anyVisible ? prev.packet : true);
    }
  };

  const startResize = (
    type: 'sidebar' | 'overview' | 'packet',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    dragStartRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      initialSize:
        type === 'sidebar' ? sidebarWidth : type === 'overview' ? overviewWidth : packetHeight,
    };
    setActiveDrag(type);
  };

  useEffect(() => {
    if (!activeDrag) return;
    const handlePointerMove = (e: PointerEvent) => {
      const ctx = dragStartRef.current;
      if (!ctx) return;
      if (ctx.type === 'sidebar') {
        const next = Math.min(500, Math.max(210, ctx.initialSize + (e.clientX - ctx.startX)));
        setSidebarWidth(next);
      } else if (ctx.type === 'overview') {
        const next = Math.min(520, Math.max(240, ctx.initialSize - (e.clientX - ctx.startX)));
        setOverviewWidth(next);
      } else if (ctx.type === 'packet') {
        const next = Math.min(460, Math.max(135, ctx.initialSize - (e.clientY - ctx.startY)));
        setPacketHeight(next);
      }
    };
    const handlePointerUp = () => {
      dragStartRef.current = null;
      setActiveDrag(null);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [activeDrag]);

  // Playback & Diagram State
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<SpeedMultiplier>(1);
  const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>('frontend');
  const [executionStatus, setExecutionStatus] = useState<'idle' | 'running' | 'success' | 'error'>('idle');
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [failedStepIndex, setFailedStepIndex] = useState<number | null>(null);
  const [showResponseModal, setShowResponseModal] = useState(false);

  // Backend mode & session
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [actorSession, setActorSession] = useState<ActorSession | null>(() => {
    const token = localStorage.getItem('sim_accessToken');
    const rawUser = localStorage.getItem('sim_actor');
    if (token && rawUser) {
      try {
        return JSON.parse(rawUser) as ActorSession;
      } catch {
        return null;
      }
    }
    return null;
  });
  const [loggingInActor, setLoggingInActor] = useState<string | null>(null);

  // Request Params State
  const [pathParams, setPathParams] = useState<Record<string, string>>(defaultFlow.defaultPathParams ?? {});
  const [queryParams, setQueryParams] = useState<Record<string, string>>(defaultFlow.defaultQueryParams ?? {});
  const [bodyText, setBodyText] = useState<string>(
    defaultFlow.defaultBody ? JSON.stringify(defaultFlow.defaultBody, null, 2) : ''
  );
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => defaultFlow.defaultHeaders?.['Idempotency-Key'] || `SIM-${Date.now()}`
  );

  const timerRef = useRef<number | null>(null);
  const runTokenRef = useRef<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const checkBackendHealth = useCallback(async () => {
    try {
      await apiClient.get('/health', { timeout: 2500 });
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/health', { timeout: 2500 })
      .then(() => {
        if (active) setBackendOnline(true);
      })
      .catch(() => {
        if (active) setBackendOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Ctrl+K search focus shortcut matching UI badge
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleSelectFlow = (flow: BackendFlowOption) => {
    runTokenRef.current += 1;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setSelectedFlow(flow);
    setCurrentStepIndex(0);
    setIsPlaying(false);
    setSelectedNodeId(flow.steps[0]?.nodeId ?? 'frontend');
    setExecutionStatus('idle');
    setExecutionResult(null);
    setFailedStepIndex(null);
    setShowResponseModal(false);
    setPathParams(flow.defaultPathParams ?? {});
    setQueryParams(flow.defaultQueryParams ?? {});
    setBodyText(flow.defaultBody ? JSON.stringify(flow.defaultBody, null, 2) : '');
    setIdempotencyKey(
      flow.defaultHeaders?.['Idempotency-Key']
        ? `${flow.defaultHeaders['Idempotency-Key'].slice(0, 12)}-${Date.now().toString().slice(-4)}`
        : `SIM-${Date.now()}`
    );
  };

  const resolvedUrl = useMemo(() => {
    let url = selectedFlow.endpointTemplate;
    Object.entries(pathParams).forEach(([k, v]) => {
      url = url.replace(`{${k}}`, encodeURIComponent(v.trim() || `{${k}}`));
    });
    const qp = Object.entries(queryParams)
      .filter(([, v]) => v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    return qp ? `${url}?${qp}` : url;
  }, [selectedFlow.endpointTemplate, pathParams, queryParams]);

  const handleActorLogin = async (actor: typeof DEMO_ACTORS[number]) => {
    setLoggingInActor(actor.username);
    try {
      const res = await apiClient.post('/auth/login', {
        usernameOrEmail: actor.username,
        password: actor.password,
      });
      const token = res.data.data.accessToken as string;
      const session: ActorSession = { username: actor.username, role: actor.role, token, isSimulated: false };
      localStorage.setItem('sim_accessToken', token);
      localStorage.setItem('sim_actor', JSON.stringify(session));
      setActorSession(session);
      setBackendOnline(true);
    } catch {
      const simToken = `eyJhbGciOiJIUzI1NiJ9.sim_${actor.role}_${Date.now()}`;
      const session: ActorSession = { username: actor.username, role: actor.role, token: simToken, isSimulated: true };
      localStorage.setItem('sim_accessToken', simToken);
      localStorage.setItem('sim_actor', JSON.stringify(session));
      setActorSession(session);
    } finally {
      setLoggingInActor(null);
    }
  };

  const handleRunFlow = async () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const activeRunToken = runTokenRef.current + 1;
    runTokenRef.current = activeRunToken;

    setExecutionStatus('running');
    setExecutionResult(null);
    setFailedStepIndex(null);
    setShowResponseModal(false);
    setIsPlaying(true);
    setCurrentStepIndex(0);
    setSelectedNodeId(selectedFlow.steps[0]?.nodeId ?? 'frontend');

    const correlationId = `SIM-CORR-${Date.now().toString().slice(-6)}`;
    const started = performance.now();

    const stopImmediatelyWithError = (
      rawResult: Omit<ExecutionResult, 'failedStepNumber' | 'failedStepTitle' | 'failedNodeId' | 'errorMessage'>,
      overrideStop?: { stopStepIndex: number; failedNodeId: NodeId; errorMessage: string }
    ) => {
      if (runTokenRef.current !== activeRunToken) return;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      const stopInfo =
        overrideStop ?? resolveFailureStop(selectedFlow, rawResult.status, rawResult.data);
      const stoppedStep = selectedFlow.steps[stopInfo.stopStepIndex];
      setIsPlaying(false);
      setCurrentStepIndex(stopInfo.stopStepIndex);
      setFailedStepIndex(stopInfo.stopStepIndex);
      setSelectedNodeId(stopInfo.failedNodeId);
      setExecutionStatus('error');
      setExecutionResult({
        ...rawResult,
        failedStepNumber: stoppedStep?.stepNumber ?? stopInfo.stopStepIndex + 1,
        failedStepTitle: stoppedStep?.title ?? stopInfo.failedNodeId,
        failedNodeId: stopInfo.failedNodeId,
        errorMessage: stopInfo.errorMessage,
      });
      setShowResponseModal(true);
    };

    // Pre-flight check 1: Empty required path parameters
    const missingPath = Object.entries(pathParams).find(([, val]) => !val.trim());
    if (missingPath) {
      const ctrlIdx = Math.max(
        0,
        selectedFlow.steps.findIndex((s) => s.nodeId === 'controller' && s.edgeKind !== 'response')
      );
      timerRef.current = window.setTimeout(() => {
        stopImmediatelyWithError(
          {
            mode: backendOnline && !actorSession?.isSimulated ? 'live' : 'simulated',
            status: 400,
            durationMs: Math.round(performance.now() - started),
            correlationId,
            headers: {},
            data: {
              success: false,
              errorCode: 'MISSING_PATH_PARAMETER',
              message: `Thiếu tham số bắt buộc "{${missingPath[0]}}" trên URL.`,
            },
            executedAt: new Date().toISOString(),
          },
          {
            stopStepIndex: ctrlIdx,
            failedNodeId: selectedFlow.steps[ctrlIdx]?.nodeId ?? 'controller',
            errorMessage: `Thiếu tham số bắt buộc "{${missingPath[0]}}" trên đường dẫn ${selectedFlow.endpointTemplate}.`,
          }
        );
      }, 220);
      return;
    }

    // Pre-flight check 2: Malformed JSON body for mutation requests
    let parsedBody: unknown = undefined;
    if (selectedFlow.method !== 'GET' && bodyText.trim()) {
      try {
        parsedBody = JSON.parse(bodyText);
      } catch (syntaxErr) {
        const ctrlIdx = Math.max(
          0,
          selectedFlow.steps.findIndex((s) => s.nodeId === 'controller' && s.edgeKind !== 'response')
        );
        const detail = syntaxErr instanceof Error ? syntaxErr.message : 'Cú pháp JSON không hợp lệ';
        timerRef.current = window.setTimeout(() => {
          stopImmediatelyWithError(
            {
              mode: backendOnline && !actorSession?.isSimulated ? 'live' : 'simulated',
              status: 400,
              durationMs: Math.round(performance.now() - started),
              correlationId,
              headers: {},
              data: {
                success: false,
                errorCode: 'INVALID_JSON_PAYLOAD',
                message: `Payload JSON không hợp lệ tại tầng @Valid Controller: ${detail}`,
              },
              executedAt: new Date().toISOString(),
            },
            {
              stopStepIndex: ctrlIdx,
              failedNodeId: selectedFlow.steps[ctrlIdx]?.nodeId ?? 'controller',
              errorMessage: `Payload JSON không hợp lệ: ${detail}`,
            }
          );
        }, 220);
        return;
      }
    }

    const shouldCallLive = backendOnline && !actorSession?.isSimulated;

    // Pre-flight check 3 (Simulator Mode): Explicit Actor Role Mismatch -> Fail immediately at Security
    if (!shouldCallLive && actorSession) {
      const deniedByAdmin = selectedFlow.requiredRole === 'ADMIN' && actorSession.role !== 'ADMIN';
      const deniedByStaff =
        selectedFlow.requiredRole === 'STAFF / ADMIN' && actorSession.role === 'CUSTOMER';
      if (deniedByAdmin || deniedByStaff) {
        const secIdx = selectedFlow.steps.findIndex(
          (s) => s.nodeId === 'security' && s.edgeKind !== 'response'
        );
        const stopAt = secIdx >= 0 ? secIdx : Math.min(1, selectedFlow.steps.length - 1);
        timerRef.current = window.setTimeout(() => {
          stopImmediatelyWithError(
            {
              mode: 'simulated',
              status: 403,
              durationMs: 14,
              correlationId,
              headers: {},
              data: {
                success: false,
                errorCode: 'ACCESS_DENIED',
                message: `Tài khoản ${actorSession.username} (${actorSession.role}) không đủ quyền "${selectedFlow.requiredRole}".`,
              },
              executedAt: new Date().toISOString(),
            },
            {
              stopStepIndex: stopAt,
              failedNodeId: selectedFlow.steps[stopAt]?.nodeId ?? 'security',
              errorMessage: `Từ chối truy cập (403 Forbidden): cần quyền ${selectedFlow.requiredRole}.`,
            }
          );
        }, Math.round(450 / speedMultiplier));
        return;
      }
    }

    let resolvedLive: ExecutionResult | null = null;
    let livePromise: Promise<ExecutionResult> | null = null;

    if (shouldCallLive) {
      const headers: Record<string, string> = { 'X-Correlation-Id': correlationId };
      if (selectedFlow.defaultHeaders?.['Idempotency-Key']) {
        headers['Idempotency-Key'] = idempotencyKey;
      }

      const isGatewayEndpoint = resolvedUrl.startsWith('/gateway');
      const requestUrl = isGatewayEndpoint
        ? resolvedUrl
        : resolvedUrl.replace(/^\/api\/v1/, '') || '/';
      const gatewayOriginBase = isGatewayEndpoint
        ? BASE_URL.replace(/\/api\/v1$/, '') || undefined
        : undefined;

      livePromise = apiClient
        .request({
          ...(gatewayOriginBase !== undefined ? { baseURL: gatewayOriginBase } : {}),
          method: selectedFlow.method,
          url: requestUrl,
          data: parsedBody,
          headers,
        })
        .then((res) => {
          const out: ExecutionResult = {
            mode: 'live',
            status: res.status,
            durationMs: Math.round(performance.now() - started),
            correlationId: (res.headers['x-correlation-id'] as string) || correlationId,
            headers: (res.headers as Record<string, string>) || {},
            data: res.data,
            executedAt: new Date().toISOString(),
          };
          resolvedLive = out;
          return out;
        })
        .catch((err) => {
          const errInfo = extractErrorPayload(err);
          const out: ExecutionResult = {
            mode: 'live',
            status: errInfo.status,
            durationMs: Math.round(performance.now() - started),
            correlationId: errInfo.headers['x-correlation-id'] || correlationId,
            headers: errInfo.headers,
            data: errInfo.data,
            executedAt: new Date().toISOString(),
          };
          resolvedLive = out;
          return out;
        });
    }

    const baseDelay = 700 / speedMultiplier;
    const totalSteps = selectedFlow.steps.length;
    const lastOutboundIdx = selectedFlow.steps.reduce(
      (acc, s, idx) => (s.edgeKind !== 'response' ? idx : acc),
      0
    );

    const finishSuccess = (finalRes: ExecutionResult) => {
      if (runTokenRef.current !== activeRunToken) return;
      setIsPlaying(false);
      setExecutionResult(finalRes);
      setExecutionStatus('success');
      setShowResponseModal(true);
    };

    const advanceStep = async (stepIdx: number) => {
      if (runTokenRef.current !== activeRunToken) return;

      // Fail-fast if live API already returned an error before reaching/passing failing node
      if (resolvedLive && (resolvedLive.status < 200 || resolvedLive.status >= 300)) {
        const stopInfo = resolveFailureStop(selectedFlow, resolvedLive.status, resolvedLive.data);
        if (stepIdx >= stopInfo.stopStepIndex) {
          stopImmediatelyWithError(resolvedLive, stopInfo);
          return;
        }
      }

      // Hold right at the deepest backend/DB step until live request finishes, never enter return flow on error
      let activeRes = resolvedLive;
      if (stepIdx === lastOutboundIdx && livePromise && !activeRes) {
        activeRes = await livePromise;
        if (runTokenRef.current !== activeRunToken) return;
      }

      if (activeRes && (activeRes.status < 200 || activeRes.status >= 300)) {
        const stopInfo = resolveFailureStop(selectedFlow, activeRes.status, activeRes.data);
        stopImmediatelyWithError(activeRes, stopInfo);
        return;
      }

      if (stepIdx < totalSteps - 1) {
        timerRef.current = window.setTimeout(() => {
          if (runTokenRef.current !== activeRunToken) return;

          if (resolvedLive && (resolvedLive.status < 200 || resolvedLive.status >= 300)) {
            const stopInfo = resolveFailureStop(selectedFlow, resolvedLive.status, resolvedLive.data);
            if (stepIdx + 1 >= stopInfo.stopStepIndex) {
              stopImmediatelyWithError(resolvedLive, stopInfo);
              return;
            }
          }

          const nextIdx = stepIdx + 1;
          setCurrentStepIndex(nextIdx);
          setSelectedNodeId(selectedFlow.steps[nextIdx].nodeId);
          advanceStep(nextIdx);
        }, baseDelay);
      } else {
        if (livePromise) {
          const res = activeRes ?? (await livePromise);
          if (runTokenRef.current !== activeRunToken) return;
          if (res.status >= 200 && res.status < 300) {
            finishSuccess(res);
          } else {
            stopImmediatelyWithError(res);
          }
        } else {
          const totalSimMs = selectedFlow.steps.reduce((acc, s) => acc + s.durationMs, 0);
          finishSuccess({
            mode: 'simulated',
            status: selectedFlow.simulatedResponse.status,
            durationMs: totalSimMs,
            correlationId: `SIM-${Date.now().toString().slice(-6)}`,
            headers: {},
            data: selectedFlow.simulatedResponse.body,
            executedAt: new Date().toISOString(),
          });
        }
      }
    };

    advanceStep(0);
  };

  const handleReset = () => {
    runTokenRef.current += 1;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setIsPlaying(false);
    setCurrentStepIndex(0);
    setSelectedNodeId(selectedFlow.steps[0]?.nodeId ?? 'frontend');
    setExecutionStatus('idle');
    setExecutionResult(null);
    setFailedStepIndex(null);
    setShowResponseModal(false);
  };

  const handleStepForward = () => {
    runTokenRef.current += 1;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setIsPlaying(false);
    const next = Math.min(selectedFlow.steps.length - 1, currentStepIndex + 1);
    setCurrentStepIndex(next);
    setSelectedNodeId(selectedFlow.steps[next]?.nodeId ?? null);
    if (next === selectedFlow.steps.length - 1) {
      setExecutionStatus('success');
      if (!executionResult) {
        setExecutionResult({
          mode: 'simulated',
          status: selectedFlow.simulatedResponse.status,
          durationMs: selectedFlow.steps.reduce((a, s) => a + s.durationMs, 0),
          correlationId: `STEP-${Date.now().toString().slice(-6)}`,
          headers: {},
          data: selectedFlow.simulatedResponse.body,
          executedAt: new Date().toISOString(),
        });
      }
      setShowResponseModal(true);
    }
  };

  const handleStepBack = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setIsPlaying(false);
    const prev = Math.max(0, currentStepIndex - 1);
    setCurrentStepIndex(prev);
    setSelectedNodeId(selectedFlow.steps[prev]?.nodeId ?? null);
    setExecutionStatus('running');
  };

  const handleJumpToStep = (idx: number) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setIsPlaying(false);
    setCurrentStepIndex(idx);
    setSelectedNodeId(selectedFlow.steps[idx]?.nodeId ?? null);
  };

  const activeNode =
    currentStepIndex >= 0 && currentStepIndex < selectedFlow.steps.length
      ? selectedFlow.steps[currentStepIndex].nodeId
      : 'frontend';
  const activeLayer = NODE_TO_LAYER[activeNode] || 1;

  return (
    <div
      className={`min-h-screen lg:h-screen flex flex-col overflow-y-auto lg:overflow-hidden ${
        darkMode ? 'bg-[#090e1a] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
      }`}
    >
      {/* ══════════════════════════════════════════════════════════════════
          TOP PROTOCOL-EXPLORER HEADER BAR
          ══════════════════════════════════════════════════════════════════ */}
      <header
        className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
          darkMode ? 'bg-[#0f172a] border-slate-700' : 'bg-white border-slate-300'
        }`}
      >
        {/* Brand + Layer Indicator (TẦNG KIẾN TRÚC 1..7) */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-1.5 rounded border border-slate-300 text-slate-600 cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Brand matching Protocol Explorer corner-bracket backend server logo */}
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded border border-blue-200 bg-blue-50 text-[#154296] flex items-center justify-center relative">
              <ServerCog className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-black italic tracking-wide text-[#154296] dark:text-blue-400 leading-none">
                BANKINGCORE EXPLORER
              </div>
              <div className="text-[9.5px] font-bold tracking-widest text-slate-400 uppercase mt-1 leading-none">
                KIẾN TRÚC REQUEST → BACKEND → DB
              </div>
            </div>
          </div>

          {/* 7-Layer Stack Indicator matching "TẦNG OSI 1 2 3 4 5 6 7" */}
          <div className="hidden xl:flex flex-col gap-0.5 pl-4 border-l border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
              <span>Tầng Kiến Trúc</span>
              <span className="text-[#154296] dark:text-blue-400">{LAYER_NAMES[activeLayer]}</span>
            </div>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                <span
                  key={num}
                  title={LAYER_NAMES[num]}
                  className={`h-5 w-5 rounded text-[10px] font-mono font-extrabold flex items-center justify-center border transition-all ${
                    activeLayer === num
                      ? 'bg-[#154296] text-white border-[#154296]'
                      : darkMode
                      ? 'bg-slate-800 text-slate-400 border-slate-700'
                      : 'bg-white text-slate-500 border-slate-300'
                  }`}
                >
                  {num}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Center Search Input with Ctrl K badge */}
        <div className="relative flex-1 max-w-xs hidden sm:block">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm API, Controller, Service..."
            className={`w-full pl-8 pr-14 py-1.5 rounded border text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
              darkMode
                ? 'bg-slate-900 border-slate-700 text-slate-200 placeholder-slate-500'
                : 'bg-slate-50 border-slate-300 text-slate-800 placeholder-slate-400'
            }`}
          />
          <span className="absolute right-2 top-1.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[9.5px] font-mono font-bold text-slate-400">
            Ctrl K
          </span>
        </div>

        {/* Right Controls: Panel Layout Toggles + Actor JWT + Live/Sim Status + Theme */}
        <div className="flex items-center gap-2">
          {/* Panel Toggles matching screenshot + Focus Mode */}
          <div className="hidden md:flex items-center border border-slate-300 dark:border-slate-700 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSidebar((v) => !v)}
              className={`p-1.5 cursor-pointer ${showSidebar ? 'bg-blue-50 text-[#154296]' : 'bg-white text-slate-400'}`}
              title="Đóng / Mở Sidebar Trái"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowPacketStream((v) => !v)}
              className={`p-1.5 border-l border-slate-200 cursor-pointer ${
                showPacketStream ? 'bg-blue-50 text-[#154296]' : 'bg-white text-slate-400'
              }`}
              title="Đóng / Mở Luồng Gói Tin Dưới"
            >
              <PanelBottom className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowOverview((v) => !v)}
              className={`p-1.5 border-l border-slate-200 cursor-pointer ${
                showOverview ? 'bg-blue-50 text-[#154296]' : 'bg-white text-slate-400'
              }`}
              title="Đóng / Mở Bảng Tổng Quan Phải"
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleFocusMode}
              className={`p-1.5 border-l border-slate-200 cursor-pointer ${
                isFocusMode ? 'bg-[#154296] text-white' : 'bg-white text-slate-500 hover:text-[#154296]'
              }`}
              title={isFocusMode ? 'Thoát chế độ xem toàn sơ đồ' : 'Ẩn hết các thanh để xem Sơ đồ chính'}
            >
              {isFocusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Compact Actor JWT Buttons */}
          <div className="hidden xl:flex items-center gap-1">
            {DEMO_ACTORS.map((actor) => {
              const isAct = actorSession?.username === actor.username;
              return (
                <button
                  key={actor.username}
                  type="button"
                  disabled={loggingInActor === actor.username}
                  onClick={() => handleActorLogin(actor)}
                  className={`px-2 py-1 rounded border text-[10px] font-mono font-bold cursor-pointer flex items-center gap-1 ${
                    isAct
                      ? 'bg-[#154296] text-white border-[#154296]'
                      : darkMode
                      ? 'bg-slate-800 text-slate-300 border-slate-700'
                      : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'
                  }`}
                >
                  {isAct && <UserCheck className="h-3 w-3 text-emerald-300" />}
                  <span>{actor.short}</span>
                </button>
              );
            })}
          </div>

          {/* Backend Ping Pill */}
          <button
            type="button"
            onClick={checkBackendHealth}
            className={`px-2 py-1 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
              backendOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-amber-50 text-amber-800 border-amber-300'
            }`}
            title="Kiểm tra kết nối Edge Gateway (:8081)"
          >
            {backendOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            <span className="hidden sm:inline">{backendOnline ? 'ONLINE' : 'SIMULATOR'}</span>
          </button>

          {/* Theme Toggle (Sun / Moon) matching screenshot */}
          <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setDarkMode(false)}
              className={`p-1.5 cursor-pointer ${!darkMode ? 'bg-[#154296] text-white' : 'bg-slate-800 text-slate-400'}`}
              title="Giao diện Sáng (Blueprint)"
            >
              <Sun className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode(true)}
              className={`p-1.5 cursor-pointer ${darkMode ? 'bg-[#154296] text-white' : 'bg-white text-slate-500'}`}
              title="Giao diện Tối"
            >
              <Moon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════════
          4-PANE RESIZABLE EXPLORER WORKSPACE
          ══════════════════════════════════════════════════════════════════ */}
      <div
        className={`flex-1 min-h-0 flex p-2 overflow-hidden ${
          activeDrag ? 'select-none' : ''
        }`}
      >
        {/* LEFT PANE: SIDEBAR (CÁC LUỒNG BACKEND) */}
        {(showSidebar || mobileMenuOpen) && (
          <SidebarMenu
            modules={BACKEND_MODULES}
            selectedFlow={selectedFlow}
            currentStepIndex={currentStepIndex}
            searchQuery={searchQuery}
            onSelectFlow={handleSelectFlow}
            onJumpToStep={handleJumpToStep}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onCollapse={() => setShowSidebar(false)}
            widthPx={sidebarWidth}
            darkMode={darkMode}
          />
        )}

        {/* DRAG HANDLE: LEFT SIDEBAR <-> CENTER WORKSPACE */}
        {showSidebar && (
          <div
            onPointerDown={(e) => startResize('sidebar', e)}
            onDoubleClick={() => setSidebarWidth(300)}
            title="Kéo để thay đổi độ rộng Sidebar (Nhấp đúp để đặt lại)"
            className={`hidden lg:flex w-2 shrink-0 cursor-col-resize items-center justify-center group transition-colors ${
              activeDrag === 'sidebar' ? 'bg-blue-500/20' : 'hover:bg-blue-500/10'
            }`}
          >
            <div
              className={`w-0.5 h-10 rounded-full transition-colors ${
                activeDrag === 'sidebar' ? 'bg-blue-600' : 'bg-slate-300 group-hover:bg-blue-500'
              }`}
            />
          </div>
        )}

        {/* RIGHT WORKSPACE: TOP (DIAGRAM + OVERVIEW) & BOTTOM (PACKET STREAM) */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Top Split: Isometric Topology Canvas + Right Overview Panel */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
              <TopologyDiagram
                flow={selectedFlow}
                currentStepIndex={currentStepIndex}
                selectedNodeId={selectedNodeId}
                onSelectNode={(id) => setSelectedNodeId(id)}
                onJumpToStep={handleJumpToStep}
                executionStatus={executionStatus}
                executionResult={executionResult}
                failedStepIndex={failedStepIndex}
                onOpenResponseModal={() => setShowResponseModal(true)}
                resolvedUrl={resolvedUrl}
                bodyText={bodyText}
                authHeaderPreview={
                  actorSession
                    ? `Bearer ${actorSession.token.slice(0, 22)}... (${actorSession.role})`
                    : 'None (Anonymous)'
                }
                idempotencyKey={idempotencyKey}
                onExecute={handleRunFlow}
                isPlaying={isPlaying}
                speedMultiplier={speedMultiplier}
                onChangeSpeed={setSpeedMultiplier}
                onStepBack={handleStepBack}
                onStepForward={handleStepForward}
                onReset={handleReset}
                darkMode={darkMode}
                showSidebar={showSidebar}
                onOpenSidebar={() => setShowSidebar(true)}
                showOverview={showOverview}
                onOpenOverview={() => setShowOverview(true)}
                showPacketStream={showPacketStream}
                onOpenPacketStream={() => setShowPacketStream(true)}
                isFocusMode={isFocusMode}
                onToggleFocusMode={handleToggleFocusMode}
              />
            </div>

            {/* DRAG HANDLE: DIAGRAM <-> RIGHT OVERVIEW PANEL */}
            {showOverview && (
              <div
                onPointerDown={(e) => startResize('overview', e)}
                onDoubleClick={() => setOverviewWidth(340)}
                title="Kéo để thay đổi độ rộng Bảng Tổng Quan (Nhấp đúp để đặt lại)"
                className={`hidden lg:flex w-2 shrink-0 cursor-col-resize items-center justify-center group transition-colors ${
                  activeDrag === 'overview' ? 'bg-blue-500/20' : 'hover:bg-blue-500/10'
                }`}
              >
                <div
                  className={`w-0.5 h-10 rounded-full transition-colors ${
                    activeDrag === 'overview' ? 'bg-blue-600' : 'bg-slate-300 group-hover:bg-blue-500'
                  }`}
                />
              </div>
            )}

            {showOverview && (
              <div
                style={{ ['--overview-w' as string]: `${overviewWidth}px` }}
                className="w-full lg:w-[var(--overview-w)] shrink-0 overflow-hidden mt-2 lg:mt-0"
              >
                <OverviewPanel
                  flow={selectedFlow}
                  currentStepIndex={currentStepIndex}
                  selectedNodeId={selectedNodeId}
                  backendOnline={backendOnline}
                  pathParams={pathParams}
                  onChangePathParam={(k, v) => setPathParams((prev) => ({ ...prev, [k]: v }))}
                  queryParams={queryParams}
                  onChangeQueryParam={(k, v) => setQueryParams((prev) => ({ ...prev, [k]: v }))}
                  bodyText={bodyText}
                  onChangeBodyText={setBodyText}
                  idempotencyKey={idempotencyKey}
                  onRegenerateIdempotency={() => setIdempotencyKey(`SIM-${Date.now()}`)}
                  resolvedUrl={resolvedUrl}
                  authHeaderPreview={
                    actorSession
                      ? `Bearer ${actorSession.token.slice(0, 22)}... (${actorSession.role})`
                      : 'None (Anonymous)'
                  }
                  executionResult={executionResult}
                  executionStatus={executionStatus}
                  onExecute={handleRunFlow}
                  onCollapse={() => setShowOverview(false)}
                  darkMode={darkMode}
                />
              </div>
            )}
          </div>

          {/* DRAG HANDLE: TOP DIAGRAM <-> BOTTOM PACKET STREAM BAR */}
          {showPacketStream && (
            <div
              onPointerDown={(e) => startResize('packet', e)}
              onDoubleClick={() => setPacketHeight(230)}
              title="Kéo lên/xuống để thay đổi chiều cao Luồng Gói Tin (Nhấp đúp để đặt lại)"
              className={`h-2 shrink-0 cursor-row-resize flex items-center justify-center group transition-colors ${
                activeDrag === 'packet' ? 'bg-blue-500/20' : 'hover:bg-blue-500/10'
              }`}
            >
              <div
                className={`h-0.5 w-14 rounded-full transition-colors ${
                  activeDrag === 'packet' ? 'bg-blue-600' : 'bg-slate-300 group-hover:bg-blue-500'
                }`}
              />
            </div>
          )}

          {/* Bottom Pane: Packet Stream & Execution Step Table (LUỒNG GÓI TIN) */}
          {showPacketStream && (
            <PacketStreamTable
              flow={selectedFlow}
              currentStepIndex={currentStepIndex}
              isPlaying={isPlaying}
              speedMultiplier={speedMultiplier}
              onChangeSpeed={setSpeedMultiplier}
              onPlay={handleRunFlow}
              onStepBack={handleStepBack}
              onStepForward={handleStepForward}
              onReset={handleReset}
              onJumpToStep={handleJumpToStep}
              onCollapse={() => setShowPacketStream(false)}
              heightPx={packetHeight}
              resolvedUrl={resolvedUrl}
              bodyText={bodyText}
              authHeaderPreview={
                actorSession
                  ? `Bearer ${actorSession.token.slice(0, 22)}... (${actorSession.role})`
                  : 'None (Anonymous)'
              }
              idempotencyKey={idempotencyKey}
              executionResult={executionResult}
              darkMode={darkMode}
            />
          )}
        </div>
      </div>

      <ResponseResultModal
        isOpen={showResponseModal}
        onClose={() => setShowResponseModal(false)}
        flow={selectedFlow}
        resolvedUrl={resolvedUrl}
        executionResult={executionResult}
        executionStatus={executionStatus}
        actorSummary={
          actorSession
            ? `${actorSession.username} (${actorSession.role})`
            : 'Anonymous (Public / Simulator)'
        }
        currentStepIndex={currentStepIndex}
        darkMode={darkMode}
      />
    </div>
  );
}

export default App;
