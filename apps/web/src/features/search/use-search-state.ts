"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { getFile } from "./files";
import { parseState, type SearchState, serializeState } from "./url-state";

export function useSearchState() {
  const params = useSearchParams();
  const state = useMemo(
    () => parseState(new URLSearchParams(params), (token) => Boolean(getFile(token))),
    [params],
  );
  const navigate = useCallback((next: SearchState, { replace = false } = {}) => {
    const url = `${window.location.pathname}${serializeState(next)}`;
    if (url === `${window.location.pathname}${window.location.search}`) return;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, []);
  return [state, navigate] as const;
}
