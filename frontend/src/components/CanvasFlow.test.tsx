import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { NodeChange, ReactFlowProps, Edge } from "@xyflow/react";
import { CanvasFlow } from "./CanvasFlow";
import type { CanvasFlowNode } from "./GraphNode";

vi.mock("@xyflow/react", async importOriginal => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return { ...actual, ReactFlow: ({ nodes, onNodesChange }: ReactFlowProps<CanvasFlowNode, Edge>) => <>
    <output>{JSON.stringify(nodes?.map(node => ({ id: node.id, position: node.position, label: node.data.label })))}</output>
    <button onClick={() => onNodesChange?.([{ type: "position", id: "service", position: { x: 37, y: 51 }, dragging: true }])}>Drag</button>
    <button onClick={() => onNodesChange?.([{ type: "position", id: "service", position: { x: 53, y: 65 }, dragging: false }])}>Release</button>
  </> };
});
const node: CanvasFlowNode = { id: "service", type: "workbench", position: { x: 0, y: 0 }, data: {
  label: "Service", kind: "service", badge: "", bottleneck: false, dimmed: false,
} };
function positions() { return JSON.parse(screen.getByRole("status").textContent ?? "[]"); }

test("position changes follow the pointer before the editor commits the drop", () => {
  const change = vi.fn<(changes: NodeChange<CanvasFlowNode>[]) => void>();
  render(<CanvasFlow nodes={[node]} onNodesChange={change} />);
  fireEvent.click(screen.getByRole("button", { name: "Drag" }));
  expect(positions()[0].position).toEqual({ x: 37, y: 51 });
  expect(change).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Release" }));
  expect(positions()[0].position).toEqual({ x: 53, y: 65 });
});

test("external selection updates preserve active dragging, and later undo restores layout", () => {
  const { rerender } = render(<CanvasFlow nodes={[node]} />);
  fireEvent.click(screen.getByRole("button", { name: "Drag" }));
  rerender(<CanvasFlow nodes={[{ ...node, selected: true, data: { ...node.data, label: "Renamed" } }]} />);
  expect(positions()[0]).toMatchObject({ position: { x: 37, y: 51 }, label: "Renamed" });
  fireEvent.click(screen.getByRole("button", { name: "Release" }));
  rerender(<CanvasFlow nodes={[{ ...node, position: { x: 53, y: 65 } }]} />);
  rerender(<CanvasFlow nodes={[node]} />);
  expect(positions()[0].position).toEqual({ x: 0, y: 0 });
});
