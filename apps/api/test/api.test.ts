import { MAX_STORED_UPLOAD_BYTES, MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from "@soundalike/contracts";
import { samples } from "@soundalike/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  allRows,
  bindings,
  fakeEmbedder,
  fakeQueue,
  form,
  request,
  reset,
  seed,
  storedKeys,
  unit,
  upload,
  wav,
  withDb,
} from "./helpers";

beforeEach(async () => {
  vi.restoreAllMocks();
  await reset();
  fakeQueue();
});

const code = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

const post = (path: string, body: BodyInit, headers: Record<string, string> = {}) =>
  request(path, { method: "POST", body, headers });

const json = (path: string, body: unknown) =>
  post(path, JSON.stringify(body), { "content-type": "application/json" });

describe("basics", () => {
  it("reports health without setting a cookie", async () => {
    const response = await request("/v1/health");
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("returns the error shape for unknown routes and invalid input", async () => {
    expect(await code(await request("/v1/nope"))).toBe("not_found");
    expect(await code(await request("/v1/samples?limit=999"))).toBe("invalid_request");
    expect(await code(await request("/v1/samples?cursor=abc"))).toBe("invalid_request");
    expect(await code(await json("/v1/search/text", { query: "  " }))).toBe("invalid_request");
    const malformed = await post("/v1/search/text", "{", { "content-type": "application/json" });
    expect(malformed.status).toBe(400);
    expect(await code(malformed)).toBe("invalid_request");
  });

  it("limits request bodies", async () => {
    const response = await json("/v1/search/text", { query: "a".repeat(20_000) });
    expect(response.status).toBe(413);
  });

  it("does not leak internal errors", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await seed();
    vi.spyOn(bindings.AUDIO, "head").mockRejectedValue(new Error("secret detail"));
    const [row] = await allRows();
    const response = await request(`/v1/samples/${row?.id}/audio`);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret detail");
    expect(logged).toHaveBeenCalled();
  });

  it("rejects cross-site state changes", async () => {
    const headers = { "sec-fetch-site": "cross-site", origin: "https://evil.test" };
    const response = await post("/v1/uploads", form("files", ["a.wav", wav()]), headers);
    expect(response.status).toBe(403);
    expect(await allRows()).toHaveLength(0);
    const removal = await request(`/v1/uploads/${crypto.randomUUID()}`, {
      method: "DELETE",
      headers,
    });
    expect(removal.status).toBe(403);
  });

  it("rate limits searches and uploads separately", async () => {
    fakeEmbedder();
    fakeQueue();
    const text = () =>
      post("/v1/search/text", JSON.stringify({ query: "kick" }), {
        "content-type": "application/json",
      });
    const audio = () => post("/v1/search/audio", form("file", ["a.wav", wav()]));
    const uploads = () => post("/v1/uploads", form("files", ["a.wav", wav()]));

    const searches = vi
      .spyOn(bindings.SEARCH_RATE_LIMITER, "limit")
      .mockResolvedValue({ success: false });
    expect([await text(), await audio(), await uploads()].map((r) => r.status)).toEqual([
      429, 429, 202,
    ]);
    searches.mockRestore();
    vi.spyOn(bindings.UPLOAD_RATE_LIMITER, "limit").mockResolvedValue({ success: false });
    expect([await text(), await audio(), await uploads()].map((r) => r.status)).toEqual([
      200, 200, 429,
    ]);
  });

  it("enforces the real search limit per client", async () => {
    fakeEmbedder();
    const headers = { "content-type": "application/json", "cf-connecting-ip": "flood" };
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      statuses.push(
        (await post("/v1/search/text", JSON.stringify({ query: "kick" }), headers)).status,
      );
    }
    expect(statuses.at(0)).toBe(200);
    expect(statuses.at(-1)).toBe(429);
  }, 30_000);
});

