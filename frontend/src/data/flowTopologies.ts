import type { BackendFlowOption, EdgeKind, FlowStep, NodeId } from './backendFlows';

export type DiagramNodeId = NodeId | 'dto';

export interface DiagramNodeConfig {
  id: DiagramNodeId;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  badge?: string;
}

export interface DiagramEdgeConfig {
  id: string;
  from: DiagramNodeId;
  to: DiagramNodeId;
  label?: string;
  kind: EdgeKind;
  dashed?: boolean;
  /** Distinguish Outbound Request flow ("luồng đi") vs Return Response flow ("luồng về") */
  direction?: 'outbound' | 'return';
  /** Perpendicular arc offset in SVG px so parallel forward/back lines don't overlap */
  curveOffset?: number;
}

export interface FlowTopologySpec {
  modelTag: string;
  layoutTitle: string;
  nodes: DiagramNodeConfig[];
  edges: DiagramEdgeConfig[];
  /** Special multi-hop response path back to Frontend when edgeKind === 'response' */
  responsePathOrder: DiagramNodeId[];
}

export const DIAGRAM_CANVAS_W = 1560;
export const DIAGRAM_CANVAS_H = 740;

export type DiagramZoneId = 'frontend' | 'backend' | 'database' | 'infra';

export interface ZoneBox {
  zone: DiagramZoneId;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const NODE_CENTER_META: Record<DiagramNodeId, { dx: number; dy: number; radius: number }> = {
  frontend: { dx: 52, dy: 28, radius: 50 },
  gateway: { dx: 44, dy: 30, radius: 44 },
  security: { dx: 42, dy: 30, radius: 42 },
  dto: { dx: 44, dy: 26, radius: 42 },
  controller: { dx: 44, dy: 30, radius: 44 },
  service: { dx: 46, dy: 42, radius: 48 },
  intermodule: { dx: 52, dy: 26, radius: 44 },
  repository: { dx: 44, dy: 28, radius: 44 },
  postgres: { dx: 46, dy: 44, radius: 44 },
  redis: { dx: 42, dy: 34, radius: 42 },
  kafka: { dx: 56, dy: 38, radius: 48 },
};

export interface StationMetaInfo {
  title: string;
  subtitle: string;
  roleDesc: string;
  nodeIds: NodeId[];
}

export function getDiagramNodeInfo(
  nodeId: DiagramNodeId,
  flow: BackendFlowOption
): StationMetaInfo {
  switch (nodeId) {
    case 'frontend':
      return {
        title: 'Frontend Client Workstation',
        subtitle: 'localhost:5173 · React + Axios',
        roleDesc: 'Khởi tạo HTTP Request, đính kèm JWT Access Token, Idempotency-Key và hiển thị JSON Response.',
        nodeIds: ['frontend'],
      };
    case 'gateway':
      return {
        title: 'API Gateway (Spring Cloud)',
        subtitle: ':8081 Netty Gateway · Routing & Tracing',
        roleDesc: 'Định tuyến qua cổng Edge 8081, sinh/truyền X-Correlation-Id và log độ trễ đầu-cuối.',
        nodeIds: ['gateway'],
      };
    case 'security':
      return {
        title: 'Security & RBAC Firewall',
        subtitle: flow.requiredRole + ' · JwtAuth & @PreAuthorize',
        roleDesc: 'Xác thực chữ ký JWT HMAC-SHA256, nạp SecurityContext, kiểm tra Rate Limit và quyền IDOR/RBAC.',
        nodeIds: ['security'],
      };
    case 'dto':
      return {
        title: 'DTO & Jakarta @Valid Validation',
        subtitle: `${flow.method} Request/Response Mapping`,
        roleDesc: 'Ánh xạ JSON Body / Path / Query Params sang Record/DTO Java và kiểm tra @NotBlank, @Positive, Size.',
        nodeIds: ['controller'],
      };
    case 'controller':
      return {
        title: flow.nodeMeta.controllerFile,
        subtitle: flow.nodeMeta.controllerDetail,
        roleDesc: 'Tiếp nhận HTTP Request đã xác thực từ Gateway/Security và điều phối xuống tầng Service.',
        nodeIds: ['controller'],
      };
    case 'service':
      return {
        title: flow.nodeMeta.serviceFile,
        subtitle: flow.nodeMeta.serviceDetail,
        roleDesc: 'Xử lý toàn bộ logic nghiệp vụ ngân hàng trong ranh giới giao dịch @Transactional.',
        nodeIds: ['service'],
      };
    case 'intermodule':
      return {
        title: flow.nodeMeta.intermoduleFile || 'Cross-Module & Double-Entry Ledger',
        subtitle: flow.nodeMeta.intermoduleDetail || 'AccountApi · LedgerApi · AuditApi',
        roleDesc: 'Giao tiếp nội bộ giữa các module: khóa tài khoản chống Deadlock, hạch toán sổ cái kép và audit.',
        nodeIds: ['intermodule'],
      };
    case 'repository':
      return {
        title: flow.nodeMeta.repositoryFile,
        subtitle: flow.nodeMeta.repositoryDetail,
        roleDesc: 'Tầng Hibernate / Spring Data JPA chuyển lời gọi Java thành câu lệnh SQL an toàn.',
        nodeIds: ['repository'],
      };
    case 'postgres':
      return {
        title: 'PostgreSQL ACID Database (:5433)',
        subtitle: `Tables: ${flow.nodeMeta.dbTables.join(', ')}`,
        roleDesc: 'Lưu trữ bền vững chuẩn ACID, khóa bi quan FOR UPDATE và sổ cái bất biến append-only.',
        nodeIds: ['postgres'],
      };
    case 'redis':
      return {
        title: 'Redis Cache & Rate Limiter (:6379)',
        subtitle: flow.nodeMeta.redisDetail || 'In-Memory Token Bucket / Cache',
        roleDesc: 'Lưu bộ đếm Rate Limit theo IP/User (INCR + EXPIRE 60s) và bảo vệ chống Brute-Force/Spam.',
        nodeIds: ['redis'],
      };
    case 'kafka':
      return {
        title: 'Apache Kafka Event Bus (:9092)',
        subtitle: flow.nodeMeta.kafkaDetail || 'Async Domain Events & Notification',
        roleDesc: 'Phát và tiêu thụ sự kiện bất đồng bộ sau commit DB để gửi thông báo email / in-app alert.',
        nodeIds: ['kafka'],
      };
  }
}

/**
 * Resolves which granular diagram node corresponds to a step inside a specific flow topology.
 */
export function resolveVisualNodeForStep(
  step: FlowStep,
  topology: FlowTopologySpec
): DiagramNodeId {
  const present = new Set(topology.nodes.map((n) => n.id));

  if (
    step.sqlOrOperation?.toUpperCase().includes('REDIS') &&
    present.has('redis')
  ) {
    return 'redis';
  }

  if (
    step.edgeKind === 'async' &&
    step.nodeId === 'kafka' &&
    present.has('kafka')
  ) {
    return 'kafka';
  }

  if (
    step.nodeId === 'controller' &&
    step.edgeKind !== 'response' &&
    present.has('dto') &&
    (step.methodSignature.includes('@Valid') ||
      step.title.toLowerCase().includes('request') ||
      step.title.toLowerCase().includes('validate'))
  ) {
    return 'dto';
  }

  if (present.has(step.nodeId)) {
    return step.nodeId;
  }

  if (step.nodeId === 'repository' && present.has('postgres')) return 'postgres';
  if (step.nodeId === 'security' && present.has('gateway')) return 'gateway';
  if (step.nodeId === 'service' && present.has('controller')) return 'controller';

  return topology.nodes[0]?.id ?? 'frontend';
}

function dtoSubtitle(flow: BackendFlowOption): string {
  const sig = flow.steps.find((s) => s.methodSignature.includes('@Valid') || s.methodSignature.includes('Request'))?.methodSignature;
  if (sig) {
    const match = sig.match(/([A-Z][A-Za-z0-9]+Request)/);
    if (match) return `@Valid ${match[1]}`;
  }
  if (Object.keys(flow.defaultQueryParams || {}).length > 0) return 'Query & Pageable DTO';
  if (Object.keys(flow.defaultPathParams || {}).length > 0) return 'PathVariable Validator';
  return flow.method === 'GET' ? 'Query DTO' : '@Valid JSON Request';
}

export function getNodeZone(nodeId: DiagramNodeId): DiagramZoneId {
  if (nodeId === 'frontend') return 'frontend';
  if (nodeId === 'postgres') return 'database';
  if (nodeId === 'redis' || nodeId === 'kafka') return 'infra';
  return 'backend';
}

function getNodeVisualVerticalBounds(nodeId: DiagramNodeId): { topOffset: number; bottomOffset: number } {
  const bottomOffset =
    nodeId === 'postgres' ? 126 : nodeId === 'service' ? 122 : nodeId === 'frontend' ? 106 : 98;
  return { topOffset: -24, bottomOffset };
}

/**
 * Dynamically computes architectural zone boundary boxes around current node positions
 * so dragging any node updates its parent boundary box cleanly in real time.
 */
export function computeZoneBoxes(
  nodes: DiagramNodeConfig[],
  getPos: (nodeId: DiagramNodeId) => { x: number; y: number }
): ZoneBox[] {
  const buckets: Record<DiagramZoneId, DiagramNodeConfig[]> = {
    frontend: [],
    backend: [],
    database: [],
    infra: [],
  };

  for (const node of nodes) {
    buckets[getNodeZone(node.id)].push(node);
  }

  const orderedZones: DiagramZoneId[] = ['frontend', 'backend', 'database', 'infra'];
  const boxes: ZoneBox[] = [];

  for (const zone of orderedZones) {
    const group = buckets[zone];
    if (group.length === 0) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of group) {
      const pos = getPos(node.id);
      const center = NODE_CENTER_META[node.id];
      const cx = pos.x + center.dx;
      const { topOffset, bottomOffset } = getNodeVisualVerticalBounds(node.id);
      minX = Math.min(minX, cx - 78);
      maxX = Math.max(maxX, cx + 78);
      minY = Math.min(minY, pos.y + topOffset);
      maxY = Math.max(maxY, pos.y + bottomOffset);
    }

    const padX = 20;
    const padTop = 36;
    const padBottom = 16;

    let x = minX - padX;
    let w = maxX - minX + padX * 2;

    let title = 'FRONTEND • :5173';
    if (zone === 'backend') title = 'BACKEND CORE & GATEWAY';
    else if (zone === 'database') title = 'DATABASE • PostgreSQL :5433';
    else if (zone === 'infra') {
      const hasRedis = group.some((n) => n.id === 'redis');
      const hasKafka = group.some((n) => n.id === 'kafka');
      if (hasRedis && hasKafka) title = 'CACHE & EVENT BUS • Redis / Kafka';
      else if (hasRedis) title = 'CACHE • Redis :6379';
      else title = 'EVENT BUS • Kafka :9092';
    }

    const minWidth = zone === 'backend' ? 245 : zone === 'infra' && group.length === 1 ? 210 : 196;
    if (w < minWidth) {
      x -= (minWidth - w) / 2;
      w = minWidth;
    }

    const y = minY - padTop;
    const h = maxY - minY + padTop + padBottom;

    boxes.push({
      zone,
      title,
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
    });
  }

