import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, PEAK_COUNT } from "@soundalike/contracts";
import { createDatabase, type Database, type NewSampleRow, samples } from "@soundalike/db";
import { sql } from "drizzle-orm";
import { vi } from "vitest";
import worker from "../src";
import type { Bindings } from "../src/lib/env";

export const bindings = env as unknown as Bindings;
export const ORIGIN = "https://api.test";

export async function withDb<T>(run: (db: Database) => Promise<T>): Promise<T> {
  const { db, close } = createDatabase(bindings.HYPERDRIVE.connectionString, { max: 1 });
  try {
    return await run(db);
  } finally {
    await close();
  }
}

export const allRows = () => withDb((db) => db.select().from(samples));

export async function reset() {
  await withDb(async (db) => {
    const [row] = await db.execute<{ name: string }>(sql`select current_database() as name`);
    if (row?.name !== "soundalike_api_test") throw new Error("Refusing to truncate this database");
    await db.execute(sql`truncate samples`);
  });
  const { objects } = await bindings.AUDIO.list();
  if (objects.length > 0) await bindings.AUDIO.delete(objects.map((object) => object.key));
}

export const storedKeys = async () =>
  (await bindings.AUDIO.list()).objects.map((object) => object.key);

export const unit = (index: number) =>
  Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === index ? 1 : 0));

export async function seed(row: Partial<NewSampleRow> = {}) {
  const id = crypto.randomUUID();
  const fileKey = row.fileKey ?? `library/${id}.wav`;
  await bindings.AUDIO.put(fileKey, "0123456789");
  await withDb((db) =>
    db.insert(samples).values({
      id,
      name: "Seed",
      status: "ready",
      mimeType: "audio/wav",
      sizeBytes: 10,
      embedding: unit(0),
      ...row,
      fileKey,
    }),
  );
  return id;
}

export function fakeEmbedder(status = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (status !== 200) return new Response("nope", { status });
    const embedded = { embedding: unit(0), model: EMBEDDING_MODEL };
    return Response.json(
      String(input).endsWith("/embed/audio")
        ? { ...embedded, durationMs: 1200, peaks: Array(PEAK_COUNT).fill(0.5) }
        : embedded,
    );
  });
}

export const fakeQueue = () =>
  vi
    .spyOn(bindings.EMBED_QUEUE, "sendBatch")
    .mockResolvedValue(undefined as unknown as Awaited<ReturnType<Queue["sendBatch"]>>);

let clients = 0;

export async function request(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("cf-connecting-ip")) headers.set("cf-connecting-ip", `client-${++clients}`);
  if (!headers.has("sec-fetch-site")) headers.set("sec-fetch-site", "same-origin");
  if (init.cookie) headers.set("cookie", init.cookie);
  const ctx = createExecutionContext();
  const incoming = new Request(`${ORIGIN}${path}`, { ...init, headers });
  const response = await worker.fetch(
    incoming as Parameters<typeof worker.fetch>[0],
    bindings,
    ctx,
  );
  const body = await response.arrayBuffer();
  await waitOnExecutionContext(ctx);
  return new Response(response.status === 204 || response.status === 304 ? null : body, response);
}

export function wav(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WAVEfmt "), 8);
  return bytes;
}

export function form(field: string, ...files: [name: string, bytes: Uint8Array][]) {
  const data = new FormData();
  for (const [name, bytes] of files) data.append(field, new File([bytes], name));
  return data;
}

export async function upload(cookie?: string, name = "kick.wav") {
  const response = await request("/v1/uploads", {
    method: "POST",
    body: form("files", [name, wav()]),
    cookie,
  });
  const setCookie = response.headers.get("set-cookie") ?? "";
  const { samples: created } = (await response.json()) as { samples?: { id: string }[] };
  return { response, setCookie, cookie: setCookie.split(";")[0] ?? "", id: created?.[0]?.id ?? "" };
}
