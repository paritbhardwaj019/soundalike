import { createHash } from "node:crypto";
import type { Category } from "@soundalike/contracts";
import { z } from "zod";

const CC0 = /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/$/;
const MAX_NAME_LENGTH = 80;

export const licensesSchema = z.record(
  z.string().regex(/^\d+$/),
  z.object({ name: z.string(), username: z.string(), license: z.string() }),
);

const CATEGORY_PATTERNS: [Category, RegExp][] = [
  ["clap", /clap|\bclp\b/],
  ["hat", /\b(hats?|hihats?|clhat|ophat|hh|chh|ohh)\b|hi ?hat|(closed|open) ?hat/],
  ["snare", /snare|\b(snr|sn|sd|rim|rimshot)\b/],
  ["kick", /kick|bass ?drum|\b(kik|kck|bd)\b/],
  ["tom", /\b(toms?|floortom|lowtom|hitom)\b/],
  ["cymbal", /cymbal|\b(cym|crash|ride|splash|china|gong)\b/],
  [
    "percussion",
    /perc|conga|bongo|cowbell|tambourine|shaker|wood ?block|djembe|cajon|jembay|timbale|maraca|guiro|cabasa|agogo|darbuka|tabla|\b(claves?|triangle|block|knock|tick)\b/,
  ],
];

export function inferCategory(fileName: string): Category {
  const words = fileName
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ");
  return CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(words))?.[0] ?? "other";
}

export function displayName(fileName: string, category: Category): string {
  const cleaned = fileName
    .replace(/\.(wav|aiff?|flac|mp3|ogg)\b/gi, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.\-#]+|[\s.\-#]+$/g, "");
  const label = category === "other" ? "sound" : category;
  const named = /[a-z]{2}/i.test(cleaned) ? cleaned : `${label} ${cleaned}`.trim();
  return `${named.charAt(0).toUpperCase()}${named.slice(1)}`.slice(0, MAX_NAME_LENGTH).trim();
}

const spread = (id: string) => createHash("sha256").update(id).digest("hex");

export function candidates(licenses: z.infer<typeof licensesSchema>, available: Set<string>) {
  return Object.entries(licenses)
    .filter(([id, sound]) => CC0.test(sound.license) && available.has(id))
    .sort(([a], [b]) => spread(a).localeCompare(spread(b)))
    .map(([id, sound]) => {
      const category = inferCategory(sound.name);
      return {
        id,
        category,
        name: displayName(sound.name, category),
        creator: sound.username,
        license: sound.license,
      };
    });
}

export type Candidate = ReturnType<typeof candidates>[number];
