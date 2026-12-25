"use client";

import {
  browseResponseSchema,
  MAX_RESULT_LIMIT,
  type Sample,
  searchResponseSchema,
} from "@soundalike/contracts";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ApiError, request } from "@/lib/api";
import { loadFile } from "./files";
import { modeOf, type SearchState } from "./url-state";

export type Result = Sample & { similarity?: number };

type Page = { items: Result[]; tookMs: number | null; nextCursor: string | null };

async function fetchPage(
  state: SearchState,
  cursor: string | null,
  signal: AbortSignal,
): Promise<Page> {
  const mode = modeOf(state);
  if (mode === "browse") {
    const params = new URLSearchParams({ categories: state.categories.join(",") });
    if (cursor) params.set("cursor", cursor);
    const page = await request(`/samples?${params}`, browseResponseSchema, { signal });
    return { items: page.samples, tookMs: null, nextCursor: page.nextCursor };
  }

  const params = new URLSearchParams({
    categories: state.categories.join(","),
    limit: String(MAX_RESULT_LIMIT),
  });
  const search = async () => {
    if (mode === "text")
      return request("/search/text", searchResponseSchema, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          query: state.query.trim(),
          categories: state.categories,
          limit: MAX_RESULT_LIMIT,
        }),
        signal,
      });
    if (mode === "similar")
      return request(`/samples/${state.trail.at(-1)?.id}/similar?${params}`, searchResponseSchema, {
        signal,
      });
    const file = await loadFile(state.file ?? "");
    if (!file) throw new ApiError("not_found", "The file is no longer loaded");
    const body = new FormData();
    body.append("file", file);
    return request(`/search/audio?${params}`, searchResponseSchema, {
      method: "POST",
      body,
      signal,
    });
  };
  const response = await search();
  return { items: response.results, tookMs: response.tookMs, nextCursor: null };
}

function keyOf(state: SearchState) {
  const mode = modeOf(state);
  if (mode === "text") return ["results", mode, state.query.trim(), state.categories];
  if (mode === "similar") return ["results", mode, state.trail.at(-1)?.id, state.categories];
  if (mode === "audio") return ["results", mode, state.file, state.categories];
  return ["results", mode, state.categories];
}

export function useResults(state: SearchState) {
  const query = useInfiniteQuery({
    queryKey: keyOf(state),
    queryFn: ({ pageParam, signal }) => fetchPage(state, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  const pages = query.data?.pages;
  const items = useMemo(() => pages?.flatMap((page) => page.items) ?? [], [pages]);
  return { query, items, tookMs: query.data?.pages[0]?.tookMs ?? null };
}
