import { describe, expect, it } from "vitest";
import {
  EMPTY_STATE,
  MAX_TRAIL,
  modeOf,
  parseState,
  serializeState,
  toggleCategory,
  withQuery,
  withSimilar,
} from "./url-state";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const parse = (search: string, files: string[] = []) =>
  parseState(new URLSearchParams(search), (token) => files.includes(token));

describe("url state", () => {
  it("round-trips query, categories and trail, including names with dots and ampersands", () => {
    const state = {
      ...EMPTY_STATE,
      categories: ["kick", "snare"] as const,
      trail: [{ id: uuid(1), name: "a.b & c=d.wav" }],
    };
    const restored = parse(serializeState({ ...state, categories: [...state.categories] }));
    expect(restored).toEqual(state);
    expect(modeOf(restored)).toBe("similar");
  });

  it("drops junk from a hand-edited link", () => {
    const state = parse(`?q=${"x".repeat(300)}&c=kick,banana&like=nope&file=gone`);
    expect(state.query).toHaveLength(200);
    expect(state.categories).toEqual(["kick"]);
    expect(state.trail).toEqual([]);
    expect(state.file).toBeNull();
    expect(parse("?file=abc", ["abc"]).file).toBe("abc");
  });

  it("caps the trail and truncates when stepping back", () => {
    let state = EMPTY_STATE;
    for (let n = 1; n <= MAX_TRAIL + 2; n += 1)
      state = withSimilar(state, { id: uuid(n), name: `${n}` });
    expect(state.trail.map((step) => step.name)).toEqual(["3", "4", "5", "6", "7", "8"]);
    expect(withSimilar(state, { id: uuid(5), name: "5" }).trail).toHaveLength(3);
  });

  it("starts a fresh search from a new query and keeps filters", () => {
    const filtered = toggleCategory(toggleCategory(EMPTY_STATE, "snare"), "kick");
    const next = withQuery(withSimilar(filtered, { id: uuid(1), name: "one" }), "  boom ");
    expect(next).toEqual({ query: "boom", categories: ["kick", "snare"], trail: [], file: null });
    expect(modeOf(withQuery(next, "   "))).toBe("browse");
  });
});
