import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import {
  ACCEPTED_AUDIO_EXTENSIONS,
  audioSearchQuerySchema,
  browseQuerySchema,
  CATEGORIES,
  type Category,
  type ErrorCode,
  PEAK_COUNT,
  type Sample,
  similarQuerySchema,
  textSearchRequestSchema,
} from "@soundalike/contracts";

const PORT = 8790;
const RATE = 22_050;

type Shape = { freq: number; drop: number; noise: number; decay: number; seconds: number };

const SHAPES: Record<Category, Shape> = {
  kick: { freq: 55, drop: 110, noise: 0.02, decay: 9, seconds: 0.6 },
  snare: { freq: 185, drop: 40, noise: 0.7, decay: 14, seconds: 0.45 },
  clap: { freq: 900, drop: 0, noise: 1, decay: 16, seconds: 0.4 },
  hat: { freq: 6000, drop: 0, noise: 0.95, decay: 38, seconds: 0.2 },
  cymbal: { freq: 4200, drop: 0, noise: 0.85, decay: 2.4, seconds: 2.2 },
  tom: { freq: 110, drop: 60, noise: 0.05, decay: 7, seconds: 0.8 },
  percussion: { freq: 520, drop: 80, noise: 0.2, decay: 18, seconds: 0.35 },
  other: { freq: 260, drop: -90, noise: 0.15, decay: 1.6, seconds: 3.4 },
};

const NAMES: Record<Category, string[]> = {
  kick: ["Dark punchy kick", "Sub boom kick", "Tight tape kick", "Round 909 kick"],
  snare: ["Cracked rim snare", "Fat vinyl snare", "Gated snare", "Brush snare"],
  clap: ["Crisp clap with tail", "Room clap", "Layered handclap"],
  hat: ["Tight closed hat", "Loose open hat", "Shaker hat"],
  cymbal: ["Dry ride bell", "Long crash wash"],
  tom: ["Warm low tom", "Floor tom thud"],
  percussion: ["Woodblock knock", "Conga slap", "Cowbell ping"],
  other: ["Tape stop riser", "Reverse swell"],
};

