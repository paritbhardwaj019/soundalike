import { describe, expect, it } from "vitest";
import { type AudioLike, createPlayer, type Track } from "./engine";
import { INITIAL_PLAYER, playerReducer } from "./machine";

describe("player state machine", () => {
  it("moves through load, play and end", () => {
    const loading = playerReducer(INITIAL_PLAYER, { type: "play", id: "a" });
    const playing = playerReducer(loading, { type: "playing", id: "a" });
    expect(playing).toEqual({ id: "a", status: "playing" });
    expect(playerReducer(playing, { type: "ended", id: "a" }).status).toBe("idle");
  });

  it("ignores events from a sound that is no longer current", () => {
    const state = playerReducer(INITIAL_PLAYER, { type: "play", id: "b" });
    for (const type of ["playing", "ended", "failed"] as const)
      expect(playerReducer(state, { type, id: "a" })).toBe(state);
  });

  it("does not resurrect a stopped sound", () => {
    const stopped = playerReducer({ id: "a", status: "loading" }, { type: "stop" });
    expect(playerReducer(stopped, { type: "playing", id: "a" }).status).toBe("idle");
  });
});

type Fake = AudioLike & {
  playing: boolean;
  emit: (type: string) => void;
  settle: (error?: Error) => void;
};

function setup() {
  const audios = new Map<string, Fake>();
  const player = createPlayer({
    createAudio: (url) => {
      const handlers = new Map<string, () => void>();
      const audio: Fake = {
        src: url,
        currentTime: 0,
        duration: 1,
        volume: 1,
        playing: false,
        settle: () => {},
        addEventListener: (type: string, handler: unknown) => {
          handlers.set(type, handler as () => void);
        },
        emit: (type) => handlers.get(type)?.(),
        play: () => {
          audio.playing = true;
          return new Promise<void>((resolve, reject) => {
            audio.settle = (error) => (error ? reject(error) : resolve());
          });
        },
        pause: () => {
          audio.playing = false;
        },
      };
      audios.set(url, audio);
      return audio;
    },
  });
  return { player, audios };
}

const track = (id: string): Track => ({
  id,
  name: id,
  category: "kick",
  audioUrl: `/${id}`,
  durationMs: 1000,
  peaks: [],
});

describe("player engine", () => {
  it("keeps one sound playing through rapid switching and ignores late failures", async () => {
    const { player, audios } = setup();
    player.play(track("a"));
    player.play(track("b"));
    audios.get("/a")?.settle(new Error("late"));
    audios.get("/b")?.settle();
    await Promise.resolve();
    expect([...audios.values()].filter((audio) => audio.playing)).toHaveLength(1);
    expect(player.getSnapshot()).toMatchObject({ id: "b", status: "playing" });
  });

  it("stays in audition mode after a one-shot ends, until stopped", async () => {
    const { player, audios } = setup();
    player.play(track("a"));
    audios.get("/a")?.settle();
    await Promise.resolve();
    expect(player.isAuditioning()).toBe(true);
    player.stop();
    expect(player.isAuditioning()).toBe(false);
  });

  it("returns to idle when the audio ends", async () => {
    const { player, audios } = setup();
    player.play(track("a"));
    audios.get("/a")?.settle();
    await Promise.resolve();
    audios.get("/a")?.emit("ended");
    expect(player.getSnapshot()).toMatchObject({ id: "a", status: "idle" });
  });

  it("loads a sound again after its preload failed", async () => {
    const { player, audios } = setup();
    player.preload([track("a")]);
    const broken = audios.get("/a");
    broken?.emit("error");
    expect(player.getSnapshot().status).toBe("idle");
    player.play(track("a"));
    expect(audios.get("/a")).not.toBe(broken);
  });

  it("toggles off and reports a real failure", async () => {
    const { player, audios } = setup();
    player.toggle(track("a"));
    player.toggle(track("a"));
    expect(player.getSnapshot().status).toBe("idle");
    player.play(track("c"));
    audios.get("/c")?.settle(new Error("decode"));
    await new Promise((resolve) => setTimeout(resolve));
    expect(player.getSnapshot().status).toBe("error");
  });
});