  return boxes;
}

function getOutboundStepLabel(edge: DiagramEdgeConfig): string | undefined {
  if (edge.label) {
    return edge.label.startsWith('⇄') ? edge.label.replace(/^⇄\s*/, '→ ') : edge.label;
  }
  const key = `${edge.from}->${edge.to}`;
  switch (key) {
    case 'gateway->security':
      return '→ Auth';
    case 'security->dto':
      return '→ Bind';
    case 'dto->controller':
      return '→ @Valid';
    case 'security->controller':
      return '→ Principal';
    case 'controller->service':
      return '→ Gọi Svc';
    case 'service->intermodule':
      return '→ Module API';
    case 'intermodule->repository':
    case 'service->repository':
      return '→ JPA';
    case 'repository->postgres':
      return '→ SQL';
    default:
      return edge.label;
  }
}

function getReturnStepLabel(edge: DiagramEdgeConfig, finalResLabel?: string): string {
  const key = `${edge.from}->${edge.to}`;
  switch (key) {
    case 'frontend->gateway':
      return finalResLabel || '← Về: 200 JSON';
    case 'gateway->security':
      return '← Gateway Res';
    case 'security->controller':
      return '← Res Filter';
    case 'security->redis':
      return '← Quota OK';
    case 'controller->service':
      return '← DTO Result';
    case 'service->intermodule':
      return '← API Result';
    case 'intermodule->repository':
    case 'service->repository':
      return '← Entity';
    case 'repository->postgres':
      return edge.label?.includes('INSERT') || edge.label?.includes('Commit')
        ? '← Committed'
        : '← DB Rows';
    default:
      return '← Về';
  }
}