function wav(shape: Shape, seed: number) {
  const count = Math.round(shape.seconds * RATE);
  const data = new Int16Array(count);
  let state = seed * 2_654_435 + 1;
  let phase = 0;
  const pitch = 1 + ((seed % 7) - 3) * 0.04;
  for (let i = 0; i < count; i += 1) {
    const t = i / RATE;
    state = (state * 48_271) % 2_147_483_647;
    const noise = (state / 2_147_483_647) * 2 - 1;
    phase += (2 * Math.PI * (shape.freq * pitch + shape.drop * Math.exp(-t * 30))) / RATE;
    const rise = seed % 5 === 0 ? Math.min(1, t / (shape.seconds * 0.6)) : Math.min(1, i / 40);
    const wobble = 1 - ((seed % 4) / 5) * Math.abs(Math.sin(t * (9 + (seed % 11))));
    const echo = t > shape.seconds * 0.45 && seed % 3 === 0 ? 0.35 : 0;
    const tail = shape.decay * (0.25 + (seed % 6) / 8);
    const env =
      (Math.exp(-t * tail) + echo * Math.exp(-(t - shape.seconds * 0.45) * tail)) * rise * wobble;
    const value = (Math.sin(phase) * (1 - shape.noise) + noise * shape.noise) * env;
    data[i] = Math.round(value * 0.8 * 32_767);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.byteLength, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.byteLength, 40);
  const bucket = Math.floor(count / PEAK_COUNT);
  const peaks = Array.from({ length: PEAK_COUNT }, (_, index) => {
    let max = 0;
    for (let i = index * bucket; i < (index + 1) * bucket; i += 1)
      max = Math.max(max, Math.abs(data[i] ?? 0));
    return Math.min(1, Number((max / 26_214).toFixed(3)));
  });
  return { bytes: Buffer.concat([header, Buffer.from(data.buffer)]), peaks };
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const audio = new Map<string, Buffer>();

function makeSample(n: number, category: Category, name: string, upload = false): Sample {
  const shape = SHAPES[category];
  const { bytes, peaks } = wav(shape, n);
  const sampleId = id(n);
  audio.set(sampleId, bytes);
  return {
    id: sampleId,
    name,
    category,
    durationMs: Math.round(shape.seconds * 1000),
    peaks,
    status: "ready",
    origin: upload ? "upload" : "library",
    creator: upload
      ? null
      : (["mira.k", "Field Unit", "oneshot_archive", "dbridge"][n % 4] ?? null),
    sourceUrl: upload ? null : `https://freesound.org/s/${1000 + n}/`,
    audioUrl: `/api/v1/samples/${sampleId}/audio`,
    downloadUrl: `/api/v1/samples/${sampleId}/audio?download=1`,
  };
}

const library: Sample[] = [];
for (let n = 0; n < 70; n += 1) {
  const category = CATEGORIES[n % CATEGORIES.length] ?? "other";
  const names = NAMES[category];
  const base = names[Math.floor(n / CATEGORIES.length) % names.length] ?? "Sound";
  const take = String(Math.floor(n / 8) + 1).padStart(2, "0");
  library.push(makeSample(n + 1, category, `${base} ${take}`));
}
const longName = library[2];
if (longName)
  longName.name =
    "Processed_through_a_broken_tape_machine_very_long_filename_clap_layer_v12_FINAL_final(2).wav";

type Upload = { sample: Sample; createdAt: number; fails: boolean };
const uploads = new Map<string, Upload>();
let nextUpload = 1000;

function uploadView({ sample, createdAt, fails }: Upload): Sample {
  const age = Date.now() - createdAt;
  if (age < 1500) return { ...sample, status: "pending", peaks: [], durationMs: null };
  if (age < 4000) return { ...sample, status: "processing", peaks: [], durationMs: null };
  if (fails) return { ...sample, status: "failed", peaks: [], durationMs: null };
  return sample;
}

const uploadList = () => [...uploads.values()].map(uploadView).reverse();

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const fail = (res: ServerResponse, status: number, code: ErrorCode, message: string) =>
  json(res, status, { error: { code, message } });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function hash(text: string) {
  let value = 7;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) % 100_003;
  return value;
}

