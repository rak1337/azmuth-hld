import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";

execFileSync("pnpm", ["exec", "wasm-pack", "build", "backend/browser", "--target", "web", "--release", "--out-dir", "../../frontend/src/engine/generated", "--out-name", "azmuth_engine"], { stdio: "inherit" });
// This is a bundled app runtime, not a standalone npm package.
for (const file of [".gitignore", "package.json"]) {
  rmSync(`frontend/src/engine/generated/${file}`, { force: true });
}
