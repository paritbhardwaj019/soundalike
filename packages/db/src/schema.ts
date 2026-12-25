import { CATEGORIES, EMBEDDING_DIMENSIONS, SAMPLE_STATUSES } from "@soundalike/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

export const sampleCategory = pgEnum("sample_category", CATEGORIES);
export const sampleStatus = pgEnum("sample_status", SAMPLE_STATUSES);

export const samples = pgTable(
  "samples",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id"),
    name: text("name").notNull(),
    category: sampleCategory("category").notNull().default("other"),
    status: sampleStatus("status").notNull().default("pending"),
    fileKey: text("file_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    durationMs: integer("duration_ms"),
    peaks: real("peaks").array().notNull().default(sql`'{}'::real[]`),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    failureReason: text("failure_reason"),
    creator: text("creator"),
    license: text("license"),
    sourceUrl: text("source_url"),
    sourceId: text("source_id").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    index("samples_owner_idx").on(table.ownerId, table.createdAt),
    index("samples_expires_idx").on(table.expiresAt).where(sql`${table.expiresAt} is not null`),
    check(
      "samples_ready_has_embedding",
      sql`${table.status} <> 'ready' or ${table.embedding} is not null`,
    ),
    check("samples_upload_expires", sql`(${table.ownerId} is null) = (${table.expiresAt} is null)`),
  ],
);

export type SampleRow = typeof samples.$inferSelect;
export type NewSampleRow = typeof samples.$inferInsert;
