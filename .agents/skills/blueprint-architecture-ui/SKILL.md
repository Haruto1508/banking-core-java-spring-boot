---
name: blueprint-architecture-ui
description: >-
  Builds interactive technical blueprint architecture explorer UIs matching the
  current BankingCore / Protocol Explorer style: 4-pane collapsible & resizable
  IDE workspace, top 7-layer header bar, role/category filterable flow sidebar,
  per-flow isometric SVG network + sequence diagram with pan/zoom and unbounded
  node drag, draggable/resizable node inspector card, and step-by-step live/simulated
  packet stream table. Use when creating or replicating this UI architecture in
  React, TypeScript, Tailwind CSS, and Lucide.
---

# Blueprint Architecture Explorer UI Skill

Use this skill to construct an interactive **Request → Gateway → Backend → Database/Async** visual explorer modeled after the BankingCore UI (`Protocol Explorer` technical blueprint aesthetic).

## Core Visual Style

1. **Blueprint Surface & Palette**
   - Outer workspace background: `#f4f7fb` (Light) / `#090e1a` (Dark).
   - Main diagram grid canvas: `#ffffff` + `24px × 24px` 1px slate grid lines (`.blueprint-grid` / `.blueprint-grid-dark`).
   - Primary accent: Blueprint Navy `#154296`.
   - Active selection border (sidebar active card): Coral/Rose `#f43f5e` (`border-rose-400` / `border-rose-500`).
   - Protocol/hop color coding:
     - `http`: `#d97706` (Amber)
     - `internal`: `#1d4ed8` (Royal Blue)
     - `sql`: `#ea580c` (Orange)
     - `async` (Redis/Kafka): `#7c3aed` (Violet)
     - `response`: `#059669` (Emerald)
2. **Typography & Chrome**
   - UI sans: `Plus Jakarta Sans` (weights `400..800`).
   - Monospace technical identifiers (endpoints, class names, ports, SQL, JSON, timings): `JetBrains Mono`.
   - Sharp compact IDE cards: `rounded`, `1px` crisp borders (`border-slate-300` / `border-slate-700`), uppercase micro-headers (`text-[10px] font-extrabold uppercase tracking-wider`), thin `6px` scrollbars.
   - See exact fonts, `@keyframes dashMarch`, and CSS classes in [design-system.md](./references/design-system.md).

---

## Layout & Component Architecture

Build the application as a **4-Pane Resizable & Collapsible IDE Workspace** (`h-screen flex flex-col overflow-hidden` on desktop `lg:`):

### 1. Top Header Bar
- **Left:** Corner-framed backend brand badge (`ServerCog`), title + subtitle, and horizontal **1..7 Layer Stack Indicator** highlighting the active architectural tier (`1: Client`, `2: Gateway`, `3: Security`, `4: Controller`, `5: Service`, `6: Repo`, `7: DB/Async`).
- **Center:** `Ctrl+K`-focused search bar filtering flows by endpoint, name, role, controller, or service.
- **Right:**
  - 4 panel visibility buttons (`Sidebar`, `Packet Stream`, `Overview`, `Focus Mode`).
  - Quick Actor/Role JWT session switchers (`CUSTOMER`, `STAFF`, `ADMIN`).
  - Backend live status ping badge (`ONLINE` vs `SIMULATOR`).
  - Light/Dark mode toggle (`Sun` / `Moon`).

### 2. Left Sidebar (`Các Luồng Backend`)
- Resizable via right drag handle (`210px..500px`, double-click resets to `300px`).
- **Two compact filter strips:**
  1. Category filter pills with item counts (`TẤT CẢ`, module groups).
  2. **Role filter pills** with live counts (`Tất cả`, `User`, `Staff`, `Admin`, `Public`).
- **Flow Accordion Cards:**
  - Show Domain Icon + HTTP Method badge (`GET`/`POST`/`PUT`/`PATCH`) + Title + Endpoint + color-coded **Role badge** (`PUBLIC`, `USER`, `STAFF/ADMIN`, `ADMIN`).
  - Clicking the already-selected card toggles expanding/collapsing its numbered execution steps (`expandedFlowId`); clicking another flow switches and expands it.

### 3. Center Diagram Canvas (`Mạng Backend` | `Trình tự`)
- **Top Diagram Strip:**
  - View mode switcher (`Mạng Backend` Isometric SVG vs `Trình tự` UML step list).
  - Model/Architecture badge (`flowTopologies`) displaying active node count.
  - Compact **Speed selector + `RUN` button**, **`Mở rộng` (`Focus Mode`)**, and native browser **`Fullscreen`** (`requestFullscreen()`).
