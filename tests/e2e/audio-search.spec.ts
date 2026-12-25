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

test("the searched file can be played and survives a reload", async ({ page }) => {
  const { sample, bytes } = await librarySample(page.request, "tom");
  await openLibrary(page);
  await results(page, /\/search\/audio/, () => dropFile(page, "mine.wav", bytes));
  const heading = page.getByRole("heading", { level: 1 });
  const play = page.getByRole("button", { name: "Play mine.wav" });
  const player = page.getByRole("region", { name: "Player" });

  await play.click();
  await expect(player).toContainText("mine.wav");
  await expect(player).toContainText("your file");
  await expect(play).toBeVisible();

  const found = await results(page, /\/search\/audio/, () => page.reload());
  expect(found.slice(0, 3).map((result) => result.id)).toContain(sample.id);
  await expect(heading).toHaveText("Sounds like mine.wav");
  await play.click();
  await expect(player).toContainText("mine.wav");
});

test("a link to a file from another browser says it is gone", async ({ page }) => {
  await page.goto("/?file=0a1b2c3d");
  await expect(page.getByText("That sound is gone")).toBeVisible();
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Library");
});
