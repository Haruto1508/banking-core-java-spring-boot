# Design System & CSS Reference

## Google Fonts (`index.html`)

```html
<link
  href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
  rel="stylesheet"
/>
```

## Core Styles (`src/index.css`)

```css
@import "tailwindcss";

@layer base {
  body {
    font-family: 'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif;
    background-color: #f8fafc;
    color: #0f172a;
    @apply antialiased;
  }

  code, pre, .font-mono {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
}

.blueprint-grid {
  background-color: #ffffff;
  background-image:
    linear-gradient(to right, rgba(203, 213, 225, 0.28) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(203, 213, 225, 0.28) 1px, transparent 1px);
  background-size: 24px 24px;
}

.blueprint-grid-dark {
  background-color: #0b1220;
  background-image:
    linear-gradient(to right, rgba(51, 65, 85, 0.35) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(51, 65, 85, 0.35) 1px, transparent 1px);
  background-size: 24px 24px;
}

@keyframes dashMarch {
  to {
    stroke-dashoffset: -20;
  }
}

.animate-dash-march {
  stroke-dasharray: 6 4;
  animation: dashMarch 0.65s linear infinite;
}

::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: #cbd5e1;
  border-radius: 3px;
}
::-webkit-scrollbar-thumb:hover {
  background: #94a3b8;
}
```

## Color Token Summary

| Token | Value | Usage |
| :--- | :--- | :--- |
| Brand Navy | `#154296` | Primary buttons, active tab pills, blueprint strokes |
| Light Workspace | `#f4f7fb` | Outer workspace gutter background |
| Dark Workspace | `#090e1a` | Dark mode outer gutter |
| Active Card Border | `#f43f5e` | Selected flow item highlight in sidebar |
| HTTP Hop | `#d97706` | Client → Gateway request edges & packet |
| Internal Java Hop | `#1d4ed8` | Gateway/Security → DTO → Controller → Service |
| SQL / DB Hop | `#ea580c` | Repository → PostgreSQL query edges |
| Async Bus Hop | `#7c3aed` | Redis rate-limit & Kafka event streams |
| Response Hop | `#059669` | Return path JSON response back to Frontend |
