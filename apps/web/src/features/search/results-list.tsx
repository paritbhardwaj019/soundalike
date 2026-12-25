"use client";

import type { PlayerSnapshot } from "@/features/player/engine";
import { matchLevels } from "@/lib/match";
import { SampleRow } from "./sample-row";
import type { Result } from "./use-results";

export function ResultsList({
  items,
  activeId,
  player,
  stale,
  onSimilar,
  onFocus,
}: {
  items: Result[];
  activeId: string | undefined;
  player: PlayerSnapshot;
  stale: boolean;
  onSimilar: (sample: Result) => void;
  onFocus: (id: string) => void;
}) {
  const similarities = items.flatMap((item) => item.similarity ?? []);
  const levels = similarities.length === items.length ? matchLevels(similarities) : [];
  return (
    <table className="results" role="grid" aria-label="Sounds" aria-busy={stale || undefined}>
      <thead className="sr-only">
        <tr>
          <th>Play</th>
          <th>Name</th>
          <th>Waveform</th>
          <th>Duration</th>
          <th>Match</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {items.map((sample, index) => {
          const current = player.id === sample.id;
          return (
            <SampleRow
              key={sample.id}
              sample={sample}
              index={index}
              level={levels[index] ?? null}
              current={current}
              status={current ? player.status : "idle"}
              tabbable={sample.id === activeId}
              onSimilar={onSimilar}
              onFocus={onFocus}
            />
          );
        })}
      </tbody>
    </table>
  );
}

export function ResultsSkeleton() {
  return (
    <div className="results" aria-hidden="true">
      {[62, 81, 54, 70, 47, 88, 58, 75].map((width) => (
        <div key={width} className="row row-skeleton">
          <span className="cell-play bone bone-button" />
          <span className="cell-name">
            <span className="bone" style={{ width: `${width}%` }} />
            <span className="bone bone-small" />
          </span>
          <span className="cell-wave bone bone-wave" />
          <span className="cell-time bone" />
          <span className="cell-match bone" />
        </div>
      ))}
    </div>
  );
}
