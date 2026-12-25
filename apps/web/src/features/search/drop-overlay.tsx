"use client";

import { useEffect, useRef, useState } from "react";
import { UPLOAD_LIMITS } from "@/features/uploads/validate";

const hasFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes("Files"));

export function DropOverlay({
  disabled,
  onDrop,
}: {
  disabled: boolean;
  onDrop: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const handle = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.type === "dragenter") depth.current += 1;
      if (event.type === "dragleave") depth.current -= 1;
      if (event.type === "drop") {
        depth.current = 0;
        if (!disabled) onDrop([...(event.dataTransfer?.files ?? [])]);
      }
      setOver(!disabled && depth.current > 0);
    };
    const types = ["dragenter", "dragover", "dragleave", "drop"] as const;
    for (const type of types) window.addEventListener(type, handle);
    return () => {
      for (const type of types) window.removeEventListener(type, handle);
    };
  }, [disabled, onDrop]);

  if (!over) return null;
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div>
        <strong>Drop to find sounds like it</strong>
        <span className="meta">{UPLOAD_LIMITS}</span>
      </div>
    </div>
  );
}
