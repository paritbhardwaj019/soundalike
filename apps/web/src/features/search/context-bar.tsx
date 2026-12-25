"use client";

import { useLayoutEffect, useRef } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { PlayIcon, StopIcon } from "@/components/ui/icons";
import { isSounding } from "@/features/player/machine";
import { getPlayer, usePlayer } from "@/features/player/use-player";
import { plural } from "@/lib/format";
import { flyTitle } from "./title-flight";
import { modeOf, type SearchState, type TrailStep } from "./url-state";
import { useFileTrack } from "./use-file-track";

function headline(state: SearchState, fileName: string | undefined) {
  const mode = modeOf(state);
  if (mode === "text") return { lead: "Matches for", subject: state.query };
  if (mode === "similar") return { lead: "Similar to", subject: state.trail.at(-1)?.name };
  if (mode === "audio") return { lead: "Sounds like", subject: fileName };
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
  const track = useFileTrack(state.file);
  const player = usePlayer();
  const sounding = player.id === track?.id && isSounding(player.status);
  const { lead, subject } = headline(state, track?.name);
  const subjectRef = useRef<HTMLElement>(null);
  const similarId = state.trail.at(-1)?.id;
  useLayoutEffect(() => flyTitle(similarId, subjectRef.current), [similarId]);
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
        {track ? (
          <IconButton
            label={`${sounding ? "Stop" : "Play"} ${track.name}`}
            tip={sounding ? "Stop" : "Play your sound"}
            variant={sounding ? "signal" : "solid"}
            onClick={() => getPlayer().toggle(track)}
          >
            {sounding ? <StopIcon /> : <PlayIcon />}
          </IconButton>
        ) : null}
        <h1 title={subject}>
          {lead}
          {subject ? (
            <>
              {" "}
              <strong ref={subjectRef} className="subject">
                {subject}
              </strong>
            </>
          ) : null}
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
