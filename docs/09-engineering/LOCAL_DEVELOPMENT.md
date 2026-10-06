# Local development

**Status:** living policy.

Repository integrity check: `python3 scripts/check_repo.py` (Python 3 only, no dependencies).

## Pinned toolchain (BOOT-001 candidate)

| Tool | Pin | Source of truth |
|---|---|---|
| Rust | 1.94.0 with `rustfmt` and `clippy` | `rust-toolchain.toml` |
| Node | 26.8.2 | `.nvmrc`, `package.json` engines |
| pnpm | 12.5.1 | `package.json` packageManager |
| Python | 3.x, integrity check only | — |

pnpm is not bundled with this Node installation and `corepack` is absent here. Provision it with `npm install -g pnpm@12.5.1` (the method approved for this machine). Dependency versions are frozen by the committed `Cargo.lock` and `pnpm-lock.yaml`; changing a direct dependency requires re-review.

## First run

    pnpm install
    cargo run -p azmuth-hld-api           # binds 127.0.0.1:8080
    pnpm --filter @azmuth-hld/web dev     # binds 127.0.0.1:5173, proxies /api to the API

Ports 8080 and 5173 are defaults, not reservations. Re-check ownership before using either; an occupied port alone proves nothing about ownership. `3080` belongs to the local DSH Web GUI and must not be reused. For a task-owned instance, set `AZMUTH_HLD_API_ADDR=127.0.0.1:<api-port>` and `AZMUTH_HLD_API_PROXY_TARGET=http://127.0.0.1:<api-port>` for `pnpm --filter @azmuth-hld/web dev --port <web-port>`.

## Semantic validation

Loading or saving a graph asks `POST /graphs/validate` on the API through the dev-server proxy. The route
is part of `cargo run -p azmuth-hld-api`, so start the API before using Load or Save in the editor; if it is
not reachable the editor refuses to apply the document and says which rules were not verified, rather
than accepting it. Validation can be exercised directly:

    curl -sS -X POST http://127.0.0.1:8080/graphs/validate \
      -H 'content-type: application/json' \
      --data-binary @packages/contracts/fixtures/valid/minimal.json

## Environment variables

| Variable | Owner | Default | Sensitivity |
|---|---|---|---|
| `AZMUTH_HLD_API_ADDR` | API | `127.0.0.1:8080` | none — bind address |
| `AZMUTH_HLD_LOG` | API | `info` | none — log filter |
| `AZMUTH_HLD_API_PROXY_TARGET` | Vite dev server | `http://127.0.0.1:8080` | none — local API target |

No secret may be placed in a `VITE_*` variable or any browser-visible value.

## Checks

See [verification policy](TESTING.md). The stack is integrated into `main`, with scoped UI work and an open combined review. No external account or deployment target has been selected, and no deployment check exists.

## Generated browser validators

Browser structural checks use standalone validators generated from the committed graph/report schemas by pinned AJV8.20.0, with the same options as runtime compilation. After canonical schema generation, run `pnpm validators:gen` and commit `apps/web/src/graph/generated/` with the schema/type change. `pnpm validators:check`, the web build and CI reject stale output. Do not edit generated code. Declarations and graph title are generated too; AJV runtime helpers remain dependencies, but its compiler is not imported by production graph validation. Rust remains authoritative for semantics. `validators.test.ts` compares structural verdicts/errors/formatting against runtime AJV; persistence/report guard tests cover application refusal behavior.
