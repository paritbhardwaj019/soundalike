import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { EMBEDDING_DIMENSIONS } from "@soundalike/contracts";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import {
  browseSamples,
  claimForProcessing,
  createDatabase,
  createUploads,
  deleteSamples,
  deleteUpload,
  findExpiredUploads,
  findVisibleSample,
  listReadyLibrarySourceIds,
  listUploads,
  markFailed,
  markReady,
  type NewSampleRow,
  samples,
  searchByEmbedding,
  searchSimilar,
  upsertLibrarySample,
} from "../src";

const url = new URL(
  process.env.TEST_DATABASE_URL ?? "postgres://soundalike:soundalike@127.0.0.1:5433/postgres",
);
url.pathname = "/soundalike_test";

const admin = new URL(url);
admin.pathname = "/postgres";
const server = postgres(admin.href, { max: 1 });
const existing = await server`select 1 from pg_database where datname = 'soundalike_test'`;
if (existing.length === 0) await server`create database soundalike_test`;
await server.end();

const { db, close } = createDatabase(url.href);

beforeAll(async () => {
  const migration = Bun.spawnSync(["bun", "src/migrate.ts"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: url.href },
  });
  if (!migration.success) throw new Error(migration.stderr.toString());
});

beforeEach(async () => {
  await db.execute(sql`truncate ${samples}`);
});

afterAll(close);

function vectorAt(degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, index) =>
    index === 0 ? Math.cos(radians) : index === 1 ? Math.sin(radians) : 0,
  );
}

const hour = 60 * 60 * 1000;

