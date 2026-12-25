"use client";

import { useEffect, useState } from "react";
import { CheckIcon, DownloadIcon } from "@/components/ui/icons";

const CONFIRMATION_MS = 1600;

export function DownloadLink({
  href,
  name,
  tabIndex,
}: {
  href: string;
  name: string;
  tabIndex: number;
}) {
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started) return;
    const timer = setTimeout(() => setStarted(false), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [started]);

  return (
    <a
      className="btn btn-quiet btn-icon"
      href={href}
      download
      tabIndex={tabIndex}
      aria-label={`Download ${name}`}
      data-tip={started ? "Download started" : "Download"}
      data-download
      data-started={started || undefined}
      onClick={() => setStarted(true)}
    >
      {started ? <CheckIcon /> : <DownloadIcon />}
    </a>
  );
}
