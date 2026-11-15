/**
 * The console: the system written as a few lines of notation, with examples to start from.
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
  const problemLines = new Set(problems.map((problem) => problem.line));
  return (
    <div className="console" data-testid="notation-pad">
      <div className="console__bar">
        <label className="console__label" htmlFor={`${ids}-text`}>system.az · one wire per line</label>
      </div>
      <div className="console__examples" role="group" aria-label="Start from">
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
      <div className="console__editor">
        <ol className="console__gutter" aria-hidden="true">
          {Array.from({ length: lines }, (_, index) => <li key={index} data-problem={problemLines.has(index + 1) || undefined}>{index + 1}</li>)}
        </ol>
        <textarea
          id={`${ids}-text`}
          className="console__text"
          value={text}
          rows={Math.max(6, lines + 1)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap="off"
          aria-describedby={`${ids}-help ${ids}-problems`}
          aria-invalid={problems.length > 0 || undefined}
          data-testid="notation-text"
          onChange={(event) => { onChange(event.currentTarget.value); }}
        />
      </div>
      <ul id={`${ids}-problems`} className="console__problems" aria-live="polite" data-testid="notation-problems">
        {problems.slice(0, 4).map((problem, index) => (
          <li key={`${String(problem.line)}-${String(index)}`}>
            {problem.line > 0 ? <span className="console__line">line {problem.line}</span> : null}
            {problem.message}
          </li>
        ))}
        {problems.length > 4 ? <li>…and {problems.length - 4} more.</li> : null}
      </ul>
      <p id={`${ids}-help`} className="console__help">
        <code>a -&gt; b, c</code> wires · <code>api x3</code> copies · <code>(database)</code> picks a kind ·{" "}
        <code>-writes-&gt;</code> names the wire · <code>#</code> a note
      </p>
    </div>
  );
}
