"use client";

import { PEAK_COUNT } from "@soundalike/contracts";
import { type CSSProperties, useEffect, useRef, useState } from "react";

const BAR = 2;
const GAP = 1;

function barPath(peaks: number[], width: number, height: number) {
  const count = Math.min(peaks.length, Math.floor((width + GAP) / (BAR + GAP)));
  if (count < 1) return "";
  const loudest = Math.max(...peaks) || 1;
  const step = width / count;
  const barWidth = Math.max(1, Math.round(step) - GAP);
  let path = "";
  for (let index = 0; index < count; index += 1) {
    const from = Math.floor((index * peaks.length) / count);
    const to = Math.max(from + 1, Math.floor(((index + 1) * peaks.length) / count));
    const half = Math.max(
      1,
      Math.round(((Math.max(...peaks.slice(from, to)) / loudest) * height) / 2),
    );
    path += `M${Math.round(index * step)} ${height / 2 - half}h${barWidth}v${half * 2}h-${barWidth}z`;
  }
  return path;
}

export function Waveform({
  peaks,
  progress = 0,
  height = 32,
}: {
  peaks: number[];
  progress?: number;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const path = barPath(peaks.length ? peaks : new Array(PEAK_COUNT).fill(0), width, height);

  return (
    <div
      ref={ref}
      className="waveform"
      style={{ height, "--progress": `${progress * 100}%` } as CSSProperties}
      aria-hidden="true"
    >
      {["waveform-rest", "waveform-played"].map((layer) => (
        <svg
          key={layer}
          className={layer}
          width={width}
          height={height}
          shapeRendering="crispEdges"
          aria-hidden="true"
          focusable="false"
        >
          <path d={path} />
        </svg>
      ))}
    </div>
  );
}
