import { type Category, MAX_STORED_UPLOAD_BYTES, MAX_UPLOAD_FILES } from "@soundalike/contracts";
import {
  type AnyColumn,
  and,
  asc,
  cosineDistance,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "./client";
import { type NewSampleRow, samples } from "./schema";

const { embedding: _, ...columns } = getTableColumns(samples);

export type UploadRow = Omit<NewSampleRow, "ownerId" | "expiresAt"> & { expiresAt: Date };

type OwnershipColumns = { ownerId: AnyColumn; expiresAt: AnyColumn };

function ownedBy(sessionId: string, table: OwnershipColumns = samples) {
  return and(eq(table.ownerId, sessionId), gt(table.expiresAt, sql`now()`));
}

function visibleTo(sessionId: string | null, table: OwnershipColumns = samples) {
  return sessionId === null
    ? isNull(table.ownerId)
    : or(isNull(table.ownerId), ownedBy(sessionId, table));
}

function inCategories(categories?: Category[]) {
  return categories?.length ? inArray(samples.category, categories) : undefined;
}

function similarityFrom(distance: SQL) {
  return sql<number>`greatest(-1, least(1, 1 - (${distance})))`.mapWith(Number);
}

export function searchByEmbedding(
  db: Database,
  options: {
    embedding: number[];
    sessionId: string | null;
    categories?: Category[];
    limit: number;
    excludeId?: string;
  },
) {
  const { embedding, sessionId, categories, limit, excludeId } = options;
  const distance = cosineDistance(samples.embedding, embedding);
  return db
    .select({ ...columns, similarity: similarityFrom(distance) })
    .from(samples)
    .where(
      and(
        eq(samples.status, "ready"),
        visibleTo(sessionId),
        inCategories(categories),
        excludeId ? ne(samples.id, excludeId) : undefined,
      ),
    )
    .orderBy(asc(distance), asc(samples.id))
    .limit(limit);
}

export async function searchSimilar(
  db: Database,
  options: { id: string; sessionId: string | null; categories?: Category[]; limit: number },
) {
  const { id, sessionId, categories, limit } = options;
  const source = alias(samples, "source");
  const isSource = and(eq(source.id, id), eq(source.status, "ready"), visibleTo(sessionId, source));
  const [found] = await db.select({ id: source.id }).from(source).where(isSource);
  if (!found) return null;

  const distance = sql`${samples.embedding} <=> ${source.embedding}`;
  return db
    .select({ ...columns, similarity: similarityFrom(distance) })
    .from(samples)
    .innerJoin(source, isSource)
    .where(
      and(
        eq(samples.status, "ready"),
        visibleTo(sessionId),
        inCategories(categories),
        ne(samples.id, id),
      ),
    )
    .orderBy(asc(distance), asc(samples.id))
    .limit(limit);
}

export async function browseSamples(
  db: Database,
  options: { sessionId: string | null; categories?: Category[]; cursor?: string; limit: number },
) {
  const { sessionId, categories, cursor, limit } = options;
  const found = await db
    .select(columns)
    .from(samples)
    .where(
      and(
        eq(samples.status, "ready"),
        visibleTo(sessionId),
        inCategories(categories),
        cursor ? gt(samples.id, cursor) : undefined,
      ),
    )
    .orderBy(asc(samples.id))
    .limit(limit + 1);
  const rows = found.slice(0, limit);
  return { rows, nextCursor: found.length > limit ? (rows.at(-1)?.id ?? null) : null };
}

export async function findVisibleSample(
  db: Database,
  { id, sessionId }: { id: string; sessionId: string | null },
) {
  const [row] = await db
    .select(columns)
    .from(samples)
    .where(and(eq(samples.id, id), visibleTo(sessionId)));
  return row ?? null;
}

export function listUploads(db: Database, sessionId: string) {
  return db
    .select(columns)
    .from(samples)
    .where(ownedBy(sessionId))
    .orderBy(desc(samples.createdAt), asc(samples.id));
}

export async function uploadRoom(db: Pick<Database, "select">, sessionId: string) {
  const [usage] = await db
    .select({
      kept: sql<number>`count(*) filter (where ${and(
        ownedBy(sessionId),
        ne(samples.status, "failed"),
      )})`.mapWith(Number),
      bytes: sql<number>`coalesce(sum(${samples.sizeBytes}), 0)`.mapWith(Number),
    })
    .from(samples)
    .where(isNotNull(samples.ownerId));
  return {
    files: MAX_UPLOAD_FILES - (usage?.kept ?? 0),
    bytes: MAX_STORED_UPLOAD_BYTES - (usage?.bytes ?? 0),
  };
}

export async function createUploads(db: Database, sessionId: string, rows: UploadRow[]) {
  const size = rows.reduce((total, row) => total + row.sizeBytes, 0);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('soundalike.uploads'))`);
    const room = await uploadRoom(tx, sessionId);
    if (rows.length > room.files) return { refused: "files" as const };
    if (size > room.bytes) return { refused: "bytes" as const };
    const owned = rows.map((row) => ({ ...row, ownerId: sessionId }));
    return { created: await tx.insert(samples).values(owned).returning(columns) };
  });
}

export async function deleteUpload(
  db: Database,
  { id, sessionId }: { id: string; sessionId: string },
) {
  const [row] = await db
    .delete(samples)
    .where(and(eq(samples.id, id), eq(samples.ownerId, sessionId)))
    .returning(columns);
  return row ?? null;
}

export async function claimForProcessing(db: Database, id: string) {
  const [row] = await db
    .update(samples)
    .set({ status: "processing" })
    .where(and(eq(samples.id, id), inArray(samples.status, ["pending", "processing"])))
    .returning(columns);
  return row ?? null;
}

export async function markReady(
  db: Database,
  id: string,
  result: { embedding: number[]; peaks: number[]; durationMs: number },
) {
  const { embedding, peaks, durationMs } = result;
  await db
    .update(samples)
    .set({ status: "ready", embedding, peaks, durationMs, failureReason: null })
    .where(eq(samples.id, id));
}

export async function markFailed(db: Database, id: string, reason: string) {
  await db
    .update(samples)
    .set({ status: "failed", failureReason: reason })
    .where(and(eq(samples.id, id), ne(samples.status, "ready")));
}

export async function failStalledUploads(db: Database, reason: string) {
  await db
    .update(samples)
    .set({ status: "failed", failureReason: reason })
    .where(
      and(
        inArray(samples.status, ["pending", "processing"]),
        lt(samples.createdAt, sql`now() - interval '30 minutes'`),
      ),
    );
}

export function findExpiredUploads(db: Database, limit: number) {
  return db
    .select({ id: samples.id, fileKey: samples.fileKey })
    .from(samples)
    .where(lte(samples.expiresAt, sql`now()`))
    .orderBy(asc(samples.expiresAt))
    .limit(limit);
}

export async function deleteSamples(db: Database, ids: string[]) {
  await db.delete(samples).where(inArray(samples.id, ids));
}

export async function listReadyLibrarySourceIds(db: Database) {
  const rows = await db
    .select({ sourceId: samples.sourceId })
    .from(samples)
    .where(and(visibleTo(null), eq(samples.status, "ready")));
  return new Set(rows.flatMap((row) => row.sourceId ?? []));
}

export async function upsertLibrarySample(
  db: Database,
  row: Omit<NewSampleRow, "id" | "ownerId" | "expiresAt" | "status">,
) {
  const values = { ...row, status: "ready" as const, failureReason: null };
  await db
    .insert(samples)
    .values(values)
    .onConflictDoUpdate({ target: samples.sourceId, set: values });
}
