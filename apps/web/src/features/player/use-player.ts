"use client";

import { useSyncExternalStore } from "react";
import { createPlayer, type Player, SERVER_SNAPSHOT } from "./engine";

let instance: Player | undefined;

export function getPlayer() {
  instance ??= createPlayer({
    createAudio: (url) => {
      const audio = new Audio();
      audio.preload = "auto";
      audio.src = url;
      return audio;
    },
    storage: typeof window === "undefined" ? undefined : window.localStorage,
    schedule:
      typeof window === "undefined"
        ? undefined
        : (callback) => window.requestAnimationFrame(callback),
  });
  return instance;
}

const subscribe = (listener: () => void) => getPlayer().subscribe(listener);
const subscribeProgress = (listener: () => void) => getPlayer().subscribeProgress(listener);

export function usePlayer() {
  return useSyncExternalStore(
    subscribe,
    () => getPlayer().getSnapshot(),
    () => SERVER_SNAPSHOT,
  );
}

export function useProgress(id: string) {
  return useSyncExternalStore(
    subscribeProgress,
    () => (getPlayer().getSnapshot().id === id ? getPlayer().getProgress() : 0),
    () => 0,
  );
}
