"use client";

import { memo } from "react";
import { IconButton } from "@/components/ui/button";
import { DownloadIcon, PlayIcon, SimilarIcon, StopIcon } from "@/components/ui/icons";
import { GuitarString } from "@/features/player/guitar-string";
import { isSounding, type PlayerStatus } from "@/features/player/machine";
import { getPlayer, useProgress } from "@/features/player/use-player";
import { Waveform } from "@/features/player/waveform";
import { formatDuration } from "@/lib/format";
import { MATCH_STEPS, matchLabel } from "@/lib/match";
import type { Result } from "./use-results";

function LiveWaveform({ sample }: { sample: Result }) {
  const progress = useProgress(sample.id);
  return <Waveform peaks={sample.peaks} progress={progress} />;
}

function MatchMeter({ level }: { level: number }) {
  return (
    <span className="meter" role="img" aria-label={matchLabel(level)} title={matchLabel(level)}>
      {Array.from({ length: MATCH_STEPS }, (_, step) => step + 1).map((step) => (
        <i key={step} data-on={step <= level || undefined} />
      ))}
    </span>
  );
}

export const SampleRow = memo(function SampleRow({
  sample,
  index,
  level,
  current,
  status,
  tabbable,
  onSimilar,
  onFocus,
}: {
  sample: Result;
  index: number;
  level: number | null;
  current: boolean;
  status: PlayerStatus;
  tabbable: boolean;
  onSimilar: (sample: Result) => void;
  onFocus: (id: string) => void;
}) {
  const sounding = current && isSounding(status);
  const tab = tabbable ? 0 : -1;
  return (
    <tr
      className="row"
      data-row={sample.id}
      data-current={current || undefined}
      data-playing={sounding || undefined}
      aria-selected={tabbable}
      tabIndex={tab}
      onFocus={() => onFocus(sample.id)}
      style={{ animationDelay: `${Math.min(index, 8) * 18}ms` }}
    >
      <td className="cell-play">
        <IconButton
          label={`${sounding ? "Stop" : "Play"} ${sample.name}`}
          tip={sounding ? "Stop" : "Play"}
          variant={sounding ? "signal" : "solid"}
          aria-busy={(current && status === "loading") || undefined}
          tabIndex={tab}
          onClick={() => getPlayer().toggle(sample)}
        >
          {sounding ? <StopIcon /> : <PlayIcon />}
        </IconButton>
      </td>
      <td className="cell-name">
        <span className="name" title={sample.name}>
          {sample.name}
        </span>
        <span className="meta">
          <span className="tag">{sample.category}</span>
          {sample.origin === "upload" ? (
            <span>your upload</span>
          ) : sample.sourceUrl ? (
            <a
              href={sample.sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
              tabIndex={tab}
              title={`Source of ${sample.name}`}
            >
              {sample.creator ?? "source"} ↗
            </a>
          ) : (
            <span>{sample.creator}</span>
          )}
          {status === "error" && current ? <span className="problem">can't play</span> : null}
        </span>
      </td>
      <td className="cell-wave">
        <button
          type="button"
          className="wave-hit"
          tabIndex={-1}
          aria-hidden="true"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const at = event.detail ? (event.clientX - box.left) / box.width : 0;
            getPlayer().play(sample, Math.min(0.99, Math.max(0, at)));
          }}
        >
          {current ? <LiveWaveform sample={sample} /> : <Waveform peaks={sample.peaks} />}
        </button>
      </td>
      <td className="cell-time">{formatDuration(sample.durationMs)}</td>
      <td className="cell-match">{level === null ? null : <MatchMeter level={level} />}</td>
      <td className="cell-actions">
        <IconButton
          label={`Find sounds similar to ${sample.name}`}
          tip="Find similar"
          tabIndex={tab}
          onClick={() => onSimilar(sample)}
        >
          <SimilarIcon />
        </IconButton>
        <a
          className="btn btn-quiet btn-icon"
          href={sample.downloadUrl}
          download
          tabIndex={tab}
          aria-label={`Download ${sample.name}`}
          data-tip="Download"
          data-download
        >
          <DownloadIcon />
        </a>
        <GuitarString playing={current && status === "playing"} />
      </td>
    </tr>
  );
});
