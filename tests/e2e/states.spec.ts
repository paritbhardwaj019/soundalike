import type { Page } from "@playwright/test";
import type { ErrorCode } from "../../packages/contracts/src/index.ts";
import { expect, openLibrary, rows, test } from "./support.ts";

const fail = (page: Page, url: RegExp, status: number, code: ErrorCode) =>
  page.route(url, (route) =>
    route.fulfill({ status, json: { error: { code, message: "forced by the test" } } }),
  );

test("a server failure can be retried", async ({ page }) => {
  const browse = /\/api\/v1\/samples\?/;
  await fail(page, browse, 500, "internal");
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Something broke" })).toBeVisible();
  await page.unroute(browse);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(rows(page).first()).toBeVisible();
});

for (const [status, code, title] of [
  [429, "rate_limited", "Slow down a moment"],
  [503, "embedder_unavailable", "Search is warming up"],
] as const) {
  test(`search explains ${code} and offers a way back`, async ({ page }) => {
    await fail(page, /\/api\/v1\/search\/text/, status, code);
    await page.goto("/?q=snare");
    await expect(page.getByRole("alert").filter({ hasText: title })).toBeVisible();
    await page.getByRole("button", { name: "Back to library" }).click();
    await expect(rows(page).first()).toBeVisible();
  });
}

test("a dropped connection is reported", async ({ page }) => {
  await page.route(/\/api\/v1\/samples\?/, (route) => route.abort());
  await page.goto("/");
  await expect(
    page.getByRole("alert").filter({ hasText: "Can't reach the sound library" }),
  ).toBeVisible();
});

test("a link to a missing sound says it is gone", async ({ page }) => {
  await page.goto("/?like=00000000-0000-4000-8000-000000000000.Ghost");
  await expect(page.getByRole("alert").filter({ hasText: "That sound is gone" })).toBeVisible();
});

test("audio that cannot load is reported on the row and in a toast", async ({ page }) => {
  await fail(page, /\/audio$/, 404, "not_found");
  await openLibrary(page);
  await rows(page)
    .first()
    .getByRole("button", { name: /^Play / })
    .click();
  await expect(rows(page).first()).toContainText("can't play");
  await expect(page.getByText("Couldn't play that sound")).toBeVisible();
});
