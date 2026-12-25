export type KeyZone = "search" | "field" | "control" | "row" | "rowControl" | "page";

export type KeyAction =
  | "focusSearch"
  | "help"
  | "clear"
  | "next"
  | "previous"
  | "first"
  | "last"
  | "cellNext"
  | "cellPrevious"
  | "toggle"
  | "similar"
  | "download";

type KeyPress = { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean };

const ROW_KEYS: Record<string, KeyAction> = {
  ArrowRight: "cellNext",
  ArrowLeft: "cellPrevious",
  Home: "first",
  End: "last",
};

export function resolveKey(press: KeyPress, zone: KeyZone): KeyAction | null {
  const { key, metaKey, ctrlKey, altKey } = press;
  if (metaKey || ctrlKey || altKey || zone === "field") return null;
  if (key === "Escape") return "clear";
  if (zone === "search") return key === "ArrowDown" ? "next" : null;
  if (key === "/") return "focusSearch";
  if (key === "?") return "help";
  if (key.toLowerCase() === "s") return "similar";
  if (key.toLowerCase() === "d") return "download";
  if (zone === "control") return null;
  if (key === "ArrowDown") return "next";
  if (key === "ArrowUp") return "previous";
  if (zone !== "rowControl" && key === " ") return "toggle";
  if (zone === "row" && key === "Enter") return "toggle";
  if (zone === "page") return null;
  return ROW_KEYS[key] ?? null;
}

export function zoneOf(target: EventTarget | null): KeyZone {
  if (!(target instanceof HTMLElement)) return "page";
  if (target.matches("[data-search-input]")) return "search";
  if (target.matches("input:not([type=file]), textarea, select, [contenteditable=true]"))
    return "field";
  if (target.matches("[data-row]")) return "row";
  if (target.matches("a, button, summary, input"))
    return target.closest("[data-row]") ? "rowControl" : "control";
  return "page";
}