/**
 * Expands synchronous Backend & Data calls into explicit bidirectional Go ("→ Đi") and Return ("← Về") lanes.
 */
function synthesizeBidirectionalEdges(
  rawEdges: DiagramEdgeConfig[],
  nodeMap: Map<DiagramNodeId, DiagramNodeConfig>
): DiagramEdgeConfig[] {
  const finalResEdge = rawEdges.find((e) => e.id === 'e-res');
  const finalResLabel = finalResEdge?.label;
  const hasGateway = nodeMap.has('gateway');
  const hasController = nodeMap.has('controller');
  const hasRepository = nodeMap.has('repository');

  const result: DiagramEdgeConfig[] = [];
  const seenPairs = new Set<string>();

  const pushUnique = (edge: DiagramEdgeConfig) => {
    const k = `${edge.from}->${edge.to}:${edge.direction ?? 'outbound'}`;
    if (seenPairs.has(k)) return;
    seenPairs.add(k);
    result.push(edge);
  };

  for (const edge of rawEdges) {
    if (!nodeMap.has(edge.from) || !nodeMap.has(edge.to)) continue;

    // Replace direct DB->Service/Controller shortcut with step-by-step Repository->... return chain when repository exists
    if (edge.id === 'e-ret-db' && hasRepository) {
      continue;
    }

    // Replace Controller->Frontend jump with step-by-step return chain when Gateway exists
    if (edge.id === 'e-res' && edge.from !== 'gateway' && hasGateway) {
      continue;
    }

    // Async Kafka event edges remain crisp 1-way async dashed purple lines
    if (edge.from === 'kafka' || edge.to === 'kafka') {
      pushUnique({ ...edge, direction: edge.direction ?? 'outbound', dashed: edge.dashed ?? true });
      continue;
    }

    // Request DTO validation edges flow forward; Controller returns response straight back to Security Filter
    if (edge.from === 'dto' || edge.to === 'dto') {
      pushUnique({
        ...edge,
        label: getOutboundStepLabel(edge),
        direction: 'outbound',
        curveOffset: edge.curveOffset ?? 0,
      });
      continue;
    }

    // Paired Bidirectional Synchronous Channel (Top/Right lane Outbound, Bottom/Left lane Return)
    const pairCurve = -44;
    pushUnique({
      ...edge,
      label: getOutboundStepLabel(edge),
      direction: 'outbound',
      curveOffset: pairCurve,
    });

    const isGatewayReturn = edge.from === 'frontend' && edge.to === 'gateway';
    pushUnique({
      id: isGatewayReturn ? 'e-res' : `${edge.id}-ret`,
      from: edge.to,
      to: edge.from,
      label: getReturnStepLabel(edge, finalResLabel),
      kind: 'response',
      direction: 'return',
      dashed: true,
      curveOffset: pairCurve,
    });
  }

  // Controller -> Security Filter return link when DTO sat between Security and Controller
  if (hasController && nodeMap.has('security')) {
    const hasReturnToSec = result.some((e) => e.from === 'controller' && e.to === 'security');
    if (!hasReturnToSec) {
      pushUnique({
        id: 'e-ctrl-sec-ret',
        from: 'controller',
        to: 'security',
        label: '← Res Filter',
        kind: 'response',
        direction: 'return',
        dashed: true,
        curveOffset: 0,
      });
    }
  }

  return result;
}

/**
 * Deterministic tiered architecture auto-layout algorithm:
 * - Groups nodes cleanly into Frontend | Backend | Database | Cache & Event Bus zones.
 * - Collapses empty Backend sub-columns while maintaining clean horizontal & vertical gutters.
 * - Aligns outbound flow tracks cleanly and prevents node/label/edge collisions.
 * - Synthesizes explicit bidirectional Go & Return links across all processing stages.
 */
