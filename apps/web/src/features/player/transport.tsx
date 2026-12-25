"use client";

import { IconButton, Keycap } from "@/components/ui/button";
import { PlayIcon, StopIcon, VolumeIcon } from "@/components/ui/icons";
import { formatDuration } from "@/lib/format";
import type { Track } from "./engine";
import { isSounding } from "./machine";
import { getPlayer, usePlayer, useProgress } from "./use-player";
import { Waveform } from "./waveform";

function Scrubber({ track }: { track: Track }) {
  const progress = useProgress(track.id);
  const position = progress * (track.durationMs ?? 0);
  return (
    <div className="transport-scrub">
      <div className="scrub">
        <Waveform peaks={track.peaks} progress={progress} height={40} />
        <input
          type="range"
          className="scrub-input"
          min={0}
          max={1000}
          value={Math.round(progress * 1000)}
          aria-label={`Seek in ${track.name}`}
          aria-valuetext={`${formatDuration(position)} of ${formatDuration(track.durationMs)}`}
          onChange={(event) => getPlayer().play(track, Number(event.target.value) / 1000)}
        />
      </div>
      <span className="transport-time">
        {formatDuration(position)}
        <span className="text-ink-3"> / {formatDuration(track.durationMs)}</span>
      </span>
    </div>
  );
}

export function Transport() {
  const { track, status, volume } = usePlayer();
  const sounding = isSounding(status);
  return (
    <section className="transport" aria-label="Player" data-loaded={track ? true : undefined}>
      <div className="transport-inner">
        <IconButton
          label={sounding ? "Stop" : "Play"}
          variant={sounding ? "signal" : "solid"}
          disabled={!track}
          onClick={() => track && getPlayer().toggle(track)}
        >
          {sounding ? <StopIcon /> : <PlayIcon />}
        </IconButton>
        <div className="transport-name">
          {track ? (
            <>
              <strong className="truncate">{track.name}</strong>
              <span className="meta">
                {status === "error" ? "Couldn't play this sound" : (track.category ?? "your file")}
              </span>
            </>
          ) : (
            <>
              <strong className="text-ink-2">Nothing loaded</strong>
              <span className="meta">Pick a sound to audition</span>
            </>
          )}
        </div>
        {track ? (
          <Scrubber key={track.id} track={track} />
        ) : (
          <p className="transport-hint">
            <span>
              <Keycap>↑</Keycap>
              <Keycap>↓</Keycap> move
            </span>
            <span>
              <Keycap>space</Keycap> play
            </span>
            <span>
              <Keycap>S</Keycap> similar
            </span>
          </p>
        )}
        <label className="transport-volume">
          <VolumeIcon volume={volume} />
          <span className="sr-only">Volume</span>
          <input
            type="range"
            className="slider"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(event) => getPlayer().setVolume(Number(event.target.value) / 100)}
          />
        </label>
      </div>
    </section>
  );
}
