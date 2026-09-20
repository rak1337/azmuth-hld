import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Registered explicitly: without vitest globals, Testing Library cannot auto-register its cleanup.
afterEach(cleanup);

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