describe("search and browse", () => {
  it("searches by text, caches the embedding and filters categories", async () => {
    const embedder = fakeEmbedder();
    await seed({ name: "Near", category: "kick" });
    await seed({ name: "Far", category: "snare", embedding: unit(1) });
    const query = `deep boom ${crypto.randomUUID()}`;
    const first = await json("/v1/search/text", { query });
    const body = (await first.json()) as { results: { name: string }[] };
    expect(body.results.map((result) => result.name)).toEqual(["Near", "Far"]);
    const second = await json("/v1/search/text", {
      query: `  ${query.toUpperCase()} `,
      categories: ["snare"],
    });
    expect(((await second.json()) as typeof body).results.map((r) => r.name)).toEqual(["Far"]);
    expect(embedder).toHaveBeenCalledTimes(1);
    expect(first.headers.get("set-cookie")).toBeNull();
  });

  it("filters browse, similar and audio search by several categories", async () => {
    fakeEmbedder();
    const source = await seed({ name: "Source", category: "kick" });
    await seed({ name: "Snare", category: "snare" });
    await seed({ name: "Hat", category: "hat" });
    await seed({ name: "Tom", category: "tom" });
    const names = async (response: Response) => {
      const body = (await response.json()) as Record<string, { name: string }[]>;
      return (body.results ?? body.samples ?? []).map((item) => item.name).sort();
    };
    const filter = "categories=snare,hat";
    expect(await names(await request(`/v1/samples?${filter}`))).toEqual(["Hat", "Snare"]);
    expect(await names(await request(`/v1/samples/${source}/similar?${filter}`))).toEqual([
      "Hat",
      "Snare",
    ]);
    const heard = await post(`/v1/search/audio?${filter}`, form("file", ["a.wav", wav()]));
    expect(await names(heard)).toEqual(["Hat", "Snare"]);
    expect((await request("/v1/samples?categories=banjo")).status).toBe(400);
  });

  it("maps embedder failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeEmbedder(500);
    const down = await json("/v1/search/text", { query: crypto.randomUUID() });
    expect(down.status).toBe(503);
    expect(await code(down)).toBe("embedder_unavailable");
    fakeEmbedder(422);
    const bad = await post("/v1/search/audio", form("file", ["a.wav", wav()]));
    expect(await code(bad)).toBe("unsupported_audio");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ embedding: [1] }));
    const garbled = await post("/v1/search/audio", form("file", ["a.wav", wav()]));
    expect(await code(garbled)).toBe("embedder_unavailable");
  });

  it("searches by audio without storing anything", async () => {
    fakeEmbedder();
    await seed();
    const before = await storedKeys();
    const response = await post("/v1/search/audio", form("file", ["a.wav", wav()]));
    expect(response.status).toBe(200);
    expect(await storedKeys()).toEqual(before);
    expect(await allRows()).toHaveLength(1);
  });

  it("browses with a cursor", async () => {
    await seed();
    await seed();
    const first = (await (await request("/v1/samples?limit=1")).json()) as {
      samples: { id: string; audioUrl: string }[];
      nextCursor: string;
    };
    expect(first.samples[0]?.audioUrl).toBe(`/api/v1/samples/${first.samples[0]?.id}/audio`);
    const second = await request(`/v1/samples?limit=1&cursor=${first.nextCursor}`);
    expect(((await second.json()) as typeof first).nextCursor).toBeNull();
  });
});

