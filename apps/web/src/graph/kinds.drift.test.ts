import { describe, expect, it } from "vitest";

import { NODE_KINDS as CONTRACT_NODE_KINDS, RELATIONSHIPS as CONTRACT_RELATIONSHIPS } from "@azmuth-hld/contracts";

import { NODE_KINDS, RELATIONSHIPS, RELATIONSHIP_PREFERENCE } from "./model";
import { DEFAULT_SERVICE_MS, SERVICE_KINDS } from "../sim/runInputs";

/**
 * The workbench half of the UI-004 palette drift gate.
 *
 * The defect this exists to prevent: the served palette offered seven kinds out of thirty-four and
 * nothing failed, because the list was hand-written and `satisfies readonly NodeKind[]` only proves
 * each entry is valid. `packages/contracts/tests/kind-lists.test.ts` proves the generated lists equal
 * the contract's own enumeration; this file proves the workbench reads those lists rather than
 * restating them, and that every per-kind table the palette and the canvas consult is total.
 *
 * The identity assertions below are deliberate. `toBe` compares object identity, so re-introducing a
 * hand-written copy — even an identical one — fails here immediately instead of drifting later.
 */
describe("the workbench's kind and relationship lists", () => {
  it("re-exports the contract's own arrays rather than copying them", () => {
    expect(NODE_KINDS).toBe(CONTRACT_NODE_KINDS);
    expect(RELATIONSHIPS).toBe(CONTRACT_RELATIONSHIPS);
  });

  it("carries all 34 kinds and all 15 relationships", () => {
    expect(NODE_KINDS.length).toBe(34);
    expect(RELATIONSHIPS.length).toBe(15);
  });

  it("offers every relationship, with the drawn-line preference covering the whole set", () => {
    expect(new Set(RELATIONSHIP_PREFERENCE)).toEqual(new Set(RELATIONSHIPS));
    expect(RELATIONSHIP_PREFERENCE.length).toBe(RELATIONSHIPS.length);
  });

  it("has no relationship preference for a relationship the contract does not declare", () => {
    const declared = new Set<string>(RELATIONSHIPS);
    for (const relationship of RELATIONSHIP_PREFERENCE) {
      expect(declared.has(relationship)).toBe(true);
    }
  });

  it("derives the service-time kinds from the table the panel renders, not a second list", () => {
    // Every offered kind has a seed value; every seed value has an offered kind.
    expect([...SERVICE_KINDS].sort()).toEqual(Object.keys(DEFAULT_SERVICE_MS).sort());
    const declared = new Set<string>(NODE_KINDS);
    for (const kind of SERVICE_KINDS) {
      expect(declared.has(kind)).toBe(true);
      expect(typeof DEFAULT_SERVICE_MS[kind]).toBe("number");
    }
    // The table stays deliberately partial: the panel must not invent a service time for a kind the
    // engine documents no default for.
    expect(SERVICE_KINDS.length).toBeLessThan(NODE_KINDS.length);
  });
});
