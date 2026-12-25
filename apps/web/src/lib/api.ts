import { type ErrorCode, errorResponseSchema, MAX_UPLOAD_FILES } from "@soundalike/contracts";

export type ApiFailureCode = ErrorCode | "offline" | "bad_response";

export class ApiError extends Error {
  constructor(
    readonly code: ApiFailureCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Schema<T> = { parse: (value: unknown) => T };

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = errorResponseSchema.safeParse(body);
  if (parsed.success) return new ApiError(parsed.data.error.code, parsed.data.error.message);
  if (response.status === 429) return new ApiError("rate_limited", "Too many requests");
  if (response.status === 413) return new ApiError("file_too_large", "The upload is too large");
  if (response.status >= 500) return new ApiError("offline", "The API did not answer");
  return new ApiError("bad_response", `Unexpected status ${response.status}`);
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError("offline", "The network request failed");
  }
  if (!response.ok) throw await toApiError(response);
  return response;
}

export async function request<T>(path: string, schema: Schema<T>, init?: RequestInit): Promise<T> {
  const response = await send(path, init);
  try {
    return schema.parse(await response.json());
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError("bad_response", "The API sent a response this page does not understand");
  }
}

export async function requestEmpty(path: string, init: RequestInit): Promise<void> {
  await send(path, init);
}

const DESCRIPTIONS: Record<ApiFailureCode, { title: string; description: string }> = {
  offline: {
    title: "Can't reach the sound library",
    description: "The server is not answering. Check your connection, then try again.",
  },
  rate_limited: {
    title: "Slow down a moment",
    description: "Too many requests in a short time. Wait a minute, then try again.",
  },
  embedder_unavailable: {
    title: "Search is warming up",
    description: "The model that listens to sounds is not available yet. Try again shortly.",
  },
  not_found: {
    title: "That sound is gone",
    description: "It was deleted or expired. Clear the search to get back to the library.",
  },
  file_too_large: {
    title: "File too large",
    description: "Files can be up to 10 MB.",
  },
  too_many_files: {
    title: "Too many files",
    description: `You can keep up to ${MAX_UPLOAD_FILES} sounds. Delete one to add another.`,
  },
  uploads_full: {
    title: "Uploads are full right now",
    description: "Storage is shared and at its limit. Try again in a few hours.",
  },
  unsupported_audio: {
    title: "Can't read that audio",
    description: "Use a WAV, MP3, FLAC or OGG file under 60 seconds.",
  },
  invalid_request: {
    title: "That request didn't work",
    description: "Change the search and try again.",
  },
  internal: {
    title: "Something broke on the server",
    description: "This one is on us. Try again.",
  },
  bad_response: {
    title: "Unexpected answer from the server",
    description: "The page and the API disagree. Reload, then try again.",
  },
};

export function describeError(error: unknown) {
  return DESCRIPTIONS[error instanceof ApiError ? error.code : "internal"];
}

export function shouldRetry(failureCount: number, error: unknown) {
  const transient = error instanceof ApiError && ["offline", "internal"].includes(error.code);
  return transient && failureCount < 1;
}
