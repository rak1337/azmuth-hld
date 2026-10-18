import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const output = join(root, "frontend/src/engine/generated");
const staging = mkdtempSync(join(tmpdir(), "azmuth-engine-build-"));
try {
  // wasm-pack optimizes every .wasm in its output folder. Isolate this build so
  // unrelated local binaries are neither optimized nor changed.
  execFileSync("pnpm", ["exec", "wasm-pack", "build", "backend/browser", "--target", "web", "--release", "--out-dir", staging, "--out-name", "azmuth_engine"], { cwd: root, stdio: "inherit" });
  const files = ["azmuth_engine.js", "azmuth_engine.d.ts", "azmuth_engine_bg.wasm", "azmuth_engine_bg.wasm.d.ts"];
  const artifacts = files.map(name => [name, readFileSync(join(staging, name))]);
  mkdirSync(output, { recursive: true });
  for (const [name, contents] of artifacts) writeFileSync(join(output, name), contents);
  // This is a bundled app runtime, not a standalone npm package.
  for (const name of [".gitignore", "package.json"]) rmSync(join(output, name), { force: true });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
