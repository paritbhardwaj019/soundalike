# Deployment

Nothing here has been deployed. Every command that creates something in Cloudflare, Google Cloud, Neon or GitHub is **not verified** against a real account.

## What runs where

| Part     | Runs on                                     |
| -------- | ------------------------------------------- |
| Web      | Cloudflare Worker `soundalike-web`          |
| API      | Cloudflare Worker `soundalike-api`          |
| Files    | R2 bucket `soundalike-audio`                |
| Jobs     | Queues `soundalike-embed` and `-dlq`        |
| Database | Neon Postgres with pgvector, via Hyperdrive |
| Embedder | Google Cloud Run `soundalike-embedder`      |

The model is `laion/larger_clap_music_and_speech`. Its id and revision live only in `services/embedder/embedder/config.py`. The image build reads them from there.

## How `/api` reaches the API

`infra/web-worker.js` runs in front of Next.js. It takes `/api/v1/*`, removes `/api`, and passes the request to the API over a service binding. Local development still uses the Next.js rewrite.

- Cookies stay on one hostname. `Range` and request bodies pass through without buffering.
- The headers are forwarded as they are, so the API sees the visitor's `CF-Connecting-IP` for rate limiting. Checked locally only. See "Check that it works".
- The API needs no public URL and no code change.

Not chosen:

- **Next.js rewrite to a public API URL.** OpenNext reads the whole body into memory first, and removes `CF-Connecting-IP`, so all visitors would share one rate limit.
- **Workers Route `example.com/api/*` on the API.** It works, but needs a domain before the first deploy and an API change: `apps/api/src/index.ts` would have to remove the `/api` prefix before calling Hono:

  ```ts
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    url.pathname = url.pathname.replace(/^\/api(?=\/v1\/)/, "");
    return app.fetch(new Request(url, request), env, ctx);
  },
  ```

  plus `"routes": [{ "pattern": "example.com/api/*", "zone_name": "example.com" }]` in the API config.

### Upload size limit