describe("uploads", () => {
  it("stores a pending upload, enqueues it and sets a private cookie", async () => {
    const queue = fakeQueue();
    const { response, setCookie, id } = await upload(undefined, "../../Ünder\u202e kick.wav");
    expect(response.status).toBe(202);
    expect(setCookie).toMatch(/^soundalike_session=[0-9a-f]{64};/);
    for (const attribute of ["HttpOnly", "SameSite=Lax", "Secure", "Path=/"]) {
      expect(setCookie).toContain(attribute);
    }
    const [row] = await allRows();
    expect(row).toMatchObject({ id, status: "pending", name: "Ünder kick" });
    expect(row?.ownerId).toMatch(/^[0-9a-f]{64}$/);
    expect(setCookie).not.toContain(row?.ownerId);
    expect(row?.fileKey).toMatch(/^uploads\/[0-9a-f-]{36}\.wav$/);
    expect(await storedKeys()).toEqual([row?.fileKey]);
    expect(queue).toHaveBeenCalledWith([{ body: { sampleId: id } }]);
  });

  it("rejects bad signatures, mismatched extensions and other fields, leaving nothing", async () => {
    const cases: [BodyInit, string][] = [
      [form("files", ["a.wav", new TextEncoder().encode("not audio")]), "unsupported_audio"],
      [form("files", ["a.mp3", wav()]), "unsupported_audio"],
      [form("files", ["a.exe", wav()]), "unsupported_audio"],
      [form("other", ["a.wav", wav()]), "invalid_request"],
      [form("files", ["good.wav", wav()], ["bad.wav", new Uint8Array(20)]), "unsupported_audio"],
      [new FormData(), "invalid_request"],
    ];
    for (const [body, expected] of cases) {
      expect(await code(await post("/v1/uploads", body))).toBe(expected);
    }
    expect(await storedKeys()).toEqual([]);
    expect(await allRows()).toHaveLength(0);
  });

  it("enforces size and count limits", async () => {
    const big = await post("/v1/uploads", form("files", ["a.wav", wav(MAX_UPLOAD_BYTES + 1)]));
    expect(big.status).toBe(413);
    expect(await code(big)).toBe("file_too_large");
    const exact = await post("/v1/uploads", form("files", ["a.wav", wav(MAX_UPLOAD_BYTES)]));
    expect(exact.status).toBe(202);
    await reset();
    const files = Array.from(
      { length: MAX_UPLOAD_FILES + 1 },
      (_, i) => [`${i}.wav`, wav()] as [string, Uint8Array],
    );
    expect(await code(await post("/v1/uploads", form("files", ...files)))).toBe("too_many_files");
    expect(await storedKeys()).toEqual([]);
  });

  it("stops reading a streamed upload at the file limit", async () => {
    const encoded = new Request("https://form.test", {
      method: "POST",
      body: form("files", ["a.wav", wav(MAX_UPLOAD_BYTES * 2)]),
    });
    const response = await request("/v1/uploads", {
      method: "POST",
      body: encoded.body,
      headers: { "content-type": encoded.headers.get("content-type") ?? "" },
    });
    expect(response.status).toBe(413);
    expect(await storedKeys()).toEqual([]);
  });

  it("counts earlier uploads against the session limit", async () => {
    const { cookie } = await upload();
    const files = Array.from(
      { length: MAX_UPLOAD_FILES },
      (_, i) => [`${i}.wav`, wav()] as [string, Uint8Array],
    );
    const response = await request("/v1/uploads", {
      method: "POST",
      body: form("files", ...files),
      cookie,
    });
    expect(await code(response)).toBe("too_many_files");
    expect(await storedKeys()).toHaveLength(1);
  });

  it("holds the session limit under parallel uploads and ignores failed ones", async () => {
    fakeQueue();
    const { cookie } = await upload();
    await withDb((db) => db.update(samples).set({ status: "failed" }));
    const half = Array.from(
      { length: MAX_UPLOAD_FILES / 2 },
      (_, i) => [`${i}.wav`, wav()] as [string, Uint8Array],
    );
    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request("/v1/uploads", { method: "POST", body: form("files", ...half), cookie }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([202, 202, 400, 400]);
    expect(await allRows()).toHaveLength(MAX_UPLOAD_FILES + 1);
    expect(await storedKeys()).toHaveLength(MAX_UPLOAD_FILES + 1);
  });

  it("refuses new sessions when upload storage is full", async () => {
    await seed({
      ownerId: "someone",
      expiresAt: new Date(Date.now() + 60_000),
      sizeBytes: MAX_STORED_UPLOAD_BYTES - 10,
    });
    const response = await post("/v1/uploads", form("files", ["a.wav", wav()]));
    expect(response.status).toBe(503);
    expect(await code(response)).toBe("uploads_full");
    expect(await allRows()).toHaveLength(1);
    expect(await storedKeys()).toHaveLength(1);
  });

  it("removes objects and rows when the queue fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeQueue().mockRejectedValue(new Error("queue down"));
    const { response } = await upload();
    expect(response.status).toBe(500);
    expect(await storedKeys()).toEqual([]);
    expect(await allRows()).toHaveLength(0);
  });

  it("removes earlier objects when storage fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const put = bindings.AUDIO.put.bind(bindings.AUDIO);
    let calls = 0;
    vi.spyOn(bindings.AUDIO, "put").mockImplementation((...args) => {
      if (++calls === 2) return Promise.reject(new Error("r2 down"));
      return put(...args);
    });
    const response = await post("/v1/uploads", form("files", ["a.wav", wav()], ["b.wav", wav()]));
    expect(response.status).toBe(500);
    expect(await storedKeys()).toEqual([]);
    expect(await allRows()).toHaveLength(0);
  });

  it("isolates sessions", async () => {
    fakeEmbedder();
    const mine = await upload();
    await withDb((db) => db.update(samples).set({ status: "ready", embedding: unit(0) }));
    const other = await upload(undefined, "other.wav");
    const libraryId = await seed();

    for (const cookie of [undefined, other.cookie, "soundalike_session=forged"]) {
      expect((await request(`/v1/samples/${mine.id}/audio`, { cookie })).status).toBe(404);
      expect((await request(`/v1/samples/${mine.id}/similar`, { cookie })).status).toBe(404);
      const removal = await request(`/v1/uploads/${mine.id}`, { method: "DELETE", cookie });
      expect(removal.status).toBe(404);
      for (const path of ["/v1/samples", `/v1/samples/${libraryId}/similar`]) {
        expect(
          new TextDecoder().decode(await (await request(path, { cookie })).arrayBuffer()),
        ).not.toContain(mine.id);
      }
    }
    const none = await request("/v1/uploads");
    expect(await none.json()).toEqual({ samples: [] });
    expect(none.headers.get("set-cookie")).toBeNull();

    const own = await request("/v1/uploads", { cookie: mine.cookie });
    expect(await own.text()).toContain(mine.id);
    const similar = await request(`/v1/samples/${libraryId}/similar`, { cookie: mine.cookie });
    expect(await similar.text()).toContain(mine.id);
    const audio = await request(`/v1/samples/${mine.id}/audio`, { cookie: mine.cookie });
    expect(audio.headers.get("cache-control")).toBe("private, no-cache");

    const removed = await request(`/v1/uploads/${mine.id}`, {
      method: "DELETE",
      cookie: mine.cookie,
    });
    expect(removed.status).toBe(204);
    expect((await allRows()).map((row) => row.id)).not.toContain(mine.id);
    expect(await storedKeys()).toHaveLength(2);
    const library = await request(`/v1/uploads/${libraryId}`, {
      method: "DELETE",
      cookie: mine.cookie,
    });
    expect(library.status).toBe(404);
  });
});

