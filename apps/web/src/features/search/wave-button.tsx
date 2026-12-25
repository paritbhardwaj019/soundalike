"use client";

import { type ReactNode, useState } from "react";
import { formatDuration } from "@/lib/format";

export function WaveButton({
  durationMs,
  onSeek,
  children,
}: {
  durationMs: number | null;
  onSeek: (at: number, row: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);

  function positionOf(button: HTMLElement, clientX: number) {
    const box = button.getBoundingClientRect();
    return Math.min(0.99, Math.max(0, (clientX - box.left) / box.width));
  }

  return (
    <button
      type="button"
      className="wave-hit"
      tabIndex={-1}
      aria-hidden="true"
      onPointerMove={(event) =>
        event.pointerType === "mouse" && setHover(positionOf(event.currentTarget, event.clientX))
      }
      onPointerLeave={() => setHover(null)}
      onClick={(event) =>
        onSeek(
          event.detail ? positionOf(event.currentTarget, event.clientX) : 0,
          event.currentTarget.closest("tr"),
        )
      }
    >
      {children}
      {hover === null ? null : (
        <span className="wave-cursor" style={{ left: `${hover * 100}%` }}>
          {durationMs === null ? null : <span>{formatDuration(hover * durationMs)}</span>}
        </span>
      )}
    </button>
  );
}
