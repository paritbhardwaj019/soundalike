import { describe, expect, test } from "bun:test";
import { candidates, displayName, inferCategory } from "./catalog";
import { fillCategory } from "./select";

const zero = "http://creativecommons.org/publicdomain/zero/1.0/";

describe("catalog", () => {
  test("infers categories from file names", () => {
    const names = ["BD06.wav", "snr.5.wav", "Clap 1", "clhat.wav", "LowTom.aif", "Splash-8.wav"];
    expect(names.map(inferCategory)).toEqual(["kick", "snare", "clap", "hat", "tom", "cymbal"]);
    expect(inferCategory("Cowbell (cowbell_fff_1.wav)")).toBe("percussion");
    expect(inferCategory("ClosedhatROOMPhrase_003.wav")).toBe("hat");
    expect(inferCategory("custom what.wav")).toBe("other");
  });

  test("cleans display names", () => {
    expect(displayName("acoustic_closed_hihat1.wav", "hat")).toBe("Acoustic closed hihat1");
    expect(displayName("12.wav", "other")).toBe("Sound 12");
  });

  test("keeps only CC0 sounds that exist in the archive", () => {
    const sound = { name: "kick.wav", username: "a", license: zero };
    const found = candidates(
      {
        "1": sound,
        "2": { ...sound, license: "http://creativecommons.org/licenses/by/3.0/" },
        "3": sound,
      },
      new Set(["1", "2"]),
    );
    expect(found.map((candidate) => candidate.id)).toEqual(["1"]);
  });
});

describe("selection", () => {
  test("caps creators and replaces rejected sounds", async () => {
    const pool = Array.from({ length: 10 }, (_, index) => ({
      id: String(index),
      category: "kick" as const,
      name: "Kick",
      creator: index < 6 ? "a" : "b",
      license: zero,
    }));
    const tried: string[] = [];
    const totals = await fillCategory(
      pool,
      { target: 4, perCreator: 2, concurrency: 4 },
      async (candidate) => {
        tried.push(candidate.id);
        return candidate.id === "0" ? "rejected" : "stored";
      },
    );
    expect(totals).toEqual({ stored: 4, rejected: 1, failed: 0 });
    expect(tried).toEqual(["0", "1", "6", "7", "2"]);
  });
});