async function insert(degrees: number, overrides: Partial<NewSampleRow> = {}) {
  const [row] = await db
    .insert(samples)
    .values({
      name: `at ${degrees}`,
      status: "ready",
      fileKey: `test/${crypto.randomUUID()}.wav`,
      mimeType: "audio/wav",
      sizeBytes: 1,
      embedding: vectorAt(degrees),
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("insert returned nothing");
  return row;
}

function upload(owner: string, degrees: number, overrides: Partial<NewSampleRow> = {}) {
  return insert(degrees, {
    ownerId: owner,
    expiresAt: new Date(Date.now() + hour),
    ...overrides,
  });
}

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe("search", () => {
  test("orders by similarity, filters categories and omits the embedding", async () => {
    const far = await insert(80, { category: "kick" });
    const near = await insert(5, { category: "snare" });
    const middle = await insert(40, { category: "kick" });
    await insert(0, { status: "pending" });

    const all = await searchByEmbedding(db, { embedding: vectorAt(0), sessionId: null, limit: 10 });
    expect(ids(all)).toEqual([near.id, middle.id, far.id]);
    expect(all[0]?.similarity).toBeCloseTo(Math.cos((5 * Math.PI) / 180), 5);
    expect(all[0]).not.toHaveProperty("embedding");

    const kicks = await searchByEmbedding(db, {
      embedding: vectorAt(0),
      sessionId: null,
      categories: ["kick"],
      excludeId: middle.id,
      limit: 10,
    });
    expect(ids(kicks)).toEqual([far.id]);
  });

  test("similar excludes itself and hides what is not visible or ready", async () => {
    const source = await insert(0);
    const twin = await insert(0);
    const other = await insert(30);
    const mine = await upload("a", 10);
    const pending = await insert(0, { status: "pending" });

    const anonymous = await searchSimilar(db, { id: source.id, sessionId: null, limit: 10 });
    expect(ids(anonymous ?? [])).toEqual([twin.id, other.id]);
    expect(anonymous?.[0]?.similarity).toBeLessThanOrEqual(1);

    const own = await searchSimilar(db, { id: source.id, sessionId: "a", limit: 10 });
    expect(ids(own ?? [])).toEqual([twin.id, mine.id, other.id]);

    const none = await searchSimilar(db, {
      id: source.id,
      sessionId: null,
      categories: ["cymbal"],
      limit: 10,
    });
    expect(none).toEqual([]);
    expect(await searchSimilar(db, { id: mine.id, sessionId: "b", limit: 10 })).toBeNull();
    expect(await searchSimilar(db, { id: pending.id, sessionId: null, limit: 10 })).toBeNull();
  });
});

describe("privacy", () => {
  test("one visitor never sees or deletes another visitor's upload", async () => {
    const library = await insert(20);
    const theirs = await upload("a", 0);

    for (const sessionId of ["b", null]) {
      const found = await searchByEmbedding(db, { embedding: vectorAt(0), sessionId, limit: 10 });
      expect(ids(found)).toEqual([library.id]);
      expect(ids((await browseSamples(db, { sessionId, limit: 10 })).rows)).toEqual([library.id]);
      expect(await findVisibleSample(db, { id: theirs.id, sessionId })).toBeNull();
    }
    expect(await listUploads(db, "b")).toEqual([]);
    expect(await deleteUpload(db, { id: theirs.id, sessionId: "b" })).toBeNull();
    expect(await deleteUpload(db, { id: library.id, sessionId: "b" })).toBeNull();
    expect((await findVisibleSample(db, { id: theirs.id, sessionId: "a" }))?.id).toBe(theirs.id);
    expect((await deleteUpload(db, { id: theirs.id, sessionId: "a" }))?.id).toBe(theirs.id);
    expect(await findVisibleSample(db, { id: theirs.id, sessionId: "a" })).toBeNull();
  });

  test("lists own uploads newest first", async () => {
    const older = await upload("a", 0, { createdAt: new Date(Date.now() - hour) });
    const [newer] = await createUploads(db, [
      {
        ownerId: "a",
        name: "new",
        fileKey: "uploads/new.wav",
        mimeType: "audio/wav",
        sizeBytes: 1,
        expiresAt: new Date(Date.now() + hour),
      },
    ]);
    await insert(0);

    expect(ids(await listUploads(db, "a"))).toEqual([newer?.id ?? "", older.id]);
    expect(await createUploads(db, [])).toEqual([]);
  });
});

describe("browse", () => {
  test("pages through every ready sample exactly once", async () => {
    const created = [];
    for (let degrees = 0; degrees < 5; degrees += 1) created.push(await insert(degrees));
    await insert(9, { status: "pending" });

    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await browseSamples(db, { sessionId: null, cursor, limit: 2 });
      seen.push(...ids(page.rows));
      cursor = page.nextCursor ?? undefined;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toEqual(ids(created).sort());
    expect((await browseSamples(db, { sessionId: null, limit: 5 })).nextCursor).toBeNull();
  });
});

describe("processing", () => {
  test("claims pending and stuck rows but never finished ones", async () => {
    const row = await insert(0, { status: "pending", embedding: null });

    expect((await claimForProcessing(db, row.id))?.status).toBe("processing");
    expect((await claimForProcessing(db, row.id))?.status).toBe("processing");

    await markReady(db, row.id, { embedding: vectorAt(0), peaks: [0, 0.5, 1], durationMs: 250 });
    expect(await claimForProcessing(db, row.id)).toBeNull();
    await markFailed(db, row.id, "late failure");
    const ready = await findVisibleSample(db, { id: row.id, sessionId: null });
    expect(ready).toMatchObject({ status: "ready", durationMs: 250, peaks: [0, 0.5, 1] });

    const broken = await insert(0, { status: "pending", embedding: null });
    await markFailed(db, broken.id, "not decodable");
    expect(await claimForProcessing(db, broken.id)).toBeNull();
    expect(await claimForProcessing(db, crypto.randomUUID())).toBeNull();
  });
});

describe("expiry", () => {
  test("hides an expired upload from its owner before cleanup runs", async () => {
    const expired = await upload("a", 0, { expiresAt: new Date(Date.now() - hour) });
    const options = { id: expired.id, sessionId: "a" };

    expect(await findVisibleSample(db, options)).toBeNull();
    expect(await searchSimilar(db, { ...options, limit: 10 })).toBeNull();
    expect(await listUploads(db, "a")).toEqual([]);
    expect(
      await searchByEmbedding(db, { embedding: vectorAt(0), sessionId: "a", limit: 10 }),
    ).toEqual([]);
  });

  test("finds only expired uploads and deletes them", async () => {
    const expired = await upload("a", 0, { expiresAt: new Date(Date.now() - hour) });
    const live = await upload("a", 1);
    const library = await insert(2);

    const found = await findExpiredUploads(db, 10);
    expect(found).toEqual([{ id: expired.id, fileKey: expired.fileKey }]);

    await deleteSamples(db, ids(found));
    await deleteSamples(db, []);
    const left = await browseSamples(db, { sessionId: "a", limit: 10 });
    expect(ids(left.rows)).toEqual([live.id, library.id].sort());
  });
});

describe("library", () => {
  test("upserts by source id", async () => {
    const row = {
      name: "Kick",
      category: "kick" as const,
      fileKey: "library/1.wav",
      mimeType: "audio/wav",
      sizeBytes: 1,
      sourceId: "1",
      embedding: vectorAt(0),
    };
    await upsertLibrarySample(db, row);
    await upsertLibrarySample(db, { ...row, name: "Kick again" });

    const { rows } = await browseSamples(db, { sessionId: null, limit: 10 });
    expect(rows.map((sample) => sample.name)).toEqual(["Kick again"]);
    expect(await listReadyLibrarySourceIds(db)).toEqual(new Set(["1"]));
  });
});
