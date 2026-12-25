import { chip, expect, expectOnly, names, openLibrary, results, rows, test } from "./support.ts";

test("text search returns fitting sounds and survives a similar detour", async ({ page }) => {
  await openLibrary(page);
  const box = page.getByRole("textbox", { name: "Describe a sound" });
  const found = await results(page, /\/search\/text/, () => box.fill("deep kick drum"));
  expect(found.slice(0, 5).filter((s) => s.category === "kick").length).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matches for deep kick drum");
  await expect(rows(page).first().getByRole("img", { name: /match/i })).toBeVisible();

  await rows(page)
    .first()
    .getByRole("button", { name: /^Find sounds similar/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Similar to");
  await expect(box).toHaveValue("");
  await page.goBack();
  await expect(box).toHaveValue("deep kick drum");
  await expect(names(page)).toHaveText(found.map((sample) => sample.name));
});

test("text search honours several categories at once", async ({ page }) => {
  const found = await results(page, /\/search\/text/, () =>
    page.goto("/?q=bright+metallic+hit&c=snare,cymbal"),
  );
  expectOnly(found, ["snare", "cymbal"]);
  await expect(chip(page, "snare")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "cymbal")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "all")).toHaveAttribute("aria-pressed", "false");
});

test("browse filters combine, paginate and reset", async ({ page }) => {
  await openLibrary(page);
  await results(page, /\/samples\?categories=kick/, () => chip(page, "kick").click());
  const both = await results(page, /categories=kick%2Ctom/, () => chip(page, "tom").click());
  expectOnly(both, ["kick", "tom"]);
  await expect(page).toHaveURL(/c=kick%2Ctom/);

  await page.getByRole("button", { name: "Load more" }).click();
  await expect.poll(() => rows(page).count()).toBeGreaterThan(both.length);
  const shown = await names(page).allTextContents();
  const tags = await rows(page).locator(".tag").allTextContents();
  expect(tags.filter((tag) => tag !== "kick" && tag !== "tom")).toEqual([]);
  const ids = await rows(page).evaluateAll((all) => all.map((row) => row.dataset.row));
  expect(new Set(ids).size).toBe(shown.length);

  await chip(page, "all").click();
  await expect(chip(page, "all")).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/c=/);
});

test("similar results honour several categories and leave out the source", async ({ page }) => {
  await openLibrary(page);
  const sourceId = await rows(page).first().getAttribute("data-row");
  await results(page, /\/similar\?/, () =>
    rows(page)
      .first()
      .getByRole("button", { name: /^Find sounds similar/ })
      .click(),
  );
  await results(page, /similar\?categories=clap&/, () => chip(page, "clap").click());
  const found = await results(page, /similar\?categories=clap%2Ctom/, () =>
    chip(page, "tom").click(),
  );
  expectOnly(found, ["clap", "tom"]);
  expect(found.map((sample) => sample.id)).not.toContain(sourceId);
});
