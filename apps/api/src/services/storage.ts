import type { SampleRow } from "@soundalike/db";
import { AppError, errorResponse } from "../lib/errors";
import { attachment, matchesEtag, parseRange } from "../lib/http";

type StoredSample = Pick<SampleRow, "fileKey" | "mimeType" | "name" | "ownerId">;

const missing = () => new AppError("not_found", "Sound not found");

export async function serveAudio(
  bucket: R2Bucket,
  sample: StoredSample,
  request: Request,
  download: boolean,
): Promise<Response> {
  const head = await bucket.head(sample.fileKey);
  if (!head) throw missing();

  const headers = new Headers({
    "accept-ranges": "bytes",
    "cache-control":
      sample.ownerId === null ? "public, max-age=31536000, immutable" : "private, no-cache",
    "content-type": sample.mimeType,
    etag: head.httpEtag,
    "x-content-type-options": "nosniff",
  });
  if (download) {
    const extension = sample.fileKey.slice(sample.fileKey.lastIndexOf(".") + 1);
    headers.set("content-disposition", attachment(sample.name, extension));
  }

  if (matchesEtag(request.headers.get("if-none-match") ?? undefined, head.httpEtag)) {
    return new Response(null, { status: 304, headers });
  }

  const ifRange = request.headers.get("if-range");
  const range =
    ifRange === null || ifRange === head.httpEtag
      ? parseRange(request.headers.get("range") ?? undefined, head.size)
      : null;
  if (range === "unsatisfiable") {
    return errorResponse("invalid_request", "Requested range is not satisfiable", 416, {
      "content-range": `bytes */${head.size}`,
    });
  }

  headers.set("content-length", String(range?.length ?? head.size));
  if (range) {
    const end = range.offset + range.length - 1;
    headers.set("content-range", `bytes ${range.offset}-${end}/${head.size}`);
  }
  const status = range ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers });

  const object = await bucket.get(sample.fileKey, range ? { range } : {});
  if (!object) throw missing();
  return new Response(object.body, { status, headers });
}
