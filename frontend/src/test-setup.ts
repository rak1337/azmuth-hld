import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

import { forgetLab } from "./app/labMemory";

// Registered explicitly: without vitest globals, Testing Library cannot auto-register its cleanup.
afterEach(cleanup);
// The Lab keeps its drawing across a visit to Learn; each test starts from an empty Lab instead.
afterEach(forgetLab);

/*
 * jsdom does not implement the two browser APIs React Flow probes while rendering a canvas.
 * They are stubbed here so the real component can be rendered in unit tests instead of mocked.
 * The stubs make no layout claim: they only prevent a missing-global crash.
 */
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub implements ResizeObserver {
    public observe(): void {
      // No layout is observed in jsdom.
    }
    public unobserve(): void {
      // No layout is observed in jsdom.
    }
    public disconnect(): void {
      // No layout is observed in jsdom.
    }
  }
  globalThis.ResizeObserver = ResizeObserverStub;
}

/*
 * jsdom has no canvas backend, and this surface draws its traffic and its timeline into one. The stub
 * makes no claim that anything was drawn — the drawing itself is verified in a real browser, where the
 * frame-rate measurement also lives — it only keeps a missing backend from logging on every frame.
 */
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = function getContextStub(): null {
    return null;
  } as unknown as HTMLCanvasElement["getContext"];
}

if (typeof globalThis.DOMMatrixReadOnly === "undefined") {
  class DOMMatrixReadOnlyStub {
    public readonly m22 = 1;
    public readonly a = 1;
    public readonly b = 0;
    public readonly c = 0;
    public readonly d = 1;
  }
  globalThis.DOMMatrixReadOnly = DOMMatrixReadOnlyStub as unknown as typeof DOMMatrixReadOnly;
}
