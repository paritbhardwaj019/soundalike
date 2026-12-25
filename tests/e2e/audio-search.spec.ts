import {
  chip,
  dropFile,
  expect,
  expectOnly,
  librarySample,
  openLibrary,
  results,
  test,
  tone,
  wavFile,
} from "./support.ts";

test("dropping a real sound finds that sound", async ({ page }) => {
  const { sample, bytes } = await librarySample(page.request, "snare");
  await openLibrary(page);
  const found = await results(page, /\/search\/audio/, () => dropFile(page, "mine.wav", bytes));
  expect(found.slice(0, 3).map((result) => result.id)).toContain(sample.id);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sounds like mine.wav");
});

test("a chosen file can be searched within several categories", async ({ page }) => {
  await openLibrary(page);
  const picker = page.getByRole("search").locator("input[type=file]");
  await results(page, /\/search\/audio/, () => picker.setInputFiles(wavFile("tone.wav", tone(1))));
  await results(page, /audio\?categories=kick&/, () => chip(page, "kick").click());
  const found = await results(page, /audio\?categories=kick%2Cclap/, () =>
    chip(page, "clap").click(),
  );
  expectOnly(found, ["kick", "clap"]);
});

test("a dropped file that is not audio is refused without a request", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => request.method() === "POST" && posts.push(request.url()));
  await openLibrary(page);
  await dropFile(page, "notes.txt", Buffer.from("not a sound"));
  await expect(page.getByText("Not a supported format.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dismiss notification" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Library");
  expect(posts).toEqual([]);
});
