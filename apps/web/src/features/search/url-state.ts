import { CATEGORIES, type Category, categorySchema } from "@soundalike/contracts";

export type TrailStep = { id: string; name: string };

export type SearchState = {
  query: string;
  categories: Category[];
  trail: TrailStep[];
  file: string | null;
};

export type SearchMode = "browse" | "text" | "similar" | "audio";

export const MAX_TRAIL = 6;
export const MAX_QUERY = 200;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const EMPTY_STATE: SearchState = { query: "", categories: [], trail: [], file: null };

function parseStep(value: string): TrailStep | null {
  const id = value.slice(0, 36);
  if (!UUID.test(id)) return null;
  return { id, name: value.slice(37) || "Untitled sound" };
}

export function parseState(
  params: URLSearchParams,
  hasFile: (token: string) => boolean,
): SearchState {
  const wanted = (params.get("c") ?? "").split(",").map((c) => categorySchema.safeParse(c).data);
  const file = params.get("file");
  return {
    query: (params.get("q") ?? "").slice(0, MAX_QUERY),
    categories: CATEGORIES.filter((category) => wanted.includes(category)),
    trail: params
      .getAll("like")
      .map(parseStep)
      .filter((step) => step !== null)
      .slice(-MAX_TRAIL),
    file: file && hasFile(file) ? file : null,
  };
}

export function serializeState(state: SearchState) {
  const params = new URLSearchParams();
  if (state.query) params.set("q", state.query);
  if (state.file) params.set("file", state.file);
  for (const step of state.trail) params.append("like", `${step.id}.${step.name}`);
  if (state.categories.length) params.set("c", state.categories.join(","));
  const search = params.toString();
  return search ? `?${search}` : "";
}

export function modeOf(state: SearchState): SearchMode {
  if (state.trail.length) return "similar";
  if (state.file) return "audio";
  return state.query.trim() ? "text" : "browse";
}

export function withQuery(state: SearchState, query: string): SearchState {
  return { ...state, query: query.trim().slice(0, MAX_QUERY), trail: [], file: null };
}

export function withSimilar(state: SearchState, step: TrailStep): SearchState {
  const earlier = state.trail.findIndex((item) => item.id === step.id);
  const trail =
    earlier === -1
      ? [...state.trail, { id: step.id, name: step.name }]
      : state.trail.slice(0, earlier + 1);
  return { ...state, query: "", file: null, trail: trail.slice(-MAX_TRAIL) };
}

export function withFile(state: SearchState, file: string): SearchState {
  return { ...state, query: "", trail: [], file };
}

export function toggleCategory(state: SearchState, category: Category): SearchState {
  const selected = new Set(state.categories);
  if (!selected.delete(category)) selected.add(category);
  return { ...state, categories: CATEGORIES.filter((item) => selected.has(item)) };
}
