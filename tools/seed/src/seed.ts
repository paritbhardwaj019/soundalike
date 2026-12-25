import { execFile } from "node:child_process";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import type { R2Bucket } from "@cloudflare/workers-types";
import { CATEGORIES, embedAudioResponseSchema } from "@soundalike/contracts";
import { createDatabase, listReadyLibrarySourceIds, upsertLibrarySample } from "@soundalike/db";
import { getPlatformProxy } from "wrangler";
import { z } from "zod";
import { ensureArchive } from "./archive";
import { type Candidate, candidates, licensesSchema } from "./catalog";
import { fillCategory, type Outcome } from "./select";

const LIMITS = { target: 30, perCreator: 6, concurrency: 4 };

const fromRoot = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const run = promisify(execFile);

const { values: flags } = parseArgs({
  options: {
    force: { type: "boolean", default: false },
    remote: { type: "boolean", default: false },
    state: { type: "string", default: fromRoot("apps/api/.wrangler/state/v3") },
  },
});
const env = z
  .object({
    DATABASE_URL: z.url(),
    EMBEDDER_URL: z.url(),
    EMBEDDER_SECRET: z.string().min(1),
  })
  .parse(process.env);

const archive = await ensureArchive(fromRoot("data/downloads"));
const zip = archive.zip;
const licenses = licensesSchema.parse(await Bun.file(archive.licenses).json());
const listing = await run("unzip", ["-Z1", zip], { maxBuffer: 16 * 1024 * 1024 });
const entries = new Map(
  listing.stdout
    .split("\n")
    .filter((entry) => entry.endsWith(".wav"))
    .map((entry) => [basename(entry, ".wav"), entry]),
);
const pool = candidates(licenses, new Set(entries.keys()));

const health = await fetch(new URL("/health", env.EMBEDDER_URL));
if (!health.ok) throw new Error(`Embedder is not ready: ${health.status}`);

const platform = await getPlatformProxy<{ AUDIO: R2Bucket }>({
  configPath: fileURLToPath(
    new URL(flags.remote ? "../wrangler.remote.jsonc" : "../wrangler.jsonc", import.meta.url),
  ),
  persist: { path: flags.state },
  remoteBindings: flags.remote,
});
const bucket = platform.env.AUDIO;
const { db, close } = createDatabase(env.DATABASE_URL);

async function seed(candidate: Candidate): Promise<Outcome> {
  const entry = entries.get(candidate.id);
  if (!entry) throw new Error(`Missing zip entry for ${candidate.id}`);
  const key = `library/${candidate.id}.wav`;
  if (!flags.force && ready.has(candidate.id) && (await bucket.head(key))) return "stored";

  const { stdout: audio } = await run("unzip", ["-p", zip, entry], {
    encoding: "buffer",
    maxBuffer: 32 * 1024 * 1024,
  });
  const response = await fetch(new URL("/embed/audio", env.EMBEDDER_URL), {
    method: "POST",
    headers: { authorization: `Bearer ${env.EMBEDDER_SECRET}` },
    body: new Uint8Array(audio),
    signal: AbortSignal.timeout(120_000),
  });
  if (response.status === 422 || response.status === 413) {
    console.warn(`skipped ${candidate.id} (${candidate.name}): ${await response.text()}`);
    return "rejected";
  }
  if (!response.ok) throw new Error(`Embedder ${response.status}: ${await response.text()}`);
  const { embedding, peaks, durationMs } = embedAudioResponseSchema.parse(await response.json());

  await bucket.put(key, new Uint8Array(audio), { httpMetadata: { contentType: "audio/wav" } });
  await upsertLibrarySample(db, {
    name: candidate.name,
    category: candidate.category,
    fileKey: key,
    mimeType: "audio/wav",
    sizeBytes: audio.byteLength,
    durationMs,
    peaks,
    embedding,
    creator: candidate.creator,
    license: candidate.license,
    sourceUrl: `https://freesound.org/s/${candidate.id}/`,
    sourceId: candidate.id,
  });
  console.log(`${candidate.category} ${candidate.id} ${candidate.name}`);
  return "stored";
}

let ready = new Set<string>();
let failed = 0;
try {
  ready = await listReadyLibrarySourceIds(db);
  for (const category of CATEGORIES) {
    const totals = await fillCategory(
      pool.filter((candidate) => candidate.category === category),
      LIMITS,
      (candidate) =>
        seed(candidate).catch((error: unknown) => {
          console.error(`failed ${candidate.id} (${candidate.name})`, error);
          return "failed" as const;
        }),
    );
    failed += totals.failed;
    console.log(
      `== ${category}: ${totals.stored}/${LIMITS.target} stored, ${totals.rejected} skipped, ${totals.failed} failed`,
    );
  }
} finally {
  await close();
  await platform.dispose();
}
if (failed > 0) {
  console.error(`${failed} sounds failed. Run again to resume.`);
  process.exit(1);
}
