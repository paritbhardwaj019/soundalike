import type { Sample } from "@soundalike/contracts";
import { INITIAL_PLAYER, type PlayerEvent, type PlayerState, playerReducer } from "./machine";

export type Track = Pick<Sample, "id" | "name" | "audioUrl" | "durationMs" | "peaks"> &
  Partial<Pick<Sample, "category">>;

export type AudioLike = Pick<
  HTMLAudioElement,
  "play" | "pause" | "currentTime" | "duration" | "volume" | "addEventListener"
> & { src: string };

export type PlayerSnapshot = PlayerState & { track: Track | null; volume: number };

const CACHE_SIZE = 8;
const VOLUME_KEY = "soundalike.volume";
export const DEFAULT_VOLUME = 0.8;

export const SERVER_SNAPSHOT: PlayerSnapshot = {
  ...INITIAL_PLAYER,
  track: null,
  volume: DEFAULT_VOLUME,
};

type Options = {
  createAudio: (url: string) => AudioLike;
  storage?: Pick<Storage, "getItem" | "setItem">;
  schedule?: (callback: () => void) => void;
};

export function createPlayer({ createAudio, storage, schedule }: Options) {
  const stored = Number.parseFloat(storage?.getItem(VOLUME_KEY) ?? "");
  let snapshot: PlayerSnapshot = {
    ...SERVER_SNAPSHOT,
    volume: stored >= 0 && stored <= 1 ? stored : DEFAULT_VOLUME,
  };
  let progress = 0;
  let generation = 0;
  let ticking = false;
  let auditioning = false;
  const cache = new Map<string, AudioLike>();
  const listeners = new Set<() => void>();
  const progressListeners = new Set<() => void>();

  const currentAudio = () => (snapshot.track ? cache.get(snapshot.track.audioUrl) : undefined);

  function setProgress(value: number) {
    progress = value;
    for (const listener of progressListeners) listener();
  }

  function dispatch(event: PlayerEvent) {
    const next = playerReducer(snapshot, event);
    if (next === snapshot) return;
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
    if (snapshot.status === "playing") tick();
  }

  function fraction(audio: AudioLike) {
    const seconds = Number.isFinite(audio.duration)
      ? audio.duration
      : (snapshot.track?.durationMs ?? 0) / 1000;
    return seconds > 0 ? Math.min(1, audio.currentTime / seconds) : 0;
  }

  function tick() {
    if (ticking || !schedule) return;
    ticking = true;
    schedule(() => {
      ticking = false;
      const audio = currentAudio();
      if (snapshot.status !== "playing" || !audio) return;
      setProgress(fraction(audio));
      tick();
    });
  }

  function load(url: string) {
    const cached = cache.get(url);
    if (cached) {
      cache.delete(url);
      cache.set(url, cached);
      return cached;
    }
    const audio = createAudio(url);
    const isCurrent = () => snapshot.track?.audioUrl === url && cache.get(url) === audio;
    const relay = (type: "playing" | "ended" | "failed") => () => {
      const relevant = isCurrent();
      if (type === "failed" && cache.get(url) === audio) cache.delete(url);
      if (!relevant || !snapshot.id) return;
      if (type === "ended") setProgress(0);
      dispatch({ type, id: snapshot.id });
    };
    audio.addEventListener("playing", relay("playing"));
    audio.addEventListener("ended", relay("ended"));
    audio.addEventListener("error", relay("failed"));
    cache.set(url, audio);
    for (const [key, old] of cache) {
      if (cache.size <= CACHE_SIZE) break;
      if (key === snapshot.track?.audioUrl) continue;
      old.src = "";
      cache.delete(key);
    }
    return audio;
  }

  function halt() {
    const audio = currentAudio();
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
  }

  function play(track: Track, at = 0) {
    halt();
    const run = ++generation;
    auditioning = true;
    snapshot = { ...snapshot, track };
    const audio = load(track.audioUrl);
    audio.volume = snapshot.volume;
    audio.currentTime = at * ((track.durationMs ?? 0) / 1000);
    setProgress(at);
    dispatch({ type: "play", id: track.id });
    audio.play().then(
      () => {
        if (run === generation) dispatch({ type: "playing", id: track.id });
      },
      (error: unknown) => {
        if (run !== generation || (error instanceof Error && error.name === "AbortError")) return;
        cache.delete(track.audioUrl);
        dispatch({ type: "failed", id: track.id });
      },
    );
  }

  function stop() {
    generation += 1;
    auditioning = false;
    halt();
    setProgress(0);
    dispatch({ type: "stop" });
  }

  return {
    play,
    stop,
    toggle(track: Track) {
      const sounding = snapshot.status === "loading" || snapshot.status === "playing";
      if (snapshot.id === track.id && sounding) stop();
      else play(track);
    },
    preload(tracks: Track[]) {
      for (const track of tracks) load(track.audioUrl);
    },
    setVolume(volume: number) {
      snapshot = { ...snapshot, volume };
      const audio = currentAudio();
      if (audio) audio.volume = volume;
      storage?.setItem(VOLUME_KEY, String(volume));
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeProgress(listener: () => void) {
      progressListeners.add(listener);
      return () => {
        progressListeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    getProgress: () => progress,
    isAuditioning: () => auditioning,
  };
}

export type Player = ReturnType<typeof createPlayer>;
