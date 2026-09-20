# apps/web

React 19 + TypeScript + Vite 8 browser workbench (BOOT-001). It renders the composed shell — system tree, canvas, inspector and causal timeline — as explicit empty states, plus a health indicator that reaches the API through the dev-server proxy.

It shows no graph, metric, evidence or recommendation content yet; those arrive with GRAPH-001, UI-001 and SIM-001. `@xyflow/react` is intentionally not installed until the canvas spike.

Commands: `pnpm --filter @visulog/web dev` (binds `127.0.0.1:5173`), `pnpm --filter @visulog/web test`.
