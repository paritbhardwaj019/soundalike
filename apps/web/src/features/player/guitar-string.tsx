"use client";

import { useEffect, useRef } from "react";
import {
  RESTING_STRING,
  RING_SECONDS,
  STRING_HEIGHT,
  STRING_WIDTH,
  stringPath,
} from "./string-motion";

const HOVER_AMPLITUDE = 11;
const PLAY_AMPLITUDE = 16;
const PLAY_SUSTAIN = 0.28;
const PLAY_POSITION = 0.2;
const TRAIL_SECONDS = [0, 0.012, 0.024, 0.036];

export function GuitarString({ playing }: { playing: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const frame = useRef(0);

  useEffect(() => {
    const row = svg.current?.closest("tr");
    if (!row) return;

    const pluck = (position: number, amplitude: number, sustain = 0) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      cancelAnimationFrame(frame.current);
      const started = performance.now();
      const draw = (now: number) => {
        const seconds = Math.max(0, now - started) / 1000;
        const ringing = sustain > 0 || seconds < RING_SECONDS;
        svg.current?.toggleAttribute("data-ringing", ringing);
        svg.current?.querySelectorAll("path").forEach((path, index) => {
          const at = Math.max(0, seconds - (TRAIL_SECONDS[index] ?? 0));
          path.setAttribute(
            "d",
            ringing ? stringPath(position, at, amplitude, sustain) : RESTING_STRING,
          );
        });
        if (ringing) frame.current = requestAnimationFrame(draw);
      };
      frame.current = requestAnimationFrame(draw);
    };

    if (playing) {
      pluck(PLAY_POSITION, PLAY_AMPLITUDE, PLAY_SUSTAIN);
      return () => {
        cancelAnimationFrame(frame.current);
        pluck(PLAY_POSITION, PLAY_AMPLITUDE * PLAY_SUSTAIN);
      };
    }

    const onCross = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const box = row.getBoundingClientRect();
      if (event.clientY < box.top + box.height / 2) return;
      const position = (event.clientX - box.left) / box.width;
      if (position <= 0 || position >= 1) return;
      pluck(Math.min(0.92, Math.max(0.08, position)), HOVER_AMPLITUDE);
    };
    row.addEventListener("pointerenter", onCross);
    row.addEventListener("pointerleave", onCross);
    return () => {
      row.removeEventListener("pointerenter", onCross);
      row.removeEventListener("pointerleave", onCross);
    };
  }, [playing]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return (
    <svg
      ref={svg}
      className="string"
      viewBox={`0 0 ${STRING_WIDTH} ${STRING_HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {TRAIL_SECONDS.map((delay) => (
        <path key={delay} d={RESTING_STRING} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
