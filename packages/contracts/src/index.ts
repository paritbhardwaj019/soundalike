import { z } from "zod";

export const EMBEDDING_DIMENSIONS = 512;
export const EMBEDDING_MODEL = "laion/larger_clap_music_and_speech";
export const PEAK_COUNT = 96;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 20;
export const UPLOAD_TTL_HOURS = 24;
export const DEFAULT_RESULT_LIMIT = 24;
export const MAX_RESULT_LIMIT = 50;
export const ACCEPTED_AUDIO_EXTENSIONS = ["wav", "mp3", "flac", "ogg"] as const;

export const CATEGORIES = [
  "kick",
  "snare",
  "clap",
  "hat",
  "cymbal",
  "tom",
  "percussion",
  "other",
] as const;
export const categorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof categorySchema>;

export const SAMPLE_STATUSES = ["pending", "processing", "ready", "failed"] as const;
export const sampleStatusSchema = z.enum(SAMPLE_STATUSES);
export type SampleStatus = z.infer<typeof sampleStatusSchema>;

export const sampleSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  category: categorySchema,
  durationMs: z.number().int().nonnegative().nullable(),
  peaks: z.array(z.number().min(0).max(1)),
  status: sampleStatusSchema,
  origin: z.enum(["library", "upload"]),
  creator: z.string().nullable(),
  sourceUrl: z.url().nullable(),
  audioUrl: z.string(),
  downloadUrl: z.string(),
});
export type Sample = z.infer<typeof sampleSchema>;

export const searchResultSchema = sampleSchema.extend({ similarity: z.number().min(-1).max(1) });
export type SearchResult = z.infer<typeof searchResultSchema>;

const categoriesSchema = z.array(categorySchema).max(CATEGORIES.length);
const categoriesQuerySchema = z
  .string()
  .default("")
  .transform((value) => value.split(",").filter(Boolean) as Category[])
  .pipe(categoriesSchema);
const limitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(MAX_RESULT_LIMIT)
  .default(DEFAULT_RESULT_LIMIT);

export const textSearchRequestSchema = z.object({
  query: z.string().trim().min(1).max(200),
  categories: categoriesSchema.default([]),
  limit: limitSchema,
});
export type TextSearchRequest = z.input<typeof textSearchRequestSchema>;

export const similarQuerySchema = z.object({
  categories: categoriesQuerySchema,
  limit: limitSchema,
});

export const audioSearchQuerySchema = similarQuerySchema;

export const browseQuerySchema = z.object({
  categories: categoriesQuerySchema,
  cursor: z.uuid().optional(),
  limit: limitSchema,
});
export type BrowseQuery = z.input<typeof browseQuerySchema>;

export const searchResponseSchema = z.object({
  results: z.array(searchResultSchema),
  tookMs: z.number().nonnegative(),
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;

export const browseResponseSchema = z.object({
  samples: z.array(sampleSchema),
  nextCursor: z.uuid().nullable(),
});
export type BrowseResponse = z.infer<typeof browseResponseSchema>;

export const uploadListResponseSchema = z.object({ samples: z.array(sampleSchema) });
export type UploadListResponse = z.infer<typeof uploadListResponseSchema>;

export const errorCodeSchema = z.enum([
  "invalid_request",
  "not_found",
  "file_too_large",
  "too_many_files",
  "unsupported_audio",
  "rate_limited",
  "embedder_unavailable",
  "internal",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.object({
  error: z.object({ code: errorCodeSchema, message: z.string() }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const embeddingSchema = z.array(z.number()).length(EMBEDDING_DIMENSIONS);

export const embedTextResponseSchema = z.object({
  embedding: embeddingSchema,
  model: z.literal(EMBEDDING_MODEL),
});

export const embedAudioResponseSchema = embedTextResponseSchema.extend({
  durationMs: z.number().int().nonnegative(),
  peaks: z.array(z.number().min(0).max(1)).length(PEAK_COUNT),
});
export type EmbedAudioResponse = z.infer<typeof embedAudioResponseSchema>;

export const embedJobSchema = z.object({ sampleId: z.uuid() });
export type EmbedJob = z.infer<typeof embedJobSchema>;
