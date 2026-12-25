import { randomUUID } from "node:crypto";
import { MAX_UPLOAD_BYTES, uploadListResponseSchema } from "../../packages/contracts/src/index.ts";
import {
  expect,
  floatWavOfSize,
  librarySample,
  names,
  openLibrary,
  openUploads,
  results,
  rows,
  test,
  tone,
  wavFile,
} from "./support.ts";

const PROCESSING = { timeout: 60_000 };

test("an upload becomes searchable, stays private and can be deleted", async ({
  page,
  browser,
  baseURL,
}) => {
  const name = `e2e-${randomUUID().slice(0, 8)}`;
  const broken = `${name}-broken`;
  const { bytes } = await librarySample(page.request, "tom");
  await openLibrary(page);
  const drawer = await openUploads(page);
  await drawer
    .locator("input[type=file]")
    .setInputFiles([
      wavFile(`${name}.wav`, bytes),
      wavFile(`${broken}.wav`, Buffer.from("RIFF0000WAVEnot really audio")),
    ]);
  const item = (title: string) =>
    drawer.getByRole("listitem").filter({ has: page.getByTitle(title, { exact: true }) });
  await expect(item(name)).toContainText("Ready", PROCESSING);
  await expect(item(broken)).toContainText("Failed", PROCESSING);
  await expect(item(broken)).toContainText("could not be read");
  await expect(item(broken).getByRole("button", { name: `Play ${broken}` })).toBeDisabled();

  await page.reload();
  const listed = uploadListResponseSchema.parse(
    await (await page.request.get("/api/v1/uploads")).json(),
  );
  const upload = listed.samples.find((sample) => sample.name === name);
  if (!upload) throw new Error("The upload is not listed");

  const query = `/?q=${name}&c=other`;
  const mine = await results(page, /\/search\/text/, () => page.goto(query));
  expect(mine.map((sample) => sample.id)).toContain(upload.id);
  await expect(rows(page).filter({ hasText: name })).toContainText("your upload");

  const stranger = await browser.newContext({ baseURL });
  const other = await stranger.newPage();
  const theirs = await results(other, /\/search\/text/, () => other.goto(query));
  expect(theirs.map((sample) => sample.id)).not.toContain(upload.id);
  await expect(names(other).filter({ hasText: name })).toHaveCount(0);
  for (const path of [upload.audioUrl, `/api/v1/samples/${upload.id}/similar`]) {
    expect((await stranger.request.get(path)).status()).toBe(404);
  }
  const forbidden = await stranger.request.delete(`/api/v1/uploads/${upload.id}`, {
    headers: { origin: baseURL ?? "" },
  });
  expect(forbidden.status()).toBe(404);
  const empty = await stranger.request.get("/api/v1/uploads");
  expect(await empty.json()).toEqual({ samples: [] });
  await stranger.close();

  const again = await openUploads(page);
  await again.getByRole("button", { name: `Delete ${name}`, exact: true }).click();
  await expect(item(name)).toHaveCount(0);
  await again.getByRole("button", { name: "Close" }).click();
  await expect(rows(page).filter({ hasText: name })).toHaveCount(0);
  expect((await page.request.get(upload.audioUrl)).status()).toBe(404);
});

test("a file of exactly the size limit arrives intact through the web rewrite", async ({
  page,
}) => {
  const bytes = floatWavOfSize(MAX_UPLOAD_BYTES);
  const name = `e2e-large-${randomUUID().slice(0, 8)}`;
  await openLibrary(page);
  const drawer = await openUploads(page);
  await drawer.locator("input[type=file]").setInputFiles(wavFile(`${name}.wav`, bytes));
  await expect(drawer.getByRole("listitem").filter({ hasText: name })).toContainText(
    "Ready",
    PROCESSING,
  );
  const listed = uploadListResponseSchema.parse(
    await (await page.request.get("/api/v1/uploads")).json(),
  );
  const stored = await page.request.get(listed.samples[0]?.audioUrl ?? "");
  expect((await stored.body()).equals(bytes)).toBe(true);
});

test("the drawer refuses wrong types and oversized files before sending", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => request.method() === "POST" && posts.push(request.url()));
  await openLibrary(page);
  const drawer = await openUploads(page);
  await drawer
    .locator("input[type=file]")
    .setInputFiles([
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("text") },
      wavFile("too-big.wav", floatWavOfSize(MAX_UPLOAD_BYTES + 8)),
    ]);
  await expect(drawer.getByText("Not a supported format.")).toBeVisible();
  await expect(drawer.getByText("Larger than 10 MB.")).toBeVisible();
  await drawer.getByRole("button", { name: "Dismiss notes.txt" }).click();
  await expect(drawer.getByText("Not a supported format.")).toBeHidden();
  expect(posts).toEqual([]);
});

test("the server refuses disguised and oversized files with clear errors", async ({
  request,
  baseURL,
}) => {
  const send = (buffer: Buffer) =>
    request.post("/api/v1/uploads", {
      headers: { origin: baseURL ?? "" },
      multipart: { files: wavFile("e2e-rejected.wav", buffer) },
    });
  const disguised = await send(Buffer.from("plain text wearing a wav name"));
  expect(disguised.status()).toBe(422);
  expect(await disguised.json()).toMatchObject({ error: { code: "unsupported_audio" } });
  const oversized = await send(Buffer.concat([tone(1), Buffer.alloc(12 * 1024 * 1024)]));
  expect(oversized.status()).toBe(413);
  expect(await oversized.json()).toMatchObject({ error: { code: "file_too_large" } });
});

test("a batch of uploads refreshes an open search once", async ({ page }) => {
  await page.goto("/?q=snare");
  await expect(rows(page).first()).toBeVisible();
  let searches = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/search/text")) searches += 1;
  });
  await page.getByRole("button", { name: "Add sounds" }).click();
  const drawer = page.getByRole("dialog", { name: "Your sounds" });
  const files = [0.2, 0.3, 0.4].map((seconds, index) => ({
    name: `e2e-batch-${index}.wav`,
    mimeType: "audio/wav",
    buffer: tone(seconds),
  }));
  await drawer.locator("input[type=file]").setInputFiles(files);
  await expect(drawer.getByText("Ready")).toHaveCount(files.length, PROCESSING);
  await expect.poll(() => searches).toBe(1);
});