function applyAutoArchitectureLayout(spec: FlowTopologySpec): FlowTopologySpec {
  const present = new Set<DiagramNodeId>(spec.nodes.map((n) => n.id));
  const hasFrontend = present.has('frontend');
  const hasGateway = present.has('gateway');
  const hasSecurity = present.has('security');
  const hasDto = present.has('dto');
  const hasController = present.has('controller');
  const hasService = present.has('service');
  const hasIntermodule = present.has('intermodule');
  const hasRepository = present.has('repository');
  const hasPostgres = present.has('postgres');
  const hasRedis = present.has('redis');
  const hasKafka = present.has('kafka');

  const ZONE_GUTTER = 252;
  const INNER_COL_STEP = 196;
  const ROW_0 = 0;
  const ROW_1 = 182;
  const ROW_INFRA = 416;

  const colX: Partial<Record<'frontend' | 'edge' | 'ctrl' | 'service' | 'intermodule' | 'repo' | 'postgres', number>> = {};
  let cursorX = 0;

  if (hasFrontend) {
    colX.frontend = cursorX;
    cursorX += ZONE_GUTTER;
  }

  let backendStarted = false;
  const pushBackendCol = (key: 'edge' | 'ctrl' | 'service' | 'intermodule' | 'repo') => {
    if (backendStarted) {
      cursorX += INNER_COL_STEP;
    }
    colX[key] = cursorX;
    backendStarted = true;
  };

  if (hasGateway || hasSecurity) pushBackendCol('edge');
  if (hasController || hasDto) pushBackendCol('ctrl');
  if (hasService) pushBackendCol('service');
  if (hasIntermodule) pushBackendCol('intermodule');
  if (hasRepository) pushBackendCol('repo');

  if (hasPostgres) {
    if (backendStarted || hasFrontend) {
      cursorX += ZONE_GUTTER;
    }
    colX.postgres = cursorX;
  }

  const rawPos: Partial<Record<DiagramNodeId, { x: number; y: number }>> = {};

  if (hasFrontend && colX.frontend !== undefined) {
    rawPos.frontend = { x: colX.frontend, y: ROW_0 };
  }
  if (hasGateway && colX.edge !== undefined) {
    rawPos.gateway = { x: colX.edge, y: ROW_0 };
  }
  if (hasSecurity && colX.edge !== undefined) {
    rawPos.security = { x: colX.edge, y: hasGateway ? ROW_1 : ROW_0 };
  }
  if (hasController && colX.ctrl !== undefined) {
    rawPos.controller = { x: colX.ctrl, y: ROW_0 };
  }
  if (hasDto && colX.ctrl !== undefined) {
    rawPos.dto = { x: colX.ctrl, y: hasController ? ROW_1 : ROW_0 };
  }
  if (hasService && colX.service !== undefined) {
    rawPos.service = { x: colX.service, y: hasIntermodule ? ROW_1 : ROW_0 };
  }
  if (hasIntermodule && colX.intermodule !== undefined) {
    rawPos.intermodule = { x: colX.intermodule, y: ROW_1 };
  }
  if (hasRepository && colX.repo !== undefined) {
    rawPos.repository = { x: colX.repo, y: hasIntermodule ? ROW_1 : ROW_0 };
  }
  if (hasPostgres && colX.postgres !== undefined) {
    rawPos.postgres = { x: colX.postgres, y: ROW_0 };
  }
  if (hasRedis) {
    rawPos.redis = {
      x: colX.edge ?? colX.ctrl ?? 0,
      y: ROW_INFRA,
    };
  }
  if (hasKafka) {
    const isConsumerToDb = spec.edges.some((e) => e.from === 'kafka' && e.to === 'postgres');
    rawPos.kafka = {
      x: isConsumerToDb ? (colX.postgres ?? colX.repo ?? 0) : (colX.service ?? colX.ctrl ?? 0),
      y: ROW_INFRA,
    };
  }

  // Compute bounding box of zone frames so the whole diagram centers cleanly inside viewBox
  const rawBoxes = computeZoneBoxes(spec.nodes, (id) => rawPos[id] ?? { x: 0, y: 0 });
  let minBx = Infinity;
  let minBy = Infinity;
  let maxBx = -Infinity;
  let maxBy = -Infinity;
  for (const box of rawBoxes) {
    minBx = Math.min(minBx, box.x);
    minBy = Math.min(minBy, box.y);
    maxBx = Math.max(maxBx, box.x + box.w);
    maxBy = Math.max(maxBy, box.y + box.h);
  }

  const totalW = Number.isFinite(minBx) ? maxBx - minBx : 600;
  const totalH = Number.isFinite(minBy) ? maxBy - minBy : 200;

  const minTopSky = 64;
  const offsetX = Math.round((DIAGRAM_CANVAS_W - totalW) / 2 - minBx);
  const centeredOffsetY = Math.round((DIAGRAM_CANVAS_H - totalH) / 2 - minBy);
  const offsetY = Math.max(Math.round(minTopSky - minBy), centeredOffsetY);

  const laidOutNodes: DiagramNodeConfig[] = spec.nodes.map((node) => {
    const p = rawPos[node.id] ?? { x: node.x, y: node.y };
    return {
      ...node,
      x: p.x + offsetX,
      y: p.y + offsetY,
    };
  });

  const nodeMap = new Map(laidOutNodes.map((n) => [n.id, n]));
  const laidOutEdges = synthesizeBidirectionalEdges(spec.edges, nodeMap);
  const fullReturnOrder: DiagramNodeId[] = (
    ['postgres', 'repository', 'intermodule', 'service', 'controller', 'security', 'gateway', 'frontend'] as DiagramNodeId[]
  ).filter((id) => present.has(id));

  return {
    ...spec,
    nodes: laidOutNodes,
    edges: laidOutEdges,
    responsePathOrder: fullReturnOrder.length >= 2 ? fullReturnOrder : spec.responsePathOrder,
  };
}

/**
 * Builds a distinct raw architecture topology tailored specifically to each flow / business model.
 */
