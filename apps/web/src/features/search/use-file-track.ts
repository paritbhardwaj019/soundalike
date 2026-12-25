"use client";

import { PEAK_COUNT } from "@soundalike/contracts";
import { useQuery } from "@tanstack/react-query";
import type { Track } from "@/features/player/engine";
import { loadFile } from "./files";

async function measure(file: File) {
  const context = new OfflineAudioContext(1, 1, 44_100);
  const audio = await context.decodeAudioData(await file.arrayBuffer());
  const signal = audio.getChannelData(0);
  const size = signal.length / PEAK_COUNT;
  const peaks = Array.from({ length: PEAK_COUNT }, (_, index) =>
    signal
      .subarray(Math.floor(index * size), Math.floor((index + 1) * size))
      .reduce((peak, value) => Math.max(peak, Math.abs(value)), 0),
  );
  return { peaks, durationMs: Math.round(audio.duration * 1000) };
}

async function toTrack(token: string): Promise<Track | null> {
  const file = await loadFile(token);
  if (!file) return null;
  const measured = await measure(file).catch(() => ({ peaks: [], durationMs: null }));
  return { id: `file:${token}`, name: file.name, audioUrl: URL.createObjectURL(file), ...measured };
}

export function useFileTrack(token: string | null) {
  const { data } = useQuery({
    queryKey: ["file-track", token],
    queryFn: () => (token ? toTrack(token) : null),
    enabled: token !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });
  return token ? (data ?? null) : null;
}
