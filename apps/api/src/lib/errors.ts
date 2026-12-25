import type { ErrorCode, ErrorResponse } from "@soundalike/contracts";
import type { z } from "zod";

const statuses = {
  invalid_request: 400,
  not_found: 404,
  file_too_large: 413,
  too_many_files: 400,
  uploads_full: 503,
  unsupported_audio: 422,
  rate_limited: 429,
  embedder_unavailable: 503,
  internal: 500,
} as const satisfies Record<ErrorCode, number>;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "AppError";
  }
}

export function errorResponse(
  code: ErrorCode,
  message: string,
  status: number = statuses[code],
  headers?: HeadersInit,
): Response {
  const body: ErrorResponse = { error: { code, message } };
  return Response.json(body, { status, headers });
}

export function parse<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const field = issue?.path.join(".");
  throw new AppError(
    "invalid_request",
    field ? `${field}: ${issue?.message}` : "The request is not valid",
  );
}