Cloudflare rejects a request body over **100 MB** on Free and Pro domain plans (200 MB on Business). 20 files of 10 MB is 200 MB, so it **cannot be sent in one request**: at most 9 full-size files fit. The web app already sends one file per request, so users are not affected. Keep it that way. ([limits](https://developers.cloudflare.com/workers/platform/limits/))

## Why Cloud Run for the embedder

About 2 GB of memory, rare traffic, prices checked 25 December 2026.

| Option                                                                         | Monthly, rare traffic                        | Notes                                                                                                                                                  |
| ------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Cloud Run](https://cloud.google.com/run/pricing)                              | $0, plus about $0.10 to $0.30 image storage  | Free: 180,000 vCPU-s, 360,000 GiB-s, 2 million requests. Then $0.000024 per vCPU-s and $0.0000025 per GiB-s. Scales to zero.                           |
| [Cloudflare Containers](https://developers.cloudflare.com/containers/pricing/) | about $5.50                                  | Needs Workers Paid ($5). Smallest fit is `standard-1` (4 GiB). Needs extra Worker code. Container start is quoted at a few seconds, before model load. |
| [Fly.io](https://docs.fly.io/about/pricing)                                    | about $1 stopped when idle, $13.39 always on | `shared-cpu-2x` 2 GB. Stopped machines pay $0.15 per GB of root disk.                                                                                  |

**Cloud Run** is cheapest and needs no extra code. The cost is a slow first request after idle: the container starts and loads the model. This time is **not measured**. The API waits 30 seconds. If a cold start is longer, the first text search fails and a retry works; uploads are retried by the queue. `--min-instances 1` removes cold starts but is then billed all month.

At 2 vCPU and 2 GiB the free tier is about 25 busy hours a month. After that, about $0.19 per busy hour. Set a budget alert.

## Accounts needed

1. Cloudflare. R2 may ask for a payment card.
2. Google Cloud, with billing enabled.
3. Neon.
4. GitHub, for CI and later deploys.
5. A domain on Cloudflare. Needed for reliable caching: Cloudflare only promises a working Cache API on [custom domains](https://developers.cloudflare.com/workers/runtime-apis/cache/), and the API uses it for text embeddings. On `workers.dev` the app should run, but expect every text search to call the embedder.

Tools: `bun` 1.4.3, `gcloud`, `openssl`. Run commands from the repository root unless a `cd` is shown.

## First deploy, in this order

### 1. Database

In Neon, create a project in AWS `us-east-2` with Postgres 17. Copy the **direct** connection string (connection pooling off).

```sh
export DATABASE_URL='<neon direct url>'
bun install --frozen-lockfile
bun packages/db/src/migrate.ts
```

### 2. Embedder

```sh
export PROJECT_ID=<project> REGION=us-central1
export IMAGE=$REGION-docker.pkg.dev/$PROJECT_ID/soundalike/embedder:first
gcloud auth login
gcloud config set project $PROJECT_ID
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com iamcredentials.googleapis.com
gcloud artifacts repositories create soundalike --repository-format=docker --location=$REGION
gcloud iam service-accounts create soundalike-embedder

export EMBEDDER_SECRET=$(openssl rand -hex 32)
printf %s "$EMBEDDER_SECRET" | gcloud secrets create embedder-secret --data-file=-
gcloud secrets add-iam-policy-binding embedder-secret \
  --member=serviceAccount:soundalike-embedder@$PROJECT_ID.iam.gserviceaccount.com \
  --role=roles/secretmanager.secretAccessor

gcloud builds submit services/embedder --tag $IMAGE --timeout=1800

gcloud run deploy soundalike-embedder --image $IMAGE --region $REGION \
  --service-account soundalike-embedder@$PROJECT_ID.iam.gserviceaccount.com \
  --port 8100 --memory 2Gi --cpu 2 --cpu-boost --concurrency 16 \
  --min-instances 0 --max-instances 2 --allow-unauthenticated \
  --set-secrets EMBEDDER_SECRET=embedder-secret:latest \
  --startup-probe httpGet.path=/health,httpGet.port=8100,periodSeconds=5,failureThreshold=48,timeoutSeconds=4
```

Save `EMBEDDER_SECRET` in a password manager. Note the service URL.

The service is public but every route except `/health` needs the secret. The startup probe stops Cloud Run sending requests before the model is loaded.

### 3. Cloudflare resources

```sh
cd apps/api
bunx wrangler login
bunx wrangler r2 bucket create soundalike-audio
bunx wrangler r2 bucket lifecycle add soundalike-audio expire-uploads uploads/ --expire-days 2
bunx wrangler queues create soundalike-embed
bunx wrangler queues create soundalike-embed-dlq
bunx wrangler hyperdrive create soundalike-db --caching-disabled true --connection-string="$DATABASE_URL"
```

The lifecycle rule removes upload files that lost their database row.

Keep Hyperdrive caching off. With caching, upload status and deletes can look stale.

### 4. Edit `apps/api/wrangler.jsonc`

| Key                 | Value                                 |
| ------------------- | ------------------------------------- |
| `hyperdrive[0].id`  | the id printed by `hyperdrive create` |
| `vars.WEB_ORIGIN`   | `https://<your domain>`               |
| `vars.EMBEDDER_URL` | the Cloud Run URL                     |

Keep `localConnectionString`, and keep `workers_dev` and `preview_urls` at `false`: only the web Worker may reach the API. Local development reads `EMBEDDER_URL` and `WEB_ORIGIN` from `.dev.vars` instead.

### 5. API, then web

The API must exist before the web Worker can bind to it.

```sh
bunx wrangler deploy
printf %s "$EMBEDDER_SECRET" | bunx wrangler secret put EMBEDDER_SECRET
```

Add your domain to `apps/web/wrangler.jsonc`:

```jsonc
"routes": [{ "pattern": "<your domain>", "custom_domain": true }]
```

```sh
cd ../web
export SITE_URL=https://<your domain>
bunx opennextjs-cloudflare build
bunx opennextjs-cloudflare deploy
cd ../..
```

`SITE_URL` is baked into the build. Without it, link previews point to localhost.

Always use `opennextjs-cloudflare deploy` for the web app. Plain `wrangler deploy` skips filling the page cache.

### 6. Seed the library

Needs `data/downloads/one_shot_percussive_sounds.zip` and `data/downloads/licenses.json` from [Freesound One-Shot Percussive Sounds](https://zenodo.org/records/3665275) (the licence file may be named `licenses.txt` there). Only CC0 sounds are used.

The simplest way is to run the embedder on your machine (same model, no cloud cost, see `services/embedder/README.md`), with `EMBEDDER_URL` and `EMBEDDER_SECRET` in `.env`. Then:

```sh
DATABASE_URL='<neon direct url>' bun run --cwd tools/seed seed --remote
```

The shell value wins over `.env`. It is safe to run again. Check that the rows went to Neon, not to your local database.

## Check that it works

```sh
export WEB=https://<your domain>
curl -s $WEB/api/v1/health
curl -s $WEB/api/v1/search/text -H 'content-type: application/json' -H "origin: $WEB" -d '{"query":"kick drum"}'
curl -s -r 0-99 -o /dev/null -w '%{http_code}\n' "$WEB/api/v1/samples/<id from the search>/audio"
```

Expect `{"status":"ok"}`, a list of results, and `206`.

Then:

- **Upload** a sound in the browser. It should become ready, play, and delete.
- **Cache:** search the same new words twice. `gcloud run services logs read soundalike-embedder --region $REGION` should show one `/embed/text`.
- **Rate limit:** send more than 60 searches in a minute until you get `429`, then search from another network. The second network must not be limited.
- **Cold start:** wait 30 minutes, search, and time it. Over 30 seconds means you need more CPU or `--min-instances 1`.
- **Worker CPU:** `bunx wrangler tail soundalike-web` and `soundalike-api`. "Exceeded CPU" on the Free plan means move to Workers Paid.

## Later deploys from GitHub

`CI` runs on pull requests and on `main`. `Deploy` is manual (Actions, Deploy, Run workflow) and only runs from `main`. It migrates, then deploys embedder, API and web. It stops if CI has not passed for that commit, if `SITE_URL` is missing, or if the API config still has placeholders.

One-time setup:

```sh
export REPO=<owner>/<repo> SA=soundalike-deploy
gcloud iam service-accounts create $SA
for role in roles/run.developer roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$SA@$PROJECT_ID.iam.gserviceaccount.com --role=$role
done
gcloud iam service-accounts add-iam-policy-binding soundalike-embedder@$PROJECT_ID.iam.gserviceaccount.com \
  --member=serviceAccount:$SA@$PROJECT_ID.iam.gserviceaccount.com --role=roles/iam.serviceAccountUser
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc soundalike --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository == '$REPO'"
export POOL=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
gcloud iam service-accounts add-iam-policy-binding $SA@$PROJECT_ID.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser --member="principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO"
```

In GitHub, Settings, Environments, create `production`, add required reviewers, and limit it to `main`. Required reviewers on a private repository need a paid GitHub plan. Add to that environment:

| Kind     | Name                             | Value                                                                                      |
| -------- | -------------------------------- | ------------------------------------------------------------------------------------------ |
| Secret   | `DATABASE_URL`                   | Neon direct URL                                                                            |
| Secret   | `CLOUDFLARE_API_TOKEN`           | token from the "Edit Cloudflare Workers" template, plus Queues edit if a deploy is refused |
| Secret   | `CLOUDFLARE_ACCOUNT_ID`          | account id                                                                                 |
| Variable | `SITE_URL`                       | `https://<your domain>`                                                                    |
| Variable | `GCP_PROJECT_ID`                 | project id                                                                                 |
| Variable | `GCP_REGION`                     | `us-central1`                                                                              |
| Variable | `GCP_SERVICE_ACCOUNT`            | `soundalike-deploy@<project>.iam.gserviceaccount.com`                                      |
| Variable | `GCP_WORKLOAD_IDENTITY_PROVIDER` | `$POOL/providers/soundalike`                                                               |

`EMBEDDER_SECRET` is not in GitHub. It lives in Secret Manager and in the API Worker. To change it, update both, then run `gcloud run services update soundalike-embedder --region $REGION --update-secrets EMBEDDER_SECRET=embedder-secret:latest`.

## Roll back

```sh
cd apps/web && bunx wrangler rollback
cd ../api && bunx wrangler rollback
gcloud run revisions list --service soundalike-embedder --region $REGION
gcloud run services update-traffic soundalike-embedder --region $REGION --to-revisions <revision>=100
```

After pinning a Cloud Run revision, later deploys get no traffic until you run `gcloud run services update-traffic soundalike-embedder --region $REGION --to-latest`.

Database migrations are not rolled back. Keep them compatible with the previous code, or restore a Neon branch from before the deploy. A model change needs every stored sound embedded again.

## Monthly cost

| Item                                                                    | Free allowance                            | Expected                            |
| ----------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------- |
| [Workers](https://developers.cloudflare.com/workers/platform/pricing/)  | 100,000 requests a day, 10 ms CPU each    | $0 if CPU fits                      |
| Hyperdrive                                                              | 100,000 queries a day                     | $0                                  |
| [R2](https://developers.cloudflare.com/r2/pricing/)                     | 10 GB, 1 million writes, 10 million reads | $0                                  |
| [Queues](https://developers.cloudflare.com/queues/platform/pricing/)    | 10,000 operations a day                   | $0                                  |
| [Neon](https://neon.com/pricing)                                        | 1 GB, 100 CU-hours                        | $0                                  |
| Cloud Run                                                               | see above                                 | $0                                  |
| [Artifact Registry](https://cloud.google.com/artifact-registry/pricing) | 0.5 GB                                    | $0.10 to $0.30 (paid)               |
| Workers Paid, only if needed                                            |                                           | $5 (paid)                           |
| Domain                                                                  |                                           | about $1, paid yearly (not checked) |

Plan for **$1 to $2 a month**, or **about $7** with Workers Paid. Delete old images in Artifact Registry, or storage grows with each deploy.

## Not verified

- Every cloud command above, and both GitHub workflows on GitHub.
- The embedder image was never fully built or started: real size, memory use, and cold start time are unknown.
- Behaviour on Cloudflare's network: client IP over the service binding, Cache API, and Worker CPU time.