- **Per-Flow Granular Topologies (Critical Rule):**
  - Never force all APIs onto one static diagram. Build each flow's nodes (`frontend`, `gateway`, `security`, `dto`, `controller`, `service`, `intermodule`, `repository`, `postgres`, `redis`, `kafka`) and edges dynamically from the flow's real backend path.
  - Represent each role with a distinct **3D isometric vector icon**: Client Laptop, Gateway Router Box, Security Shield+Lock, `@Valid {DTO}` Sheet, `@RestCtrl` Unit, 3-Blade `</>` Server Tower (`Service`), Interlocked 3D Cube (`Cross-Module`), `JPA/ORM` Bridge, 3-Tier SQL Cylinders (`PostgreSQL`), Lightning Cache (`Redis`), Event Cluster Cloud (`Kafka`).
- **SVG Paint Layering (Strictly Ordered Back-to-Front):**
  1. Base dashed connectors (`path` with optional `curveOffset` quadratic Bezier curves).
  2. Active step animated wire (`.animate-dash-march`) + travelling packet circles (`<animateMotion dur={0.85 / speedMultiplier} />`).
  3. **Edge Info Pills (`fillOpacity={1}`, auto-sized width)** — MUST render AFTER active wires/packets so edge text is never crossed out by wires.
  4. Draggable isometric node groups + labels (`class="overflow-visible"` + `style={{ overflow: 'visible' }}` on `<svg>`).
- **Interactions:**
  - Wheel zoom (`0.5x..2.5x`), background pan, unbounded per-node drag mapped cleanly via `svg.getScreenCTM()` (`double-click` empty background resets zoom/pan/positions).
  - Clicking (without dragging >4px) a node opens the **Floating Inspector Card**, which must be **draggable** via its header bar, **resizable** via bottom-right corner grip, **content-zoomable** (`80%..140%`), **maximizable**, and split into `Chi tiết xử lý`, `Request` (Headers / DTO Body / SQL / Redis / Kafka), and `Response`.
  - When `isFocusMode || isFullscreen || !showPacketStream`, render a centered bottom **Floating Playback & Speed Dock** (`0.25x`–`5x`, Step Back, `RUN LUỒNG`, `BƯỚC`, Reset).
  - Render thin **Edge Restore Tabs** on collapsed left/right/bottom borders when panes are hidden.

### 4. Right Overview Panel (`Tổng Quan Luồng`)
- Resizable (`240px..520px`, default `340px`), 3 tabs (`Chi tiết` spec table with icons | `Payload` editable Path/Query/Body/Idempotency + Execute | `JSON` status/timing response viewer).

### 5. Bottom Packet Stream Table (`Luồng Gói Tin & Thực Thi`)
- Resizable (`135px..460px`, default `230px`).
- Playback toolbar: **8 speed presets** (`0.25x`, `0.5x`, `0.75x`, `1x`, `1.5x`, `2x`, `3x`, `5x`), Step Back, `PHÁT` / `ĐANG CHẠY`, `BƯỚC`, `ĐẶT LẠI`, Collapse.
- Table columns: `STT` (color dot), `THỜI GIAN` (cumulative seconds), `NGUỒN` & `ĐÍCH` (with node icons), `FILE / LỚP`, `THÔNG TIN XỬ LÝ`, `ĐỘ TRỄ`, `CHI TIẾT` (`Req/Res`).
- Clicking any row jumps the diagram step and opens a **Step Request & Response Modal** comparing Input (Method, URL, Headers, DTO/SQL/Cache/Kafka) vs Output JSON side-by-side.

---

## Implementation Workflow & Verification

1. Scaffold typography & grid styles from [design-system.md](./references/design-system.md).
2. Define typed flow metadata & per-flow topology presets before building components so UI views stay data-driven.
3. Guard Axios `baseURL` concatenation when calling versioned `/api/v1/...` or root `/gateway/...` routes (strip duplicate prefix cleanly).
4. Verify after every change:
   - `npm run build` (`tsc -b && vite build`) passes with zero TypeScript errors.
   - `npm run lint` (`oxlint`) passes with `0 warnings and 0 errors`.
   - Visually inspect SVG edge labels, draggable card bounds, collapsed edge restore tabs, and fullscreen playback controls in the browser.
