# Soundalike architecture

Find sounds by describing them or by dropping one in. One page, no accounts.

![Architecture: the browser talks to a Next.js app, which calls a Hono API on Cloudflare Workers. The API uses a queue, R2, a Python embedder and Postgres.](architecture.excalidraw.svg)

## Parts

| Path                 | Responsibility                                                                    | Port |
| -------------------- | --------------------------------------------------------------------------------- | ---- |
| `apps/web`           | Next.js UI. Talks only to `/api/*` on its own origin, so cookies stay same-origin | 3100 |
| `apps/api`           | Hono on Cloudflare Workers. HTTP, R2, Queue consumer, cron cleanup                | 8787 |
| `services/embedder`  | Python FastAPI. Audio decoding, CLAP embeddings, waveform peaks                   | 8100 |
| `packages/contracts` | Zod schemas and limits shared by every TypeScript package                         |      |
| `packages/db`        | Drizzle schema, migrations, client, queries                                       | 5433 |
| `tools/seed`         | Picks CC0 sounds from the downloaded archive, embeds and stores them              |      |
| `infra`              | Worker that sends `/api/*` to the API in production                               |      |
| `tests/e2e`          | Playwright tests against the whole running system                                 |      |

`apps/*` may import `packages/*`. Packages never import apps. SQL lives only in `packages/db/src/queries.ts`.

## HTTP API (all under `/v1`, schemas in `packages/contracts`)

| Route                      | Request                                          | Response                                |
| -------------------------- | ------------------------------------------------ | --------------------------------------- |
| `GET /health`              |                                                  | `{ "status": "ok" }`                    |
| `POST /search/text`        | `textSearchRequestSchema` JSON                   | `searchResponseSchema`                  |
| `POST /search/audio`       | multipart `file`, `audioSearchQuerySchema` query | `searchResponseSchema`                  |
| `GET /samples`             | `browseQuerySchema` query                        | `browseResponseSchema`                  |
| `GET /samples/:id/similar` | `similarQuerySchema` query                       | `searchResponseSchema`, excluding `:id` |
| `GET /samples/:id/audio`   | `Range` supported, `?download=1`                 | audio bytes                             |
| `GET /uploads`             |                                                  | `uploadListResponseSchema`              |
| `POST /uploads`            | multipart `files` (repeated)                     | 202 `uploadListResponseSchema`          |
| `DELETE /uploads/:id`      |                                                  | 204                                     |

Failures always use `errorResponseSchema`. `audioUrl` and `downloadUrl` are `/api/v1/samples/:id/audio` paths, relative to the web origin.
`/api/v1/*` reaches the API as `/v1/*`: through a Next.js rewrite to `API_URL` locally, and through `infra/web-worker.js` with a service binding in production.

## Embedder API

Every request except `GET /health` needs `Authorization: Bearer ${EMBEDDER_SECRET}`.

| Route               | Request              | Response                   |
| ------------------- | -------------------- | -------------------------- |
| `POST /embed/text`  | `{ "text": string }` | `embedTextResponseSchema`  |
| `POST /embed/audio` | raw audio bytes      | `embedAudioResponseSchema` |

Errors: 401 bad secret, 413 too large, 422 not decodable or empty or longer than 60 seconds. Embeddings are L2-normalised. Audio over 10 seconds is embedded in 10 second windows and averaged, then normalised again.

## Ownership and privacy

- Library samples have `owner_id null`. Everyone sees them.
- Uploads belong to an anonymous session: a random 256-bit token in an `HttpOnly`, `SameSite=Lax`, `Secure` (outside local) cookie named `soundalike_session`. Only its SHA-256 hash is stored, as `owner_id`.
- Every read, search, audio and delete query filters on `owner_id is null or (owner_id = :session and expires_at > now())`. Another visitor's upload returns 404, never 403.
- Uploads expire after 24 hours. An hourly cron removes the R2 object first, then the row.

## Upload flow

1. The API checks room, count, size and file signature (not only extension), writes R2, inserts `pending` rows and enqueues `{ sampleId }`. Room is 20 uploads per session, not counting failed ones, and 2 GB for all uploads together. The insert checks again under an advisory lock, so parallel requests cannot pass the limits.
2. The queue consumer sets `processing`, calls the embedder and sets `ready` with embedding, peaks and duration. It is idempotent: a `ready` or missing row is acknowledged without work.
3. A 422 marks the row `failed` without retrying. Network errors and 5xx retry with backoff, then `failed` on the last attempt. The hourly cron fails anything still unfinished after 30 minutes. `failureReason` tells the owner why.

## Rate limits

Per client IP and minute: 60 searches and 30 upload requests, counted separately. The web app sends one file per upload request.

## Storage

R2 keys: `library/<sourceId>.wav` and `uploads/<uuid>.<ext>`. User file names are display text only and never form part of a key.
Search uses exact cosine distance. Add an HNSW index when the library passes roughly 50,000 rows.

## Rules

- No code comments. Names and structure should carry the meaning.
- No `any`, no non-null assertions, no swallowed errors.
- Validate at boundaries with the shared schemas. Do not redefine types that `packages/contracts` already exports.
- No speculative abstractions or unused exports. Prefer platform features to dependencies.
- Only library sounds marked CC0 are seeded. Creator and source link are kept and shown.
