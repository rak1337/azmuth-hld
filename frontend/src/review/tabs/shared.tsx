/** The pieces every review tab shares: one study at a time, a number field, a verdict and a failed run. */

import { useEffect, useRef, useState } from "react";

import { Badge } from "@azmuth-hld/ui";

import type { Prices } from "../cost";
import type { StudyRun } from "../studies";

/** One study at a time per tab, cancelled when the tab unmounts or a new one starts. */
export function useStudy<T>() {
  const [state, setState] = useState<{ readonly pending: boolean; readonly result: T | null }>({ pending: false, result: null });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const start = (work: (signal: AbortSignal) => Promise<T>) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState((current) => ({ pending: true, result: current.result }));
    void work(controller.signal).then((result) => {
      if (!controller.signal.aborted) setState({ pending: false, result });
    });
  };
  return { ...state, start };
}

export function NumberInput({ label, value, onChange, min = 0, step = 1, unit, testId }: {
  readonly label: string;
  readonly value: number | null;
  readonly onChange: (next: number | null) => void;
  readonly min?: number;
  readonly step?: number;
  readonly unit?: string;
  readonly testId?: string;
}) {
  // What is in the box while it is not a value yet, such as the 1 of 15 in a field that starts at 2.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="review-field">
      <span className="review-field__label">{label}</span>
      <span className="review-field__control">
        <input
          className="ui-tabular"
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={draft ?? value ?? ""}
          placeholder="off"
          data-testid={testId}
          onChange={(event) => {
            const raw = event.target.value.trim();
            const next = raw === "" ? null : Number(raw);
            const complete = next === null ? !event.target.validity.badInput : Number.isFinite(next) && next >= min;
            setDraft(next === null || !complete ? raw : null);
            if (complete) onChange(next);
          }}
          onBlur={() => setDraft(null)}
        />
        {unit ? <span className="review-field__unit">{unit}</span> : null}
      </span>
    </label>
  );
}

export function Verdict({ pass }: { readonly pass: boolean | null }) {
  if (pass === null) return <Badge tone="neutral">Not judged</Badge>;
  return pass ? <Badge tone="ok">Pass</Badge> : <Badge tone="error">Fail</Badge>;
}

export function failed(run: StudyRun) {
  return run.ok ? null : <p className="review-error" role="alert">The engine did not run this: {run.message}</p>;
}

const PRICE_KEY = "azmuth.review.prices";

/** The reader's edited prices, kept in this browser. */
export function loadPrices(): Prices {
  try {
    const raw = globalThis.localStorage?.getItem(PRICE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] >= 0));
  } catch {
    return {};
  }
}

export function savePrices(prices: Prices): void {
  try {
    globalThis.localStorage?.setItem(PRICE_KEY, JSON.stringify(prices));
  } catch {
    // A convenience only; the prices still apply until the page reloads.
  }
}
