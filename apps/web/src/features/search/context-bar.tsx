"use client";

import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { getFile } from "./files";
import { modeOf, type SearchState, type TrailStep } from "./url-state";

function headline(state: SearchState) {
  const mode = modeOf(state);
  if (mode === "text") return { lead: "Matches for", subject: state.query };
  if (mode === "similar") return { lead: "Similar to", subject: state.trail.at(-1)?.name };
  if (mode === "audio") return { lead: "Sounds like", subject: getFile(state.file ?? "")?.name };
  return { lead: "Library", subject: undefined };
}

export function ContextBar({
  state,
  count,
  failed,
  tookMs,
  onStep,
  onClear,
}: {
  state: SearchState;
  count: number | null;
  failed: boolean;
  tookMs: number | null;
  onStep: (step: TrailStep) => void;
  onClear: () => void;
}) {
  const { lead, subject } = headline(state);
  const earlier = state.trail.slice(0, -1);
  return (
    <div className="context">
      {earlier.length ? (
        <nav aria-label="Sounds you explored" className="trail">
          <ol>
            {earlier.map((step) => (
              <li key={step.id}>
                <button type="button" title={step.name} onClick={() => onStep(step)}>
                  {step.name}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="context-line">
        <h1 title={subject}>
          {lead}
          {subject ? <strong className="subject"> {subject}</strong> : null}
        </h1>
        <span className="context-count">
          {failed ? null : count === null ? "…" : plural(count, "sound")}
          {tookMs === null ? null : (
            <span className="context-took"> · {Math.round(tookMs)} ms</span>
          )}
        </span>
        {modeOf(state) === "browse" ? null : (
          <Button variant="quiet" onClick={onClear}>
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}
