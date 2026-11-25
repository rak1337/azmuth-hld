/**
 * The design review: does this design meet its targets, what does it need, what does it cost, how does
 * it fail, and how much do the answers lean on the assumptions.
 *
 * Every figure on these tabs is from an engine run: the current run, or a short study run the tab makes
 * with one stated change. Cost is the one estimate, and it is labelled as one: engine-reported instance
 * counts multiplied by prices the reader can edit.
 */

import { useState } from "react";

import { type Graph } from "@azmuth-hld/contracts";

import { type RunSettings } from "../sim/runInputs";

import { TargetsTab } from "./tabs/TargetsTab";
import { CapacityTab } from "./tabs/CapacityTab";
import { FailuresTab } from "./tabs/FailuresTab";
import { TrafficTab } from "./tabs/TrafficTab";
import { AssumptionsTab } from "./tabs/AssumptionsTab";
import "./review.css";

type TabId = "targets" | "capacity" | "failures" | "traffic" | "assumptions";

const TABS: readonly { readonly id: TabId; readonly label: string }[] = [
  { id: "targets", label: "Targets" },
  { id: "capacity", label: "Capacity & cost" },
  { id: "failures", label: "Failures" },
  { id: "traffic", label: "Traffic" },
  { id: "assumptions", label: "Assumptions" },
];

export function ReviewPanel({ document }: { readonly document: Graph }) {
  const [tab, setTab] = useState<TabId>("targets");
  return (
    <div className="review">
      <div className="review-tabs" role="tablist" aria-label="Review">
        {TABS.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            role="tab"
            id={`review-tab-${candidate.id}`}
            aria-selected={tab === candidate.id}
            aria-controls="review-tabpanel"
            data-testid={`review-tab-${candidate.id}`}
            className="review-tabs__tab"
            onClick={() => setTab(candidate.id)}
          >
            {candidate.label}
          </button>
        ))}
      </div>
      <div id="review-tabpanel" role="tabpanel" aria-labelledby={`review-tab-${tab}`}>
        {tab === "targets" ? <TargetsTab document={document} /> : null}
        {tab === "capacity" ? <CapacityTab document={document} /> : null}
        {tab === "failures" ? <FailuresTab document={document} /> : null}
        {tab === "traffic" ? <TrafficTab document={document} /> : null}
        {tab === "assumptions" ? <AssumptionsTab document={document} /> : null}
      </div>
    </div>
  );
}

export type { RunSettings };
