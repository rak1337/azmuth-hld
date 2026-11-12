/**
 * The pad on the napkin: the system written as a few lines of notation, with examples to start from.
 *
 * It only edits text. What the text means, and what is wrong with it, comes from {@link parseNotation}, so the
 * pad, the tests and anyone scripting the page agree on one grammar.
 */

import { useId } from "react";

import type { NotationProblem } from "../graph/notation";

export interface PadExample {
  readonly id: string;
  readonly label: string;
}

export interface NotationPadProps {
  readonly text: string;
  readonly onChange: (text: string) => void;
  readonly examples: readonly PadExample[];
  /** The example the text still matches word for word, if any. */
  readonly activeExample: string | null;
  readonly onPickExample: (id: string) => void;
  readonly problems: readonly NotationProblem[];
}

export function NotationPad({ text, onChange, examples, activeExample, onPickExample, problems }: NotationPadProps) {
  const ids = useId().replace(/:/g, "");
  const lines = text.split("\n").length;
  return (
    <div className="napkin-pad" data-testid="notation-pad">
      <div className="napkin-pad__examples" role="group" aria-label="Start from">
        {examples.map((example) => (
          <button
            key={example.id}
            type="button"
            aria-pressed={example.id === activeExample}
            data-testid={`atlas-${example.id}`}
            onClick={() => { onPickExample(example.id); }}
          >
            {example.label}
          </button>
        ))}
      </div>
      <label className="napkin-pad__label" htmlFor={`${ids}-text`}>the system, one wire per line</label>
      <textarea
        id={`${ids}-text`}
        className="napkin-pad__text"
        value={text}
        rows={Math.min(14, Math.max(6, lines + 1))}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        aria-describedby={`${ids}-help ${ids}-problems`}
        aria-invalid={problems.length > 0 || undefined}
        data-testid="notation-text"
        onChange={(event) => { onChange(event.currentTarget.value); }}
      />
      <p id={`${ids}-help`} className="napkin-pad__help">
        <code>a -&gt; b, c</code> wires · <code>api x3</code> copies · <code>(database)</code> picks a kind ·{" "}
        <code>-writes-&gt;</code> names the wire · <code>#</code> a note
      </p>
      <ul id={`${ids}-problems`} className="napkin-pad__problems" aria-live="polite" data-testid="notation-problems">
        {problems.slice(0, 4).map((problem, index) => (
          <li key={`${String(problem.line)}-${String(index)}`}>
            {problem.line > 0 ? <span className="napkin-pad__line">line {problem.line}</span> : null}
            {problem.message}
          </li>
        ))}
        {problems.length > 4 ? <li>…and {problems.length - 4} more.</li> : null}
      </ul>
    </div>
  );
}
