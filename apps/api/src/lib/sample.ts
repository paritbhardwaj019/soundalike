import type { Sample, SearchResult } from "@soundalike/contracts";
import type { SampleRow } from "@soundalike/db";

type PublicColumns = Pick<
  SampleRow,
  | "id"
  | "ownerId"
  | "name"
  | "category"
  | "durationMs"
  | "peaks"
  | "status"
  | "failureReason"
  | "creator"
  | "sourceUrl"
>;

export function toSample(row: PublicColumns): Sample {
  const audioUrl = `/api/v1/samples/${row.id}/audio`;
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    durationMs: row.durationMs,
    peaks: row.peaks,
    status: row.status,
    failureReason: row.failureReason,
    origin: row.ownerId === null ? "library" : "upload",
    creator: row.creator,
    sourceUrl: row.sourceUrl,
    audioUrl,
    downloadUrl: `${audioUrl}?download=1`,
  };
}

export function toSearchResult(row: PublicColumns & { similarity: number }): SearchResult {
  return { ...toSample(row), similarity: Math.max(-1, Math.min(1, row.similarity)) };
}