function buildRawTopologyForFlow(flow: BackendFlowOption): FlowTopologySpec {
  const ctrlShort = flow.nodeMeta.controllerFile.replace('.java', '');
  const svcShort = flow.nodeMeta.serviceFile.replace('.java', '');
  const repoShort = flow.nodeMeta.repositoryFile.replace('.java', '');
  const dbShort = flow.nodeMeta.dbTables.slice(0, 2).join(', ');

  // 0. Reactive Edge API Gateway Health Check (Edge Only - does not call Core or DB)
  if (flow.id === 'gateway-health') {
    return {
      modelTag: 'REACTIVE EDGE GATEWAY ONLY',
      layoutTitle: 'Luồng đi (trên) & Luồng về (dưới) trực tiếp tại Edge Gateway (:8081)',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: 'React :5173', x: 185, y: 185 },
        { id: 'gateway', title: 'GatewayHealthController', subtitle: 'WebFlux Mono (:8081)', x: 645, y: 185 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: GET /gateway/health', kind: 'http', direction: 'outbound', curveOffset: -55 },
        { id: 'e-res', from: 'gateway', to: 'frontend', label: '← Về: 200 Mono UP', kind: 'response', direction: 'return', dashed: true, curveOffset: -55 },
      ],
      responsePathOrder: ['gateway', 'frontend'],
    };
  }

  // 1. Minimal Fast-Path Health Check (no DTO, no Service, no Repo, no DB)
  if (flow.id === 'health-check') {
    return {
      modelTag: 'FAST-PATH HEALTH PING',
      layoutTitle: 'Sơ đồ tuyến tính tối giản: Luồng đi qua Gateway/Security & Luồng về 200 OK',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: 'React :5173', x: 75, y: 205 },
        { id: 'gateway', title: 'API Gateway', subtitle: 'CorrelationIdFilter :8081', x: 325, y: 185 },
        { id: 'security', title: 'SecurityConfig', subtitle: 'permitAll() Public', x: 575, y: 185 },
        { id: 'controller', title: ctrlShort, subtitle: '@GetMapping /health', x: 830, y: 205 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: GET /health', kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', label: '→ X-Correlation-Id', kind: 'internal', direction: 'outbound' },
        { id: 'e-sc', from: 'security', to: 'controller', label: '→ permitAll', kind: 'internal', direction: 'outbound' },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: 200 OK UP', kind: 'response', direction: 'return', dashed: true, curveOffset: 115 },
      ],
      responsePathOrder: ['controller', 'security', 'gateway', 'frontend'],
    };
  }

  // 2. Gateway Rate-Limit & Redis Token Bucket Tracing
  if (flow.id === 'gateway-tracing') {
    return {
      modelTag: 'GATEWAY + REDIS RATE-LIMIT',
      layoutTitle: 'Luồng đi qua Gateway → Redis Bucket (:6379) & Auth Core → Luồng về UserProfile',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: 'Bearer JWT Header', x: 45, y: 195 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Latency & CorrelationId', x: 235, y: 165 },
        { id: 'security', title: 'RateLimit + JwtFilter', subtitle: 'HMAC-SHA256 Check', x: 440, y: 90 },
        { id: 'redis', title: 'Redis Cache :6379', subtitle: 'INCR rate_limit:<ip>', x: 440, y: 325 },
        { id: 'controller', title: ctrlShort, subtitle: '/auth/me Endpoint', x: 660, y: 85 },
        { id: 'service', title: svcShort, subtitle: 'getCurrentUserProfile()', x: 865, y: 145 },
        { id: 'repository', title: repoShort, subtitle: 'findById(userId)', x: 865, y: 295 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 660, y: 335 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: GET /auth/me', kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', label: '→ Forward Header', kind: 'internal', direction: 'outbound' },
        { id: 'e-sr', from: 'security', to: 'redis', label: '⇄ INCR / Quota', kind: 'async', direction: 'outbound', curveOffset: -14 },
        { id: 'e-sc', from: 'security', to: 'controller', label: '→ Authenticated', kind: 'internal', direction: 'outbound' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal', direction: 'outbound' },
        { id: 'e-srepo', from: 'service', to: 'repository', kind: 'internal', direction: 'outbound' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ SELECT users', kind: 'sql', direction: 'outbound' },
        { id: 'e-ret-db', from: 'postgres', to: 'controller', label: '← DB Entity', kind: 'response', direction: 'return', dashed: true, curveOffset: -36 },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: 200 UserProfile', kind: 'response', direction: 'return', dashed: true, curveOffset: 130 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 3. Auth Login (Redis Anti Brute-Force + DTO + BCrypt + JWT/Audit + PostgreSQL)
  if (flow.id === 'auth-login') {
    return {
      modelTag: 'AUTH SECURITY + REDIS + AUDIT',
      layoutTitle: 'Luồng đi (Brute-Force Guard → BCrypt → DB) & Luồng về (JWT Tokens)',
      nodes: [
        { id: 'frontend', title: 'Frontend Login UI', subtitle: 'POST /auth/login', x: 35, y: 215 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'CorrelationIdFilter', x: 210, y: 165 },
        { id: 'security', title: 'RateLimitingFilter', subtitle: 'Anti Brute-Force', x: 390, y: 80 },
        { id: 'redis', title: 'Redis :6379', subtitle: 'rate_limit:login:<ip>', x: 300, y: 340 },
        { id: 'dto', title: 'LoginRequest DTO', subtitle: '@Valid @NotBlank', x: 580, y: 70 },
        { id: 'controller', title: ctrlShort, subtitle: '@PostMapping /login', x: 765, y: 70 },
        { id: 'service', title: svcShort, subtitle: 'BCrypt & Lockout Check', x: 765, y: 215 },
        { id: 'intermodule', title: 'JwtToken + AuditApi', subtitle: 'Sign JWT + USER_LOGIN', x: 550, y: 235 },
        { id: 'repository', title: 'RefreshTokenRepo', subtitle: 'Save Token & AuditLog', x: 765, y: 350 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'users, refresh_tokens', x: 960, y: 285 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: POST JSON', kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
        { id: 'e-sr', from: 'security', to: 'redis', label: '⇄ Check Limit', kind: 'async', direction: 'outbound' },
        { id: 'e-sd', from: 'security', to: 'dto', label: '→ Bind Body', kind: 'internal', direction: 'outbound' },
        { id: 'e-dc', from: 'dto', to: 'controller', label: '→ @Valid OK', kind: 'internal', direction: 'outbound' },
        { id: 'e-cs', from: 'controller', to: 'service', label: '→ login()', kind: 'internal', direction: 'outbound' },
        { id: 'e-sm', from: 'service', to: 'intermodule', label: '→ Issue JWT', kind: 'internal', direction: 'outbound' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal', direction: 'outbound' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ INSERT tokens', kind: 'sql', direction: 'outbound' },
        { id: 'e-ret-db', from: 'postgres', to: 'controller', label: '← User + Tokens', kind: 'response', direction: 'return', dashed: true, curveOffset: 95 },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: Access + Refresh JWT', kind: 'response', direction: 'return', dashed: true, curveOffset: 135 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 4. Full Enterprise ACID Core Transaction (11 nodes: Redis + DTO + Controller + Service + Ledger + Repo + PostgreSQL + Kafka)
  if (flow.id === 'txn-transfer') {
    return {
      modelTag: 'ACID CORE + LOCK + LEDGER + KAFKA',
      layoutTitle: 'Luồng đi (Redis → DTO → Lock → Ledger → DB → Kafka) & Luồng về (201 TXN-*)',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: '+ Idempotency-Key', x: 35, y: 215 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Route & CorrelationId', x: 210, y: 165 },
        { id: 'security', title: 'Security & JWT', subtitle: 'User Auth + Limit', x: 390, y: 80 },
        { id: 'redis', title: 'Redis :6379', subtitle: 'RateLimit Counter', x: 225, y: 340 },
        { id: 'dto', title: 'TransferRequest DTO', subtitle: '@Valid Amount > 0', x: 575, y: 70 },
        { id: 'controller', title: ctrlShort, subtitle: '@PostMapping /transfer', x: 765, y: 70 },
        { id: 'service', title: svcShort, subtitle: 'Idempotency REQUIRES_NEW', x: 580, y: 220 },
        { id: 'intermodule', title: 'Account + LedgerApi', subtitle: 'UUID Lock Order + 2-Entry', x: 775, y: 220 },
        { id: 'repository', title: 'JPA Repositories', subtitle: 'SELECT ... FOR UPDATE', x: 960, y: 130 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'accounts, txn, ledger', x: 960, y: 335 },
        { id: 'kafka', title: 'Kafka Bus :9092', subtitle: 'tx.events + Notification', x: 455, y: 355 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: POST /transfer', kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
        { id: 'e-sr', from: 'security', to: 'redis', label: '⇄ INCR limit', kind: 'async', direction: 'outbound' },
        { id: 'e-sd', from: 'security', to: 'dto', kind: 'internal', direction: 'outbound' },
        { id: 'e-dc', from: 'dto', to: 'controller', label: '→ @Valid OK', kind: 'internal', direction: 'outbound' },
        { id: 'e-cs', from: 'controller', to: 'service', label: '→ Idempotency', kind: 'internal', direction: 'outbound' },
        { id: 'e-sm', from: 'service', to: 'intermodule', label: '→ Lock & Ledger', kind: 'internal', direction: 'outbound' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal', direction: 'outbound' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ ACID Commit', kind: 'sql', direction: 'outbound' },
        { id: 'e-sk', from: 'service', to: 'kafka', label: '→ Async Event', kind: 'async', direction: 'outbound' },
        { id: 'e-ret-db', from: 'postgres', to: 'service', label: '← TX Committed', kind: 'response', direction: 'return', dashed: true, curveOffset: -72 },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: 201 TXN-*', kind: 'response', direction: 'return', dashed: true, curveOffset: 135 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 5. Financial Flows with Kafka & Double-Entry Ledger (Deposit / Withdraw / SePay / Bill Payment / Refund)
  if (
    flow.id === 'txn-deposit' ||
    flow.id === 'txn-withdraw' ||
    flow.id === 'txn-sepay' ||
    flow.id === 'pay-create' ||
    flow.id === 'pay-refund'
  ) {
    const isWebhook = flow.id === 'txn-sepay';
    const isWithdraw = flow.id === 'txn-withdraw';
    const isPay = flow.id === 'pay-create';
    const isRefund = flow.id === 'pay-refund';
    return {
      modelTag: isWebhook
        ? 'WEBHOOK + LEDGER + KAFKA'
        : isWithdraw
        ? 'VAULT WITHDRAW + FOR UPDATE + KAFKA'
        : isRefund
        ? 'PAYMENT REFUND + REVERSAL + KAFKA'
        : isPay
        ? 'PAYMENT + TXN API + KAFKA'
        : 'VAULT DEPOSIT + LEDGER + KAFKA',
      layoutTitle: isWebhook
        ? 'Luồng nhận Webhook VietQR/SePay → Ghi có đối ứng Vault → Kafka Alert'
        : isWithdraw
        ? 'Luồng rút tiền tại quầy: Pessimistic Lock FOR UPDATE → Trừ số dư → Sổ cái kép → Kafka'
        : isRefund
        ? 'Luồng hoàn tiền: PaymentService → TransactionApi.reverse() → Append-Only Reversal → Kafka'
        : isPay
        ? 'Luồng module-payment ủy quyền module-transaction + Sổ cái kép + Kafka'
        : 'Luồng giao dịch nạp tiền đối ứng Kho quỹ SYS-GL-VAULT-001 + Kafka',
      nodes: [
        {
          id: 'frontend',
          title: isWebhook
            ? 'SePay Webhook / UI'
            : isPay
            ? 'Merchant Checkout UI'
            : isRefund
            ? 'Staff Refund UI'
            : 'Teller Quầy UI',
          subtitle: flow.method + ' Request',
          x: 40,
          y: 205,
        },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Edge Route + Trace', x: 225, y: 145 },
        { id: 'security', title: 'JWT & RBAC Guard', subtitle: flow.requiredRole, x: 405, y: 65 },
        { id: 'dto', title: 'Request DTO', subtitle: dtoSubtitle(flow), x: 585, y: 65 },
        { id: 'controller', title: ctrlShort, subtitle: flow.endpointTemplate.split('/').pop() || '', x: 770, y: 65 },
        { id: 'service', title: svcShort, subtitle: flow.nodeMeta.serviceDetail.slice(0, 26), x: 585, y: 220 },
        {
          id: 'intermodule',
          title: isRefund
            ? 'TransactionApi.reverse()'
            : isPay
            ? 'TransactionApi + Ledger'
            : isWithdraw
            ? 'Debit + Vault Ledger'
            : 'AccountApi + Ledger',
          subtitle: isRefund ? 'Reversal Journal' : 'Double-Entry Ledger',
          x: 775,
          y: 220,
        },
        { id: 'repository', title: repoShort, subtitle: isWithdraw ? 'FOR UPDATE Lock' : 'Save TX & Ledger', x: 960, y: 145 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 960, y: 325 },
        { id: 'kafka', title: 'Kafka Bus :9092', subtitle: flow.nodeMeta.kafkaDetail?.slice(0, 26) || 'Notification Event', x: 420, y: 345 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: `→ Đi: ${flow.method}`, kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
        { id: 'e-sd', from: 'security', to: 'dto', kind: 'internal', direction: 'outbound' },
        { id: 'e-dc', from: 'dto', to: 'controller', label: '→ @Valid', kind: 'internal', direction: 'outbound' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal', direction: 'outbound' },
        { id: 'e-sm', from: 'service', to: 'intermodule', kind: 'internal', direction: 'outbound' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal', direction: 'outbound' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ Commit SQL', kind: 'sql', direction: 'outbound' },
        { id: 'e-sk', from: 'service', to: 'kafka', label: '→ Async Alert', kind: 'async', direction: 'outbound' },
        { id: 'e-ret-db', from: 'postgres', to: 'service', label: '← DB Result', kind: 'response', direction: 'return', dashed: true, curveOffset: -72 },
        {
          id: 'e-res',
          from: 'controller',
          to: 'frontend',
          label: `← Về: ${flow.simulatedResponse.status} JSON`,
          kind: 'response',
          direction: 'return',
          dashed: true,
          curveOffset: 135,
        },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 6. Kafka-Consumer Fed Notification Query (/notifications/me)
  if (flow.id === 'notif-me') {
    return {
      modelTag: 'KAFKA CONSUMER → POSTGRES READ',
      layoutTitle: 'Sơ đồ 2 chiều: Kafka Listener ghi DB → Luồng đi/Luồng về trả Alerts',
      nodes: [
        { id: 'frontend', title: 'Frontend Inbox', subtitle: 'GET /notifications/me', x: 45, y: 195 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Route Notifications', x: 230, y: 150 },
        { id: 'security', title: 'JWT Principal', subtitle: 'recipientUserId', x: 415, y: 90 },
        { id: 'controller', title: ctrlShort, subtitle: '@GetMapping /me', x: 600, y: 90 },
        { id: 'service', title: svcShort, subtitle: 'getMyNotifications()', x: 785, y: 90 },
        { id: 'repository', title: repoShort, subtitle: 'OrderByCreatedAtDesc', x: 960, y: 155 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'notifications', x: 960, y: 330 },
        { id: 'kafka', title: 'Kafka Listener :9092', subtitle: 'Consumer ghi DB Async', x: 690, y: 330 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: GET /me', kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
        { id: 'e-sc', from: 'security', to: 'controller', kind: 'internal', direction: 'outbound' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal', direction: 'outbound' },
        { id: 'e-sr', from: 'service', to: 'repository', kind: 'internal', direction: 'outbound' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ SELECT LIMIT 20', kind: 'sql', direction: 'outbound' },
        { id: 'e-kp', from: 'kafka', to: 'postgres', label: '→ Async INSERT', kind: 'async', direction: 'outbound', dashed: true },
        { id: 'e-ret-db', from: 'postgres', to: 'service', label: '← Alert Rows', kind: 'response', direction: 'return', dashed: true, curveOffset: -42 },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: 200 Alerts', kind: 'response', direction: 'return', dashed: true, curveOffset: 130 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 7. Reconciliation Aggregate Comparison Flow
  if (flow.id === 'reconcile-acc') {
    return {
      modelTag: 'RECONCILIATION AUDIT ENGINE',
      layoutTitle: 'Sơ đồ đối soát: Luồng đi tính Balance vs Sổ cái kép → Luồng về Report',
      nodes: [
        { id: 'frontend', title: 'Admin Console', subtitle: 'GET /reconciliation', x: 45, y: 205 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Admin Trace', x: 230, y: 155 },
        { id: 'security', title: 'ROLE_ADMIN Check', subtitle: '@PreAuthorize ADMIN', x: 415, y: 85 },
        { id: 'controller', title: ctrlShort, subtitle: '@GetMapping /{accId}', x: 600, y: 85 },
        { id: 'service', title: svcShort, subtitle: 'Compare Discrepancy', x: 600, y: 250 },
        { id: 'intermodule', title: 'AccountApi ⇄ Ledger', subtitle: 'calculateLedgerBalance()', x: 785, y: 165 },
        { id: 'repository', title: repoShort, subtitle: 'SUM(CREDIT - DEBIT)', x: 960, y: 155 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'accounts, ledger_entries', x: 960, y: 330 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: '→ Đi: GET /reconcile', kind: 'http', direction: 'outbound' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
        { id: 'e-sc', from: 'security', to: 'controller', kind: 'internal', direction: 'outbound' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal', direction: 'outbound' },
        { id: 'e-sm', from: 'service', to: 'intermodule', kind: 'internal', direction: 'outbound' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal', direction: 'outbound' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ Aggregate SUM', kind: 'sql', direction: 'outbound' },
        { id: 'e-ret-db', from: 'postgres', to: 'service', label: '← Balance vs SUM', kind: 'response', direction: 'return', dashed: true, curveOffset: -65 },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: Balanced Report', kind: 'response', direction: 'return', dashed: true, curveOffset: 130 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 8. Cross-Module Mutations / Reversal / Account Opening / Customer Create / Auth Register & Unlock
  if (flow.nodeMeta.intermoduleFile) {
    const hasDto = flow.method !== 'GET';
    const nodes: DiagramNodeConfig[] = [
      { id: 'frontend', title: 'Frontend Client', subtitle: `${flow.method} Request`, x: 40, y: 210 },
      { id: 'gateway', title: 'API Gateway :8081', subtitle: 'CorrelationIdFilter', x: 220, y: 160 },
      { id: 'security', title: 'JWT & RBAC Check', subtitle: flow.requiredRole, x: 400, y: 80 },
      ...(hasDto
        ? [{ id: 'dto' as const, title: 'Request DTO', subtitle: dtoSubtitle(flow), x: 585, y: 70 }]
        : []),
      { id: 'controller', title: ctrlShort, subtitle: flow.nodeMeta.controllerDetail.slice(0, 26), x: hasDto ? 770 : 600, y: 75 },
      { id: 'service', title: svcShort, subtitle: flow.nodeMeta.serviceDetail.slice(0, 26), x: 585, y: 225 },
      { id: 'intermodule', title: flow.nodeMeta.intermoduleFile.slice(0, 24), subtitle: (flow.nodeMeta.intermoduleDetail || '').slice(0, 26), x: 775, y: 225 },
      { id: 'repository', title: repoShort, subtitle: flow.nodeMeta.repositoryDetail.slice(0, 26), x: 960, y: 150 },
      { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 960, y: 330 },
    ];

    const edges: DiagramEdgeConfig[] = [
      { id: 'e-fg', from: 'frontend', to: 'gateway', label: `→ Đi: ${flow.method}`, kind: 'http', direction: 'outbound' },
      { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
      ...(hasDto
        ? [
            { id: 'e-sd', from: 'security' as const, to: 'dto' as const, kind: 'internal' as const, direction: 'outbound' as const },
            { id: 'e-dc', from: 'dto' as const, to: 'controller' as const, label: '→ @Valid', kind: 'internal' as const, direction: 'outbound' as const },
          ]
        : [{ id: 'e-sc', from: 'security' as const, to: 'controller' as const, kind: 'internal' as const, direction: 'outbound' as const }]),
      { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal', direction: 'outbound' },
      { id: 'e-sm', from: 'service', to: 'intermodule', label: '→ Cross-Module', kind: 'internal', direction: 'outbound' },
      { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal', direction: 'outbound' },
      { id: 'e-rp', from: 'repository', to: 'postgres', label: flow.method === 'GET' ? '→ SQL SELECT' : '→ SQL TX Commit', kind: 'sql', direction: 'outbound' },
      { id: 'e-ret-db', from: 'postgres', to: 'service', label: '← DB Entity', kind: 'response', direction: 'return', dashed: true, curveOffset: -72 },
      { id: 'e-res', from: 'controller', to: 'frontend', label: `← Về: ${flow.simulatedResponse.status} JSON`, kind: 'response', direction: 'return', dashed: true, curveOffset: 130 },
    ];

    return {
      modelTag: `${flow.method} CROSS-MODULE FLOW`,
      layoutTitle: `Luồng đi & Luồng về: ${flow.name}`,
      nodes,
      edges,
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 9. Clean Read / Query Pipeline (no cross-module, no Kafka/Redis)
  const hasParamsDto = Object.keys(flow.defaultQueryParams || {}).length > 0;
  const queryNodes: DiagramNodeConfig[] = [
    { id: 'frontend', title: 'Frontend Client', subtitle: 'React Query Call', x: 45, y: 215 },
    { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Edge Route', x: 225, y: 160 },
    { id: 'security', title: 'Security / RBAC', subtitle: flow.requiredRole, x: 405, y: 90 },
    ...(hasParamsDto
      ? [{ id: 'dto' as const, title: 'Pageable Query DTO', subtitle: 'page, size, filter', x: 585, y: 85 }]
      : []),
    { id: 'controller', title: ctrlShort, subtitle: flow.nodeMeta.controllerDetail.slice(0, 26), x: hasParamsDto ? 770 : 600, y: 85 },
    { id: 'service', title: svcShort, subtitle: flow.nodeMeta.serviceDetail.slice(0, 26), x: 770, y: 230 },
    { id: 'repository', title: repoShort, subtitle: flow.nodeMeta.repositoryDetail.slice(0, 26), x: 955, y: 205 },
    { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 955, y: 345 },
  ];

  const queryEdges: DiagramEdgeConfig[] = [
    { id: 'e-fg', from: 'frontend', to: 'gateway', label: `→ Đi: ${flow.method}`, kind: 'http', direction: 'outbound' },
    { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal', direction: 'outbound' },
    ...(hasParamsDto
      ? [
          { id: 'e-sd', from: 'security' as const, to: 'dto' as const, kind: 'internal' as const, direction: 'outbound' as const },
          { id: 'e-dc', from: 'dto' as const, to: 'controller' as const, kind: 'internal' as const, direction: 'outbound' as const },
        ]
      : [{ id: 'e-sc', from: 'security' as const, to: 'controller' as const, kind: 'internal' as const, direction: 'outbound' as const }]),
    { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal', direction: 'outbound' },
    { id: 'e-sr', from: 'service', to: 'repository', kind: 'internal', direction: 'outbound' },
    { id: 'e-rp', from: 'repository', to: 'postgres', label: '→ SQL SELECT', kind: 'sql', direction: 'outbound' },
    { id: 'e-ret-db', from: 'postgres', to: 'service', label: '← Result Set', kind: 'response', direction: 'return', dashed: true, curveOffset: -52 },
    { id: 'e-res', from: 'controller', to: 'frontend', label: '← Về: 200 JSON', kind: 'response', direction: 'return', dashed: true, curveOffset: 130 },
  ];

  return {
    modelTag: 'READ / QUERY PIPELINE',
    layoutTitle: `Luồng đi & Luồng về: ${ctrlShort} → ${svcShort} → ${repoShort} → PostgreSQL`,
    nodes: queryNodes,
    edges: queryEdges,
    responsePathOrder: ['controller', 'gateway', 'frontend'],
  };
}

export function buildTopologyForFlow(flow: BackendFlowOption): FlowTopologySpec {
  return applyAutoArchitectureLayout(buildRawTopologyForFlow(flow));
}
