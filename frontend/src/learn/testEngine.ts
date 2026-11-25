/**
 * The real engine for unit tests: the same wasm the browser worker runs, loaded synchronously in Node and
 * answered through `fetch`, so lesson tests read numbers the engine actually reports. Test-only.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { vi } from "vitest";

import { execute, initSync } from "../engine/generated/azmuth_engine";

let ready = false;

/** Routes `/api/graphs/<operation>` fetches to the wasm engine for the rest of the test file. */
export function useRealEngine(): void {
  if (!ready) {
    initSync({ module: readFileSync(resolve(process.cwd(), "src/engine/generated/azmuth_engine_bg.wasm")) });
    ready = true;
  }
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    const operation = String(url).split("/").pop() ?? "";
    const body = execute(operation, typeof init.body === "string" ? init.body : "");
    return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "application/json" } }));
  });
}
