"use client";

import { Fragment, type RefObject, useEffect, useRef, useState } from "react";
import { Button, IconButton, Keycap, PianoKey } from "@/components/ui/button";
import { CloseIcon, FileIcon } from "@/components/ui/icons";
import { playPianoKey } from "@/features/player/piano";
import { ACCEPT_ATTRIBUTE } from "@/features/uploads/validate";
import { MAX_QUERY } from "./url-state";

const DEBOUNCE_MS = 300;
const EXAMPLES = ["dark punchy kick", "crisp clap with a tail", "tight closed hat", "warm low tom"];

export function SearchBar({
  inputRef,
  query,
  source,
  showExamples,
  busy,
  onSearch,
  onFile,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  source: string;
  showExamples: boolean;
  busy: boolean;
  onSearch: (query: string) => void;
  onFile: (file: File) => void;
}) {
  const [draft, setDraft] = useState(query);
  const current = `${source}:${query}`;
  const [synced, setSynced] = useState(current);
  const picker = useRef<HTMLInputElement>(null);

  if (current !== synced) {
    setSynced(current);
    if (query !== draft.trim()) setDraft(query);
  }

  useEffect(() => {
    if (draft.trim() === query) return;
    const timer = setTimeout(() => onSearch(draft), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, query, onSearch]);

  useEffect(() => inputRef.current?.focus(), [inputRef]);

  function run(value: string) {
    setDraft(value);
    onSearch(value);
  }

  return (
    <search className="search">
      <form
        className="search-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(draft);
        }}
      >
        <div className="search-field" data-busy={busy || undefined}>
          <input
            ref={inputRef}
            data-search-input
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            maxLength={MAX_QUERY}
            aria-label="Describe a sound"
            placeholder="Describe a sound…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setDraft("")}
          />
          {draft ? (
            <IconButton
              label="Clear search text"
              onClick={() => {
                run("");
                inputRef.current?.focus();
              }}
            >
              <CloseIcon />
            </IconButton>
          ) : (
            <Keycap>/</Keycap>
          )}
        </div>
        <Button
          className="search-file"
          data-tip="Search by sound"
          onClick={() => picker.current?.click()}
        >
          <FileIcon />
          <span>Search by sound</span>
        </Button>
        <input
          ref={picker}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile(file);
            event.target.value = "";
          }}
        />
      </form>
      {showExamples ? (
        <p className="examples">
          <span>Try</span>
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="example" onClick={() => run(example)}>
              {example}
            </button>
          ))}
        </p>
      ) : null}
    </search>
  );
}

const KEYS_WITHOUT_SHARP = new Set([2, 6]);

export function CategoryFilter<T extends string>({
  options,
  selected,
  sounding,
  onToggle,
  onReset,
}: {
  options: readonly T[];
  selected: readonly T[];
  sounding: string | undefined;
  onToggle: (option: T) => void;
  onReset: () => void;
}) {
  return (
    <fieldset className="filters">
      <legend className="sr-only">Categories</legend>
      <PianoKey
        pressed={!selected.length}
        onClick={() => {
          playPianoKey(0);
          onReset();
        }}
      >
        all
      </PianoKey>
      {options.map((option, index) => (
        <Fragment key={option}>
          {KEYS_WITHOUT_SHARP.has(index % 7) ? null : (
            <span className="piano-sharp" aria-hidden="true" />
          )}
          <PianoKey
            pressed={selected.includes(option)}
            sounding={option === sounding}
            onClick={() => {
              playPianoKey(index + 1);
              onToggle(option);
            }}
          >
            {option}
          </PianoKey>
        </Fragment>
      ))}
    </fieldset>
  );
}
