"use client";

import { CATEGORIES } from "@soundalike/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { showToast, Toaster } from "@/components/ui/toast";
import { Transport } from "@/features/player/transport";
import { getPlayer, usePlayer } from "@/features/player/use-player";
import { UploadsPanel } from "@/features/uploads/uploads-panel";
import { useUploads } from "@/features/uploads/use-uploads";
import { fileProblem } from "@/features/uploads/validate";
import { describeError } from "@/lib/api";
import { plural } from "@/lib/format";
import { ContextBar } from "./context-bar";
import { DropOverlay } from "./drop-overlay";
import { rememberFile } from "./files";
import { ResultsList, ResultsSkeleton } from "./results-list";
import { CategoryFilter, SearchBar } from "./search-bar";
import { ShortcutSheet } from "./shortcut-sheet";
import { prepareTitleFlight } from "./title-flight";
import {
  EMPTY_STATE,
  modeOf,
  type SearchState,
  toggleCategory,
  withFile,
  withQuery,
  withSimilar,
} from "./url-state";
import { rowElement, useKeyboard } from "./use-keyboard";
import { type Result, useResults } from "./use-results";
import { useSearchState } from "./use-search-state";

function EmptyState({ state, onReset }: { state: SearchState; onReset: () => void }) {
  const filtered = state.categories.length > 0;
  return (
    <div className="state">
      <strong>{filtered ? "Nothing in these categories" : "No sounds found"}</strong>
      <p>
        {filtered
          ? "Turn a filter off, or describe the sound differently."
          : "Try plainer words like the instrument and its character, or drop in a sound."}
      </p>
      {filtered || modeOf(state) !== "browse" ? (
        <Button onClick={onReset}>{filtered ? "Show all categories" : "Back to library"}</Button>
      ) : null}
    </div>
  );
}

