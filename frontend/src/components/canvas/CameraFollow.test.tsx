import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { CameraFollow } from "./CameraFollow";

const setCenter = vi.fn();
const instance = { setCenter };
vi.mock("@xyflow/react", () => ({ useReactFlow: () => instance }));
afterEach(() => vi.unstubAllGlobals());

it("goes back to a station when a new request is followed there", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const layout = { api: { x: 0, y: 0 } };
  const view = render(<CameraFollow stationId="api" layout={layout} />);
  view.rerender(<CameraFollow stationId={null} layout={layout} />);
  view.rerender(<CameraFollow stationId="api" layout={layout} />);
  expect(setCenter).toHaveBeenCalledTimes(2);
});
