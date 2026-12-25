# Soundalike

Find a sound by describing it, or drop one in and hear what's close.

![Soundalike showing matches for "dark punchy kick"](docs/screenshot.png)

Producers have folders full of files named `kick_final_27.wav`. Soundalike searches by what a sound is like instead of what it is called. Type "dark punchy kick", drop in a file, or pick any result and ask for more like it.

## How it works

Every sound goes once through [CLAP](https://huggingface.co/laion/larger_clap_music_and_speech), an open model that places audio and text in the same 512-number space. A search turns the query into the same kind of vector, and Postgres sorts the library by cosine distance. There is no LLM and no paid API call.

![Architecture: the browser talks to a Next.js app, which calls a Hono API on Cloudflare Workers. The API uses a queue, R2, a Python embedder and Postgres.](docs/architecture.excalidraw.svg)

To edit the diagram, open [the file](docs/architecture.excalidraw.svg) in [Excalidraw](https://excalidraw.com) and export it as SVG with "Embed scene" on.

| Part                      | Path                 | Built with                               |
| ------------------------- | -------------------- | ---------------------------------------- |
| Web                       | `apps/web`           | Next.js, React, Tailwind, TanStack Query |
| API, queue consumer, cron | `apps/api`           | Hono, Cloudflare Workers, R2, Queues     |
| Embedder                  | `services/embedder`  | FastAPI, PyTorch, Transformers           |
| Database                  | `packages/db`        | Postgres, pgvector, Drizzle              |
| Shared schemas and limits | `packages/contracts` | Zod                                      |

## Choices worth explaining

- **The model was measured, not assumed.** The obvious choice, `larger_clap_music`, was published with untrained weights: 13% of its top five results were right. The one used here gets 97% on the same 131 drum sounds. Numbers and the script are in [`services/embedder`](services/embedder/README.md#quality).
- **No vector index yet.** Exact search over a small library is fast and always correct. An index makes sense at around 50,000 sounds.
- **Uploads are private without accounts.** A random session cookie owns them, only its hash is stored, and every query filters by owner. They are deleted after 24 hours.
- **Upload limits hold under parallel requests.** They are checked again inside the insert transaction, under a lock.

More detail: [architecture](docs/ARCHITECTURE.md) and [deployment](docs/DEPLOYMENT.md).

## Run it

You need [Bun](https://bun.sh) 1.4, [uv](https://docs.astral.sh/uv/) and Docker. The first start of the embedder downloads about 780 MB.

```sh
bun install
cp .env.example .env
cp apps/api/.dev.vars.example apps/api/.dev.vars
bun run db:up
bun run db:migrate
```

Start the embedder in its own terminal:

```sh
cd services/embedder
uv run --env-file ../../.env python -m embedder
```

Get the sounds from [Freesound One-Shot Percussive Sounds](https://zenodo.org/records/3665275). Put `one_shot_percussive_sounds.zip` and the licence file, named `licenses.json`, in `data/downloads/`. Then:

```sh
bun run db:seed
bun run dev
```

Open <http://localhost:3100>.

## Test it

```sh
bun run typecheck
bun run lint
bun run test
bun run e2e
cd services/embedder && uv run pytest
```

`bun run e2e` needs the seeded library, and `bunx playwright install chromium` once.

## Limits

- The library is 234 drum and percussion one-shots, so melodic searches have nothing good to find.
- Text search is weakest for hi-hats.
- Uploads are always filed under "other".
- It has not been deployed yet.

## Sounds

Only sounds marked CC0 are used. Each one shows its creator and links to its Freesound page.
