import type { Page } from "@playwright/test";
import { chip, expect, names, openLibrary, rows, test, tone } from "./support.ts";

const findSimilar = (page: Page, index: number) =>
  rows(page)
    .nth(index)
    .getByRole("button", { name: /^Find sounds similar/ })
    .click();

const longAudio = (page: Page) =>
  page.route(/\/api\/v1\/samples\/[^/]+\/audio$/, (route) =>
    route.fulfill({ contentType: "audio/wav", body: tone(20) }),
  );

test("similar trail grows and browser back and forward walk it", async ({ page }) => {
  await openLibrary(page);
  const library = await names(page).allTextContents();
  const heading = page.getByRole("heading", { level: 1 });
  const trail = page.getByRole("navigation", { name: "Sounds you explored" });

  const first = await names(page).nth(0).innerText();
  await findSimilar(page, 0);
  await expect(heading).toHaveText(`Similar to ${first}`);
  await expect(rows(page).first()).toBeFocused();
  const second = await names(page).nth(0).innerText();
  await findSimilar(page, 0);
  await expect(heading).toHaveText(`Similar to ${second}`);
  await expect(trail.getByRole("button")).toHaveText([first]);

  await page.goBack();
  await expect(heading).toHaveText(`Similar to ${first}`);
  await expect(trail).toBeHidden();
  await page.goBack();
  await expect(heading).toHaveText("Library");
  await expect(names(page)).toHaveText(library);
  await page.goForward();
  await page.goForward();
  await expect(heading).toHaveText(`Similar to ${second}`);

  await trail.getByRole("button", { name: first }).click();
  await expect(heading).toHaveText(`Similar to ${first}`);
  await expect(trail).toBeHidden();
});

test("choosing find similar cancels text that was still being typed", async ({ page }) => {
  await openLibrary(page);
  const first = await names(page).nth(0).innerText();
  const textSearches: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/search/text")) textSearches.push(request.url());
  });
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>("[data-search-input]");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setValue?.call(input, "kick");
    input?.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector<HTMLElement>("tr[data-row] .cell-actions button")?.click();
  });
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(`Similar to ${first}`);
  await expect(page.getByRole("textbox", { name: "Describe a sound" })).toHaveValue("");
  await page.waitForLoadState("networkidle");
  await expect(heading).toHaveText(`Similar to ${first}`);
  expect(textSearches).toEqual([]);
});

test("a real library sound plays through and returns to idle", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener("playing", () => {
        document.documentElement.dataset.heard = this.currentSrc;
      });
      this.addEventListener("ended", () => {
        document.documentElement.dataset.ended = "yes";
      });
      return play.call(this);
    };
  });
  await openLibrary(page);
  const row = rows(page).first();
  const id = await row.getAttribute("data-row");
  await row.getByRole("button", { name: /^Play / }).click();
  await expect(page.locator("html")).toHaveAttribute("data-heard", new RegExp(`${id}/audio`));
  await expect(page.locator("html")).toHaveAttribute("data-ended", "yes");
  await expect(row.getByRole("button", { name: /^Play / })).toBeVisible();
  await expect(page.getByRole("region", { name: "Player" })).toContainText(
    await row.locator(".name").innerText(),
  );
});

test("the list is fully usable from the keyboard", async ({ page }) => {
  await longAudio(page);
  await openLibrary(page);
  const box = page.getByRole("textbox", { name: "Describe a sound" });
  const player = page.getByRole("region", { name: "Player" });
  const [first, second] = await names(page).allTextContents();
  await expect(box).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(0)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(player.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(1)).toBeFocused();
  await expect(
    rows(page)
      .nth(1)
      .getByRole("button", { name: `Stop ${second}` }),
  ).toBeVisible();
  await expect(
    rows(page)
      .nth(0)
      .getByRole("button", { name: `Play ${first}` }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(player.getByRole("button", { name: "Play" })).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(
    rows(page)
      .nth(1)
      .getByRole("button", { name: `Play ${second}` }),
  ).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(rows(page).last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(rows(page).first()).toBeFocused();

  const download = page.waitForEvent("download");
  await page.keyboard.press("d");
  expect((await download).suggestedFilename()).toMatch(/\.wav$/);

  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await rows(page).first().focus();
  await page.keyboard.press("s");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Similar to ${first}`);
  await expect(rows(page).first()).toBeFocused();
  await page.keyboard.press("/");
  await expect(box).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Library");
});

test("space stops a sound that was started from its waveform", async ({ page }) => {
  await longAudio(page);
  await openLibrary(page);
  const row = rows(page).first();
  await row.locator(".wave-hit").click();
  await expect(row.getByRole("button", { name: /^Stop / })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(row.getByRole("button", { name: /^Play / })).toBeVisible({ timeout: 3000 });
});

test("category keys play their note and follow the volume", async ({ page }) => {
  await page.addInitScript(() => {
    const notes: number[] = [];
    Object.assign(window, { notes });
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      notes.push(Math.round(this.frequency.value));
      start.call(this, when);
    };
  });
  const fundamentals = () =>
    page.evaluate(() => {
      const { notes } = window as unknown as { notes: number[] };
      return notes.filter((_, index) => index % 6 === 0);
    });
  await openLibrary(page);
  await chip(page, "kick").click();
  await chip(page, "tom").click();
  await chip(page, "all").click();
  expect(await fundamentals()).toEqual([294, 494, 262]);
  await page.getByRole("slider", { name: "Volume" }).fill("0");
  await chip(page, "clap").click();
  expect(await fundamentals()).toHaveLength(3);
});

test("late results do not take focus away from the search box", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/similar\?/, async (route) => {
    await held;
    await route.continue();
  });
  await openLibrary(page);
  const first = await names(page).nth(0).innerText();
  await rows(page).first().focus();
  await page.keyboard.press("s");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Similar to ${first}`);
  await page.keyboard.press("/");
  const box = page.getByRole("textbox", { name: "Describe a sound" });
  await expect(box).toBeFocused();

  release();
  await expect(names(page).first()).not.toHaveText(first);
  await expect(page.locator(".results")).not.toHaveAttribute("aria-busy", "true");
  await expect(box).toBeFocused();
});
