export type PlayerStatus = "idle" | "loading" | "playing" | "error";

export type PlayerState = { id: string | null; status: PlayerStatus };

export type PlayerEvent =
  | { type: "play"; id: string }
  | { type: "playing"; id: string }
  | { type: "ended"; id: string }
  | { type: "failed"; id: string }
  | { type: "stop" };

export const INITIAL_PLAYER: PlayerState = { id: null, status: "idle" };

export function playerReducer(state: PlayerState, event: PlayerEvent): PlayerState {
  if (event.type === "play") return { id: event.id, status: "loading" };
  if (event.type === "stop") return { id: state.id, status: "idle" };
  if (event.id !== state.id) return state;
  if (event.type === "failed") return { id: state.id, status: "error" };
  if (event.type === "ended") return { id: state.id, status: "idle" };
  return state.status === "loading" ? { id: state.id, status: "playing" } : state;
}

export function isSounding(status: PlayerStatus) {
  return status === "loading" || status === "playing";
}
