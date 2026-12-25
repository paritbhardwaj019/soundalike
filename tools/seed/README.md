# Library seeding

Seeds CC0 sounds into Postgres and R2. The first run downloads the archive (113 MB) to `data/downloads/`. It is safe to run again: ready sounds are skipped.

Requires Postgres migrated (`bun run db:up && bun run db:migrate`) and the embedder running. Reads `DATABASE_URL`, `EMBEDDER_URL` and `EMBEDDER_SECRET` from the environment or the root `.env`.

```sh
bun run db:seed
```

Local audio goes to `apps/api/.wrangler/state/v3`, which `wrangler dev` in `apps/api` reads. Use `--state <dir>` to write elsewhere.

## Replacing embeddings

After changing the embedding model, `--force` re-embeds every selected sound and updates the existing rows in place, keeping their ids. Visitor uploads are not re-embedded.

```sh
bun run db:seed -- --force
```

## Remote bucket

`--remote` writes audio to the real `soundalike-audio` R2 bucket. It needs `wrangler login`, and `DATABASE_URL` must point at the production database, otherwise rows land in the local one.

```sh
DATABASE_URL=<production url> bun run db:seed -- --remote
```
