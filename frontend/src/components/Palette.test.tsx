import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NODE_KINDS, RELATIONSHIPS } from "@azmuth-hld/contracts";

import { Palette } from "./Palette";
import { FAMILY_LABELS, FAMILY_MEMBERS, NODE_FAMILIES, NODE_KIND_ICONS } from "../graph/families";

/**
 * The palette's own gate.
 *
 * The contract declares thirty-four kinds; the palette used to offer seven and nothing failed. These
 * tests count what is rendered, not what is exported, because a correct list that the component does
 * not render is the same defect in a different place.
 */

function renderPalette(overrides: Partial<Parameters<typeof Palette>[0]> = {}) {
  const onAdd = vi.fn();
  const onPickRelationship = vi.fn();
  render(
    <Palette
      onAdd={onAdd}
      selectedKind={null}
      pendingRelationship={null}
      onPickRelationship={onPickRelationship}
      {...overrides}
    />,
  );
  return { onAdd, onPickRelationship };
}

describe("component palette", () => {
  it("offers every kind the contract declares, exactly once", () => {
    renderPalette();
    const rendered = NODE_KINDS.map((kind) => screen.getByTestId(`palette-kind-${kind}`));
    expect(rendered).toHaveLength(34);
    expect(screen.getByTestId("palette-count")).toHaveTextContent("34 of 34 components shown");

    // No duplicate and no extra: the buttons carry the contract kind in a data attribute.
    const buttons = document.querySelectorAll("[data-kind]");
    expect(buttons).toHaveLength(34);
    expect(new Set([...buttons].map((button) => button.getAttribute("data-kind"))).size).toBe(34);
  });

  it("groups the kinds into the eight families, with every kind in exactly one", () => {
    renderPalette();
    const grouped: string[] = [];
    for (const family of NODE_FAMILIES) {
      const section = screen.getByTestId(`palette-family-${family}`);
      const members = FAMILY_MEMBERS[family];
      expect(within(section).getAllByRole("button")).toHaveLength(members.length);
      grouped.push(...members);
    }
    expect(grouped).toHaveLength(34);
    expect(new Set(grouped)).toEqual(new Set(NODE_KINDS));

    // The families a user reads are named, not codes.
    for (const family of NODE_FAMILIES) {
      expect(screen.getByText(FAMILY_LABELS[family])).toBeInTheDocument();
    }
  });

  it("renders each kind with its own glyph, so different kinds are not the same card", () => {
    // A WAF, a vector store and a training job are the three the packet names.
    expect(NODE_KIND_ICONS.waf).not.toBe(NODE_KIND_ICONS.vector_store);
    expect(NODE_KIND_ICONS.vector_store).not.toBe(NODE_KIND_ICONS.training_job);
    expect(NODE_KIND_ICONS.waf).not.toBe(NODE_KIND_ICONS.training_job);
    // Within the data family, no two kinds share a glyph either.
    const dataGlyphs = FAMILY_MEMBERS.data.map((kind) => NODE_KIND_ICONS[kind]);
    expect(new Set(dataGlyphs).size).toBe(dataGlyphs.length);
  });

  it("filters by name and by wire name without losing the count", () => {
    renderPalette();
    fireEvent.change(screen.getByTestId("palette-filter"), { target: { value: "load balancer" } });
    // Five routing kinds carry "balancer" or are balancers; the filter matches their labels.
    expect(screen.getByTestId("palette-kind-network_load_balancer")).toBeInTheDocument();
    expect(screen.queryByTestId("palette-kind-database")).toBeNull();
    expect(screen.getByTestId("palette-count")).not.toHaveTextContent("34 of 34");

    fireEvent.change(screen.getByTestId("palette-filter"), { target: { value: "vector_store" } });
    expect(screen.getByTestId("palette-kind-vector_store")).toBeInTheDocument();
    expect(screen.queryByTestId("palette-kind-queue")).toBeNull();

    fireEvent.change(screen.getByTestId("palette-filter"), { target: { value: "zzzz" } });
    expect(screen.getByTestId("palette-empty")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-kind]")).toHaveLength(0);
  });

  it("adds the kind a user picks", () => {
    const { onAdd } = renderPalette();
    fireEvent.click(screen.getByTestId("palette-kind-training_job"));
    expect(onAdd).toHaveBeenCalledWith("training_job");
  });

  it("offers all fifteen relationships, and disables the ones the matrix forbids from the selection", () => {
    renderPalette({ selectedKind: "cache" });
    const list = screen.getByTestId("palette-relationships");
    // Fifteen relationships plus the explicit "infer from matrix" choice.
    expect(within(list).getAllByRole("button")).toHaveLength(RELATIONSHIPS.length + 1);
    for (const relationship of RELATIONSHIPS) {
      expect(screen.getByTestId(`palette-relationship-${relationship}`)).toBeInTheDocument();
    }
    // A cache can call its wired origin/response, replicate and shard. The palette shows the
    // forbidden ones disabled with the reason in the title rather than hiding them.
    const calls = screen.getByTestId("palette-relationship-calls") as HTMLButtonElement;
    const readsFrom = screen.getByTestId("palette-relationship-reads_from") as HTMLButtonElement;
    const replicates = screen.getByTestId("palette-relationship-replicates_to") as HTMLButtonElement;
    expect(calls.disabled).toBe(false);
    expect(readsFrom.disabled).toBe(true);
    expect(replicates.disabled).toBe(false);
    expect(replicates.getAttribute("aria-pressed")).toBe("false");
    expect(readsFrom.getAttribute("title")).toContain("does not permit “reads from” for Cache");
  });

  it("picks and clears the relationship the next connection uses", () => {
    const { onPickRelationship } = renderPalette({ selectedKind: "service", pendingRelationship: "calls" });
    const calls = screen.getByTestId("palette-relationship-calls");
    expect(calls.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(calls);
    expect(onPickRelationship).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByTestId("palette-relationship-reads_from"));
    expect(onPickRelationship).toHaveBeenCalledWith("reads_from");
  });
});
