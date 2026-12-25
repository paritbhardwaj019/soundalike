import { readFile } from "node:fs/promises";
import { expect, librarySample, openLibrary, rows, test } from "./support.ts";

test("download saves the same bytes that play", async ({ page }) => {
  await openLibrary(page);
  const link = rows(page)
    .first()
    .getByRole("link", { name: /^Download / });
  const href = await link.getAttribute("href");
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toMatch(/\.wav$/);
  const audio = await page.request.get((href ?? "").replace("?download=1", ""));
  expect((await readFile(await download.path())).equals(await audio.body())).toBe(true);
});

test("audio honours byte ranges and validators through the web rewrite", async ({ request }) => {
  const { sample, bytes } = await librarySample(request, "kick");
  const size = bytes.length;
  const get = (headers: Record<string, string>) => request.get(sample.audioUrl, { headers });

  const whole = await get({});
  expect(whole.status()).toBe(200);
  expect(whole.headers()).toMatchObject({
    "accept-ranges": "bytes",
    "content-type": "audio/wav",
    "content-length": String(size),
  });

  for (const [range, from, to] of [
    ["bytes=0-99", 0, 99],
    ["bytes=100-", 100, size - 1],
    ["bytes=-50", size - 50, size - 1],
  ] as const) {
    const part = await get({ range });
    expect(part.status()).toBe(206);
    expect(part.headers()["content-range"]).toBe(`bytes ${from}-${to}/${size}`);
    expect((await part.body()).equals(bytes.subarray(from, to + 1))).toBe(true);
  }

  const beyond = await get({ range: `bytes=${size}-` });
  expect(beyond.status()).toBe(416);
  expect(beyond.headers()["content-range"]).toBe(`bytes */${size}`);

  const cached = await get({ "if-none-match": whole.headers().etag ?? "" });
  expect(cached.status()).toBe(304);
});