export function Workbench() {
  const [state, navigate] = useSearchState();
  const { query, items, tookMs } = useResults(state);
  const player = usePlayer();
  const uploads = useUploads();
  const [panel, setPanel] = useState<"uploads" | "help" | null>(null);
  const [focusedId, setFocusedId] = useState<string>();
  const searchRef = useRef<HTMLInputElement>(null);
  const followResults = useRef(false);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const activeId = items.some((item) => item.id === focusedId) ? focusedId : items[0]?.id;
  const mode = modeOf(state);
  const settled = !query.isPending && !query.isPlaceholderData;

  const search = useCallback(
    (text: string) => {
      const current = stateRef.current;
      if (!text.trim() && modeOf(current) !== "text") return;
      navigate(withQuery(current, text), {
        replace: modeOf(current) === "text" && Boolean(text.trim()),
      });
    },
    [navigate],
  );

  const searchByFile = useCallback(
    (file: File) => {
      const problem = fileProblem(file);
      if (problem) {
        showToast({ title: `Can't search with ${file.name}`, description: problem });
        return;
      }
      navigate(withFile(stateRef.current, rememberFile(file)));
    },
    [navigate],
  );

  const drop = useCallback(
    ([first, ...rest]: File[]) => {
      if (!first) return;
      if (rest.length)
        showToast({
          title: "Searching with the first file",
          description: "Search uses one sound at a time. Use Add sounds to upload several.",
        });
      searchByFile(first);
    },
    [searchByFile],
  );

  const similar = useCallback(
    (sample: { id: string; name: string }) => {
      followResults.current = true;
      setPanel(null);
      prepareTitleFlight(sample.id);
      navigate(withSimilar(stateRef.current, sample));
      window.scrollTo({ top: 0 });
    },
    [navigate],
  );

  const clear = () => {
    getPlayer().stop();
    navigate(EMPTY_STATE);
    searchRef.current?.focus();
  };

  useKeyboard({
    items,
    activeId,
    searchRef,
    disabled: panel !== null,
    onSimilar: similar,
    onClear: clear,
    onHelp: () => setPanel("help"),
  });

  const firstId = items[0]?.id;
  useEffect(() => {
    if (!followResults.current || !settled || !firstId) return;
    followResults.current = false;
    if (document.activeElement === searchRef.current) return;
    rowElement(firstId)?.focus({ preventScroll: true });
  }, [settled, firstId]);

  const focusRow = useCallback(
    (id: string) => {
      setFocusedId(id);
      const index = items.findIndex((item) => item.id === id);
      getPlayer().preload(
        [index, index + 1, index - 1, index + 2]
          .map((at) => items[at])
          .filter((item): item is Result => Boolean(item)),
      );
    },
    [items],
  );

  const failedName = player.status === "error" ? player.track?.name : undefined;
  useEffect(() => {
    if (failedName)
      showToast({
        title: "Couldn't play that sound",
        description: `${failedName} didn't load. It may have expired, or the server is unreachable.`,
      });
  }, [failedName]);

  const uploadCount = uploads.list.data?.samples.length ?? 0;
  const failure = query.isError && !query.data ? describeError(query.error) : null;
  const count = settled && !failure ? items.length : null;

  return (
    <>
      <div className="shell">
        <header className="topbar">
          <span className="wordmark">
            <span className="mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            sound<em>alike</em>
          </span>
          <Button onClick={() => setPanel("uploads")}>
            <PlusIcon />
            Add sounds
            {uploadCount ? <span className="badge">{uploadCount}</span> : null}
          </Button>
          <IconButton label="Keyboard shortcuts" onClick={() => setPanel("help")}>
            <span aria-hidden="true" className="font-mono">
              ?
            </span>
          </IconButton>
        </header>
        <main>
          <SearchBar
            inputRef={searchRef}
            query={state.query}
            source={state.file ?? state.trail.at(-1)?.id ?? ""}
            showExamples={mode === "browse"}
            busy={query.isFetching}
            onSearch={search}
            onFile={searchByFile}
          />
          <CategoryFilter
            options={CATEGORIES}
            selected={state.categories}
            sounding={player.status === "playing" ? player.track?.category : undefined}
            onToggle={(category) => navigate(toggleCategory(state, category), { replace: true })}
            onReset={() => navigate({ ...state, categories: [] }, { replace: true })}
          />
          <ContextBar
            state={state}
            count={count}
            failed={failure !== null}
            tookMs={settled ? tookMs : null}
            onStep={similar}
            onClear={clear}
          />
          <p className="sr-only" role="status">
            {count === null ? "" : `${plural(count, "sound")} shown`}
          </p>
          {failure ? (
            <div className="state" role="alert">
              <strong>{failure.title}</strong>
              <p>{failure.description}</p>
              <div className="state-actions">
                <Button onClick={() => query.refetch()} loading={query.isFetching}>
                  Try again
                </Button>
                {mode === "browse" ? null : (
                  <Button variant="quiet" onClick={clear}>
                    Back to library
                  </Button>
                )}
              </div>
            </div>
          ) : query.isPending ? (
            <ResultsSkeleton />
          ) : (
            <>
              {items.length ? (
                <ResultsList
                  items={items}
                  activeId={activeId}
                  player={player}
                  stale={query.isPlaceholderData}
                  onSimilar={similar}
                  onFocus={focusRow}
                />
              ) : settled ? (
                <EmptyState
                  state={state}
                  onReset={
                    state.categories.length
                      ? () => navigate({ ...state, categories: [] }, { replace: true })
                      : clear
                  }
                />
              ) : (
                <ResultsSkeleton />
              )}
              {query.hasNextPage && !query.isPlaceholderData ? (
                <div className="more">
                  {query.isFetchNextPageError ? (
                    <p className="problem" role="alert">
                      {describeError(query.error).title}
                    </p>
                  ) : null}
                  <Button onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>
                    Load more
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </main>
      </div>
      <Transport />
      <Toaster />
      <DropOverlay disabled={panel !== null} onDrop={drop} />
      <UploadsPanel
        open={panel === "uploads"}
        onClose={() => setPanel(null)}
        onSimilar={similar}
        uploads={uploads}
      />
      <ShortcutSheet open={panel === "help"} onClose={() => setPanel(null)} />
    </>
  );
}