describe("audio", () => {
  const get = async (headers: Record<string, string> = {}, query = "") => {
    const id = (await allRows())[0]?.id ?? (await seed({ name: 'Kick "ü" (1)' }));
    return request(`/v1/samples/${id}/audio${query}`, { headers });
  };

  it("serves the whole file with caching headers", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(new TextDecoder().decode(await response.arrayBuffer())).toBe("0123456789");
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(response.headers.get("content-length")).toBe("10");
    expect(response.headers.get("cache-control")).toContain("immutable");
    expect(response.headers.get("content-disposition")).toBeNull();
    const etag = response.headers.get("etag") ?? "";
    expect((await get({ "if-none-match": etag })).status).toBe(304);
    expect((await get({ range: "bytes=0-1", "if-range": '"stale"' })).status).toBe(200);
    expect((await get({ range: "bytes=0-1", "if-range": etag })).status).toBe(206);
  });

  it.each([
    ["bytes=2-4", "234", "bytes 2-4/10"],
    ["bytes=7-", "789", "bytes 7-9/10"],
    ["bytes=-3", "789", "bytes 7-9/10"],
    ["bytes=8-99", "89", "bytes 8-9/10"],
  ])("serves %s", async (range, text, contentRange) => {
    const response = await get({ range });
    expect(response.status).toBe(206);
    expect(new TextDecoder().decode(await response.arrayBuffer())).toBe(text);
    expect(response.headers.get("content-range")).toBe(contentRange);
  });

  it("rejects unsatisfiable ranges and ignores malformed ones", async () => {
    for (const range of ["bytes=10-", "bytes=-0"]) {
      const response = await get({ range });
      expect(response.status).toBe(416);
      expect(response.headers.get("content-range")).toBe("bytes */10");
    }
    for (const range of ["bytes=4-2", "bytes=0-1,3-4", "items=1-2"]) {
      expect((await get({ range })).status).toBe(200);
    }
  });

  it("offers a safe download name", async () => {
    const response = await get({}, "?download=1");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"Kick ___ (1).wav\"; filename*=UTF-8''Kick%20%22%C3%BC%22%20%281%29.wav",
    );
  });
});
