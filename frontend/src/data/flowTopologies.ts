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

export const DIAGRAM_CANVAS_W = 1120;
export const DIAGRAM_CANVAS_H = 510;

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

/**
 * Builds a distinct architecture diagram tailored specifically to each flow / business model.
 */
export function buildTopologyForFlow(flow: BackendFlowOption): FlowTopologySpec {
  const ctrlShort = flow.nodeMeta.controllerFile.replace('.java', '');
  const svcShort = flow.nodeMeta.serviceFile.replace('.java', '');
  const repoShort = flow.nodeMeta.repositoryFile.replace('.java', '');
  const dbShort = flow.nodeMeta.dbTables.slice(0, 2).join(', ');

  // 0. Reactive Edge API Gateway Health Check (Edge Only - does not call Core or DB)
  if (flow.id === 'gateway-health') {
    return {
      modelTag: 'REACTIVE EDGE GATEWAY ONLY',
      layoutTitle: 'Sơ đồ WebFlux Edge Gateway (:8081) phản hồi trực tiếp (Không qua Core Backend)',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: 'React :5173', x: 185, y: 185 },
        { id: 'gateway', title: 'GatewayHealthController', subtitle: 'WebFlux Mono (:8081)', x: 645, y: 185 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'GET /gateway/health', kind: 'http', curveOffset: -35 },
        { id: 'e-res', from: 'gateway', to: 'frontend', label: '200 Mono UP', kind: 'response', dashed: true, curveOffset: -45 },
      ],
      responsePathOrder: ['gateway', 'frontend'],
    };
  }

  // 1. Minimal Fast-Path Health Check (no DTO, no Service, no Repo, no DB)
  if (flow.id === 'health-check') {
    return {
      modelTag: 'FAST-PATH HEALTH PING',
      layoutTitle: 'Sơ đồ tuyến tính tối giản (Không qua DB/Service)',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: 'React :5173', x: 75, y: 195 },
        { id: 'gateway', title: 'API Gateway', subtitle: 'CorrelationIdFilter :8081', x: 325, y: 155 },
        { id: 'security', title: 'SecurityConfig', subtitle: 'permitAll() Public', x: 575, y: 155 },
        { id: 'controller', title: ctrlShort, subtitle: '@GetMapping /health', x: 830, y: 195 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'GET /health', kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', label: 'X-Correlation-Id', kind: 'internal' },
        { id: 'e-sc', from: 'security', to: 'controller', label: 'permitAll', kind: 'internal' },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '200 OK UP', kind: 'response', dashed: true, curveOffset: 75 },
      ],
      responsePathOrder: ['controller', 'security', 'gateway', 'frontend'],
    };
  }

  // 2. Gateway Rate-Limit & Redis Token Bucket Tracing
  if (flow.id === 'gateway-tracing') {
    return {
      modelTag: 'GATEWAY + REDIS RATE-LIMIT',
      layoutTitle: 'Sơ đồ rẽ nhánh Gateway → Redis Bucket (:6379) & Auth Core',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: 'Bearer JWT Header', x: 45, y: 185 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Latency & CorrelationId', x: 235, y: 155 },
        { id: 'security', title: 'RateLimit + JwtFilter', subtitle: 'HMAC-SHA256 Check', x: 440, y: 80 },
        { id: 'redis', title: 'Redis Cache :6379', subtitle: 'INCR rate_limit:<ip>', x: 440, y: 315 },
        { id: 'controller', title: ctrlShort, subtitle: '/auth/me Endpoint', x: 660, y: 75 },
        { id: 'service', title: svcShort, subtitle: 'getCurrentUserProfile()', x: 865, y: 135 },
        { id: 'repository', title: repoShort, subtitle: 'findById(userId)', x: 865, y: 285 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 660, y: 325 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'GET /auth/me', kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', label: 'Forward Header', kind: 'internal' },
        { id: 'e-sr', from: 'security', to: 'redis', label: 'INCR / EXPIRE', kind: 'async', curveOffset: -12 },
        { id: 'e-sc', from: 'security', to: 'controller', label: 'Authenticated', kind: 'internal' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal' },
        { id: 'e-srepo', from: 'service', to: 'repository', kind: 'internal' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: 'SELECT users', kind: 'sql' },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '200 UserProfile', kind: 'response', dashed: true, curveOffset: -36 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 3. Auth Login (Redis Anti Brute-Force + DTO + BCrypt + JWT/Audit + PostgreSQL)
  if (flow.id === 'auth-login') {
    return {
      modelTag: 'AUTH SECURITY + REDIS + AUDIT',
      layoutTitle: 'Sơ đồ bảo mật đăng nhập: Brute-Force Guard → BCrypt → Token & Audit',
      nodes: [
        { id: 'frontend', title: 'Frontend Login UI', subtitle: 'POST /auth/login', x: 35, y: 215 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'CorrelationIdFilter', x: 210, y: 160 },
        { id: 'security', title: 'RateLimitingFilter', subtitle: 'Anti Brute-Force', x: 390, y: 70 },
        { id: 'redis', title: 'Redis :6379', subtitle: 'rate_limit:login:<ip>', x: 300, y: 335 },
        { id: 'dto', title: 'LoginRequest DTO', subtitle: '@Valid @NotBlank', x: 580, y: 55 },
        { id: 'controller', title: ctrlShort, subtitle: '@PostMapping /login', x: 765, y: 55 },
        { id: 'service', title: svcShort, subtitle: 'BCrypt & Lockout Check', x: 765, y: 205 },
        { id: 'intermodule', title: 'JwtToken + AuditApi', subtitle: 'Sign JWT + USER_LOGIN', x: 550, y: 230 },
        { id: 'repository', title: 'RefreshTokenRepo', subtitle: 'Save Token & AuditLog', x: 765, y: 345 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'users, refresh_tokens', x: 960, y: 280 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'POST JSON', kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
        { id: 'e-sr', from: 'security', to: 'redis', label: 'GET rate_limit', kind: 'async' },
        { id: 'e-sd', from: 'security', to: 'dto', label: 'Bind Body', kind: 'internal' },
        { id: 'e-dc', from: 'dto', to: 'controller', label: '@Valid OK', kind: 'internal' },
        { id: 'e-cs', from: 'controller', to: 'service', label: 'login()', kind: 'internal' },
        { id: 'e-sm', from: 'service', to: 'intermodule', label: 'Issue JWT', kind: 'internal' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: 'INSERT tokens/audit', kind: 'sql' },
        { id: 'e-res', from: 'controller', to: 'frontend', label: 'Access + Refresh JWT', kind: 'response', dashed: true, curveOffset: -30 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 4. Full Enterprise ACID Core Transaction (11 nodes: Redis + DTO + Controller + Service + Ledger + Repo + PostgreSQL + Kafka)
  if (flow.id === 'txn-transfer') {
    return {
      modelTag: 'ACID CORE + LOCK + LEDGER + KAFKA',
      layoutTitle: 'Kiến trúc lõi chuyển khoản: Redis RateLimit → DTO Idempotency → Pessimistic Lock → Ledger → Kafka',
      nodes: [
        { id: 'frontend', title: 'Frontend Client', subtitle: '+ Idempotency-Key', x: 35, y: 210 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Route & CorrelationId', x: 210, y: 155 },
        { id: 'security', title: 'Security & JWT', subtitle: 'User Auth + Limit', x: 390, y: 65 },
        { id: 'redis', title: 'Redis :6379', subtitle: 'RateLimit Counter', x: 225, y: 335 },
        { id: 'dto', title: 'TransferRequest DTO', subtitle: '@Valid Amount > 0', x: 575, y: 50 },
        { id: 'controller', title: ctrlShort, subtitle: '@PostMapping /transfer', x: 765, y: 50 },
        { id: 'service', title: svcShort, subtitle: 'Idempotency REQUIRES_NEW', x: 580, y: 210 },
        { id: 'intermodule', title: 'Account + LedgerApi', subtitle: 'UUID Lock Order + 2-Entry', x: 775, y: 210 },
        { id: 'repository', title: 'JPA Repositories', subtitle: 'SELECT ... FOR UPDATE', x: 960, y: 120 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'accounts, txn, ledger', x: 960, y: 325 },
        { id: 'kafka', title: 'Kafka Bus :9092', subtitle: 'tx.events + Notification', x: 455, y: 350 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'POST /transfer', kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
        { id: 'e-sr', from: 'security', to: 'redis', label: 'INCR limit', kind: 'async' },
        { id: 'e-sd', from: 'security', to: 'dto', kind: 'internal' },
        { id: 'e-dc', from: 'dto', to: 'controller', label: '@Valid OK', kind: 'internal' },
        { id: 'e-cs', from: 'controller', to: 'service', label: 'Idempotency', kind: 'internal' },
        { id: 'e-sm', from: 'service', to: 'intermodule', label: 'Lock & Ledger', kind: 'internal' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: 'ACID Commit', kind: 'sql' },
        { id: 'e-sk', from: 'service', to: 'kafka', label: 'Async Event', kind: 'async' },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '201 TXN-*', kind: 'response', dashed: true, curveOffset: -32 },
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
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: flow.method, kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
        { id: 'e-sd', from: 'security', to: 'dto', kind: 'internal' },
        { id: 'e-dc', from: 'dto', to: 'controller', kind: 'internal' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal' },
        { id: 'e-sm', from: 'service', to: 'intermodule', kind: 'internal' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: 'Commit SQL', kind: 'sql' },
        { id: 'e-sk', from: 'service', to: 'kafka', label: 'Async Alert', kind: 'async' },
        {
          id: 'e-res',
          from: 'controller',
          to: 'frontend',
          label: `${flow.simulatedResponse.status} JSON`,
          kind: 'response',
          dashed: true,
          curveOffset: -30,
        },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 6. Kafka-Consumer Fed Notification Query (/notifications/me)
  if (flow.id === 'notif-me') {
    return {
      modelTag: 'KAFKA CONSUMER → POSTGRES READ',
      layoutTitle: 'Sơ đồ 2 chiều: Kafka Listener ghi Notifications → Client truy vấn qua Gateway',
      nodes: [
        { id: 'frontend', title: 'Frontend Inbox', subtitle: 'GET /notifications/me', x: 45, y: 185 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Route Notifications', x: 230, y: 140 },
        { id: 'security', title: 'JWT Principal', subtitle: 'recipientUserId', x: 415, y: 80 },
        { id: 'controller', title: ctrlShort, subtitle: '@GetMapping /me', x: 600, y: 80 },
        { id: 'service', title: svcShort, subtitle: 'getMyNotifications()', x: 785, y: 80 },
        { id: 'repository', title: repoShort, subtitle: 'OrderByCreatedAtDesc', x: 960, y: 150 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'notifications', x: 960, y: 325 },
        { id: 'kafka', title: 'Kafka Listener :9092', subtitle: 'Consumer ghi DB Async', x: 690, y: 325 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'GET /me', kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
        { id: 'e-sc', from: 'security', to: 'controller', kind: 'internal' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal' },
        { id: 'e-sr', from: 'service', to: 'repository', kind: 'internal' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: 'SELECT LIMIT 20', kind: 'sql' },
        { id: 'e-kp', from: 'kafka', to: 'postgres', label: 'Async INSERT', kind: 'async', dashed: true },
        { id: 'e-res', from: 'controller', to: 'frontend', label: '200 Alerts', kind: 'response', dashed: true, curveOffset: -28 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 7. Reconciliation Aggregate Comparison Flow
  if (flow.id === 'reconcile-acc') {
    return {
      modelTag: 'RECONCILIATION AUDIT ENGINE',
      layoutTitle: 'Sơ đồ đối soát Admin: Balance tài khoản vs SUM(CREDIT - DEBIT) trên Sổ cái kép',
      nodes: [
        { id: 'frontend', title: 'Admin Console', subtitle: 'GET /reconciliation', x: 45, y: 195 },
        { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Admin Trace', x: 230, y: 145 },
        { id: 'security', title: 'ROLE_ADMIN Check', subtitle: '@PreAuthorize ADMIN', x: 415, y: 75 },
        { id: 'controller', title: ctrlShort, subtitle: '@GetMapping /{accId}', x: 600, y: 75 },
        { id: 'service', title: svcShort, subtitle: 'Compare Discrepancy', x: 600, y: 245 },
        { id: 'intermodule', title: 'AccountApi ⇄ Ledger', subtitle: 'calculateLedgerBalance()', x: 785, y: 155 },
        { id: 'repository', title: repoShort, subtitle: 'SUM(CREDIT - DEBIT)', x: 960, y: 145 },
        { id: 'postgres', title: 'PostgreSQL :5433', subtitle: 'accounts, ledger_entries', x: 960, y: 325 },
      ],
      edges: [
        { id: 'e-fg', from: 'frontend', to: 'gateway', label: 'GET /reconcile', kind: 'http' },
        { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
        { id: 'e-sc', from: 'security', to: 'controller', kind: 'internal' },
        { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal' },
        { id: 'e-sm', from: 'service', to: 'intermodule', kind: 'internal' },
        { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal' },
        { id: 'e-rp', from: 'repository', to: 'postgres', label: 'Aggregate SUM SQL', kind: 'sql' },
        { id: 'e-res', from: 'controller', to: 'frontend', label: 'Balanced Report', kind: 'response', dashed: true, curveOffset: -28 },
      ],
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 8. Cross-Module Mutations / Reversal / Account Opening / Customer Create / Auth Register & Unlock
  if (flow.nodeMeta.intermoduleFile) {
    const hasDto = flow.method !== 'GET';
    const nodes: DiagramNodeConfig[] = [
      { id: 'frontend', title: 'Frontend Client', subtitle: `${flow.method} Request`, x: 40, y: 205 },
      { id: 'gateway', title: 'API Gateway :8081', subtitle: 'CorrelationIdFilter', x: 220, y: 155 },
      { id: 'security', title: 'JWT & RBAC Check', subtitle: flow.requiredRole, x: 400, y: 70 },
      ...(hasDto
        ? [{ id: 'dto' as const, title: 'Request DTO', subtitle: dtoSubtitle(flow), x: 585, y: 55 }]
        : []),
      { id: 'controller', title: ctrlShort, subtitle: flow.nodeMeta.controllerDetail.slice(0, 26), x: hasDto ? 770 : 600, y: 65 },
      { id: 'service', title: svcShort, subtitle: flow.nodeMeta.serviceDetail.slice(0, 26), x: 585, y: 220 },
      { id: 'intermodule', title: flow.nodeMeta.intermoduleFile.slice(0, 24), subtitle: (flow.nodeMeta.intermoduleDetail || '').slice(0, 26), x: 775, y: 220 },
      { id: 'repository', title: repoShort, subtitle: flow.nodeMeta.repositoryDetail.slice(0, 26), x: 960, y: 145 },
      { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 960, y: 325 },
    ];

    const edges: DiagramEdgeConfig[] = [
      { id: 'e-fg', from: 'frontend', to: 'gateway', label: flow.method, kind: 'http' },
      { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
      ...(hasDto
        ? [
            { id: 'e-sd', from: 'security' as const, to: 'dto' as const, kind: 'internal' as const },
            { id: 'e-dc', from: 'dto' as const, to: 'controller' as const, label: '@Valid', kind: 'internal' as const },
          ]
        : [{ id: 'e-sc', from: 'security' as const, to: 'controller' as const, kind: 'internal' as const }]),
      { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal' },
      { id: 'e-sm', from: 'service', to: 'intermodule', label: 'Cross-Module', kind: 'internal' },
      { id: 'e-mr', from: 'intermodule', to: 'repository', kind: 'internal' },
      { id: 'e-rp', from: 'repository', to: 'postgres', label: flow.method === 'GET' ? 'SQL SELECT' : 'SQL TX Commit', kind: 'sql' },
      { id: 'e-res', from: 'controller', to: 'frontend', label: `${flow.simulatedResponse.status} JSON`, kind: 'response', dashed: true, curveOffset: -28 },
    ];

    return {
      modelTag: `${flow.method} CROSS-MODULE FLOW`,
      layoutTitle: `Luồng xử lý ${flow.name} qua Controller → Service → Cross-Module → PostgreSQL`,
      nodes,
      edges,
      responsePathOrder: ['controller', 'gateway', 'frontend'],
    };
  }

  // 9. Clean Read / Query Pipeline (no cross-module, no Kafka/Redis)
  const hasParamsDto = Object.keys(flow.defaultQueryParams || {}).length > 0;
  const queryNodes: DiagramNodeConfig[] = [
    { id: 'frontend', title: 'Frontend Client', subtitle: 'React Query Call', x: 45, y: 215 },
    { id: 'gateway', title: 'API Gateway :8081', subtitle: 'Edge Route', x: 225, y: 155 },
    { id: 'security', title: 'Security / RBAC', subtitle: flow.requiredRole, x: 405, y: 80 },
    ...(hasParamsDto
      ? [{ id: 'dto' as const, title: 'Pageable Query DTO', subtitle: 'page, size, filter', x: 585, y: 80 }]
      : []),
    { id: 'controller', title: ctrlShort, subtitle: flow.nodeMeta.controllerDetail.slice(0, 26), x: hasParamsDto ? 770 : 600, y: 80 },
    { id: 'service', title: svcShort, subtitle: flow.nodeMeta.serviceDetail.slice(0, 26), x: 770, y: 225 },
    { id: 'repository', title: repoShort, subtitle: flow.nodeMeta.repositoryDetail.slice(0, 26), x: 955, y: 205 },
    { id: 'postgres', title: 'PostgreSQL :5433', subtitle: dbShort, x: 955, y: 345 },
  ];

  const queryEdges: DiagramEdgeConfig[] = [
    { id: 'e-fg', from: 'frontend', to: 'gateway', label: flow.method, kind: 'http' },
    { id: 'e-gs', from: 'gateway', to: 'security', kind: 'internal' },
    ...(hasParamsDto
      ? [
          { id: 'e-sd', from: 'security' as const, to: 'dto' as const, kind: 'internal' as const },
          { id: 'e-dc', from: 'dto' as const, to: 'controller' as const, kind: 'internal' as const },
        ]
      : [{ id: 'e-sc', from: 'security' as const, to: 'controller' as const, kind: 'internal' as const }]),
    { id: 'e-cs', from: 'controller', to: 'service', kind: 'internal' },
    { id: 'e-sr', from: 'service', to: 'repository', kind: 'internal' },
    { id: 'e-rp', from: 'repository', to: 'postgres', label: 'SQL SELECT', kind: 'sql' },
    { id: 'e-res', from: 'controller', to: 'frontend', label: '200 JSON', kind: 'response', dashed: true, curveOffset: -28 },
  ];

  return {
    modelTag: 'READ / QUERY PIPELINE',
    layoutTitle: `Sơ đồ truy vấn ${ctrlShort} → ${svcShort} → ${repoShort} → PostgreSQL`,
    nodes: queryNodes,
    edges: queryEdges,
    responsePathOrder: ['controller', 'gateway', 'frontend'],
  };
}
