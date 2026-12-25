import {
  createExecutionContext,
  createMessageBatch,
  createScheduledController,
  getQueueResult,
} from "cloudflare:test";
import { samples } from "@soundalike/db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src";
import { ANALYSIS_FAILED, MAX_ATTEMPTS } from "../src/services/consume";
import { allRows, bindings, fakeEmbedder, reset, seed, storedKeys, withDb } from "./helpers";

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await reset();
});

const pending = () =>
  seed({
    status: "pending",
    embedding: null,
    ownerId: "owner",
    expiresAt: new Date(Date.now() + 60_000),
    fileKey: `uploads/${crypto.randomUUID()}.wav`,
  });

async function deliver(sampleId: unknown, attempts = 1) {
  const batch = createMessageBatch("soundalike-embed", [
    { id: "message", timestamp: new Date(), attempts, body: { sampleId: sampleId as string } },
  ]);
  const ctx = createExecutionContext();
  await worker.queue(batch, bindings);
  const result = await getQueueResult(batch, ctx);
  return {
    acked: result.explicitAcks.includes("message"),
    retried: result.retryMessages.length > 0,
  };
}

describe("queue consumer", () => {
  it("marks a sample ready once and ignores redelivery and missing rows", async () => {
    const embedder = fakeEmbedder();
    const id = await pending();
    expect(await deliver(id)).toEqual({ acked: true, retried: false });
    expect((await allRows())[0]).toMatchObject({ status: "ready", durationMs: 1200 });
    expect(await deliver(id)).toEqual({ acked: true, retried: false });
    expect(await deliver(crypto.randomUUID())).toEqual({ acked: true, retried: false });
    expect(await deliver("not-a-uuid")).toEqual({ acked: true, retried: false });
    expect(embedder).toHaveBeenCalledTimes(1);
  });

  it("fails undecodable audio without retrying", async () => {
    fakeEmbedder(422);
    const id = await pending();
    expect(await deliver(id)).toEqual({ acked: true, retried: false });
    expect((await allRows())[0]?.status).toBe("failed");
  });

  it("retries server errors and fails on the last attempt", async () => {
    fakeEmbedder(503);
    const id = await pending();
    expect(await deliver(id)).toEqual({ acked: false, retried: true });
    expect((await allRows())[0]?.status).toBe("processing");
    expect(await deliver(id, MAX_ATTEMPTS)).toEqual({ acked: false, retried: true });
    expect((await allRows())[0]?.status).toBe("failed");
  });

  it("retries network errors", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    expect(await deliver(await pending())).toEqual({ acked: false, retried: true });
  });
});

describe("cron cleanup", () => {
  it("removes only expired uploads and their objects", async () => {
    await seed({
      ownerId: "owner",
      expiresAt: new Date(Date.now() - 1000),
      fileKey: "uploads/old.wav",
    });
    await seed({
      ownerId: "owner",
      expiresAt: new Date(Date.now() + 60_000),
      fileKey: "uploads/new.wav",
    });
    await seed({ fileKey: "library/kept.wav" });
    await worker.scheduled(createScheduledController(), bindings);
    expect(await storedKeys()).toEqual(["library/kept.wav", "uploads/new.wav"]);
    expect(await allRows()).toHaveLength(2);
  });

  it("fails uploads that stalled and leaves recent ones alone", async () => {
    const recent = await pending();
    const stalled = await pending();
    await withDb((db) =>
      db
        .update(samples)
        .set({ createdAt: new Date(Date.now() - 31 * 60_000) })
        .where(eq(samples.id, stalled)),
    );
    await worker.scheduled(createScheduledController(), bindings);
    const rows = new Map((await allRows()).map((row) => [row.id, row]));
    expect(rows.get(recent)?.status).toBe("pending");
    expect(rows.get(stalled)).toMatchObject({ status: "failed", failureReason: ANALYSIS_FAILED });
  });
});