function rank(seed: string, pool: Sample[], limit: number) {
  const words = seed.toLowerCase().split(/\s+/);
  return pool
    .map((sample) => {
      const text = `${sample.name} ${sample.category}`.toLowerCase();
      const hits = words.filter((word) => text.includes(word)).length;
      const jitter = (hash(seed + sample.id) % 1000) / 4000;
      return { ...sample, similarity: Math.min(1, hits / (words.length + 1) + jitter) };
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

const webRequest = (req: IncomingMessage) =>
  new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: Readable.toWeb(req) as ReadableStream,
    duplex: "half",
  } as RequestInit);

const inCategories = (pool: Sample[], categories: Category[]) =>
  categories.length ? pool.filter((sample) => categories.includes(sample.category)) : pool;

const searchable = () => [...library, ...uploadList().filter((s) => s.status === "ready")];

async function search(res: ServerResponse, results: unknown, delay = 180) {
  await sleep(delay);
  json(res, 200, { results, tookMs: delay * 0.21 });
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname.replace(/^\/v1/, "");

  if (path === "/health") return json(res, 200, { status: "ok" });

  if (path === "/search/text" && req.method === "POST") {
    const parsed = textSearchRequestSchema.safeParse(await webRequest(req).json());
    if (!parsed.success) return fail(res, 400, "invalid_request", "Bad query");
    const { query, categories, limit } = parsed.data;
    if (query === "error") return fail(res, 500, "internal", "Boom");
    if (query === "ratelimit") return fail(res, 429, "rate_limited", "Too many requests");
    if (query === "warming") return fail(res, 503, "embedder_unavailable", "Model loading");
    const pool = inCategories(searchable(), categories);
    const count = query === "nothing" ? 0 : query === "one" ? 1 : limit;
    return search(res, rank(query, pool, count), query === "slow" ? 4000 : 180);
  }

  if (path === "/search/audio" && req.method === "POST") {
    const file = (await webRequest(req).formData()).get("file");
    if (!(file instanceof File)) return fail(res, 400, "invalid_request", "No file");
    console.log(`audio search: ${file.size} bytes`);
    const parsed = audioSearchQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return fail(res, 400, "invalid_request", "Bad query");
    const pool = inCategories(searchable(), parsed.data.categories);
    return search(res, rank(file.name.replace(/\W|_/g, " "), pool, parsed.data.limit), 600);
  }

  if (path === "/samples") {
    const parsed = browseQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return fail(res, 400, "invalid_request", "Bad query");
    const { categories, cursor, limit } = parsed.data;
    const pool = inCategories(library, categories);
    const start = cursor ? pool.findIndex((sample) => sample.id === cursor) + 1 : 0;
    const samples = pool.slice(start, start + limit);
    const nextCursor = start + limit < pool.length ? (samples.at(-1)?.id ?? null) : null;
    await sleep(150);
    return json(res, 200, { samples, nextCursor });
  }

  const [, sampleId = "", action] = path.match(/^\/samples\/([^/]+)\/(audio|similar)$/) ?? [];
  if (action === "similar") {
    const source = searchable().find((sample) => sample.id === sampleId);
    if (!source) return fail(res, 404, "not_found", "No such sound");
    const parsed = similarQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return fail(res, 400, "invalid_request", "Bad query");
    const { categories, limit } = parsed.data;
    const pool = inCategories(searchable(), categories).filter((sample) => sample.id !== sampleId);
    return search(res, rank(source.name, pool, limit));
  }
  if (action === "audio") {
    const bytes = audio.get(sampleId);
    if (!bytes) return fail(res, 404, "not_found", "No such sound");
    const headers: Record<string, string | number> = {
      "content-type": "audio/wav",
      "accept-ranges": "bytes",
    };
    if (url.searchParams.has("download"))
      headers["content-disposition"] = `attachment; filename="${sampleId}.wav"`;
    const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    const from = range ? Number(range[1]) : 0;
    const to = range?.[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
    if (range) headers["content-range"] = `bytes ${from}-${to}/${bytes.length}`;
    headers["content-length"] = to - from + 1;
    res.writeHead(range ? 206 : 200, headers);
    return res.end(bytes.subarray(from, to + 1));
  }

  if (path === "/uploads" && req.method === "GET") return json(res, 200, { samples: uploadList() });

  if (path === "/uploads" && req.method === "POST") {
    const files = (await webRequest(req).formData()).getAll("files");
    const added: Sample[] = [];
    for (const file of files) {
      if (!(file instanceof File)) continue;
      console.log(`upload: ${file.size} bytes`);
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!ACCEPTED_AUDIO_EXTENSIONS.some((ext) => ext === extension) || file.name.includes("bad"))
        return fail(res, 415, "unsupported_audio", "Not audio");
      nextUpload += 1;
      const category = CATEGORIES.find((c) => file.name.toLowerCase().includes(c)) ?? "other";
      const sample = makeSample(nextUpload, category, file.name, true);
      const upload = { sample, createdAt: Date.now(), fails: file.name.includes("fail") };
      uploads.set(sample.id, upload);
      added.push(uploadView(upload));
    }
    return json(res, 202, { samples: added });
  }

  const removed = path.match(/^\/uploads\/([^/]+)$/)?.[1];
  if (removed && req.method === "DELETE") {
    if (!uploads.delete(removed)) return fail(res, 404, "not_found", "No such upload");
    res.writeHead(204);
    return res.end();
  }

  return fail(res, 404, "not_found", "No such route");
}

createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    console.error(error);
    if (!res.headersSent) fail(res, 500, "internal", "Mock failed");
  });
}).listen(PORT, () => console.log(`mock api on http://localhost:${PORT}`));
