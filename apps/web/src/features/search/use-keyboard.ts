"use client";

import { type RefObject, useEffect, useEffectEvent } from "react";
import { isSounding } from "@/features/player/machine";
import { getPlayer } from "@/features/player/use-player";
import { type KeyAction, resolveKey, zoneOf } from "./keyboard";
import type { Result } from "./use-results";

export const rowElement = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`);

function moveCell(row: HTMLElement, step: number) {
  const cells = [row, ...row.querySelectorAll<HTMLElement>("button:not(.wave-hit), a")];
  const index = cells.indexOf(document.activeElement as HTMLElement);
  cells[Math.max(0, Math.min(cells.length - 1, index + step))]?.focus();
}

export function useKeyboard({
  items,
  activeId,
  searchRef,
  disabled,
  onSimilar,
  onClear,
  onHelp,
}: {
  items: Result[];
  activeId: string | undefined;
  searchRef: RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onSimilar: (sample: Result) => void;
  onClear: () => void;
  onHelp: () => void;
}) {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (disabled || event.defaultPrevented || event.isComposing) return;
    const zone = zoneOf(event.target);
    const action = resolveKey(event, zone);
    if (!action) return;

    const player = getPlayer();
    const row = (event.target as Element).closest?.("[data-row]");
    const rowId = row?.getAttribute("data-row") ?? activeId;
    const index = Math.max(
      0,
      items.findIndex((item) => item.id === rowId),
    );
    const item = items[index];

    const focusAt = (next: number) => {
      const target = items[Math.max(0, Math.min(items.length - 1, next))];
      if (!target) return;
      rowElement(target.id)?.focus();
      if (target.id !== item?.id && player.isAuditioning()) player.play(target);
    };

    const actions: Record<KeyAction, () => void> = {
      focusSearch: () => searchRef.current?.select(),
      help: onHelp,
      clear: onClear,
      next: () => focusAt(row ? index + 1 : index),
      previous: () => focusAt(row ? index - 1 : index),
      first: () => focusAt(0),
      last: () => focusAt(items.length - 1),
      cellNext: () => row instanceof HTMLElement && moveCell(row, 1),
      cellPrevious: () => row instanceof HTMLElement && moveCell(row, -1),
      toggle: () => {
        if (!row && isSounding(player.getSnapshot().status)) player.stop();
        else if (item) player.toggle(item);
      },
      similar: () => item && onSimilar(item),
      download: () =>
        item && rowElement(item.id)?.querySelector<HTMLElement>("[data-download]")?.click(),
    };
    event.preventDefault();
    if (!(event.repeat && (action === "toggle" || action === "similar" || action === "download")))
      actions[action]();
  });

  useEffect(() => {
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
}
