import { chip, expect, names, openLibrary, rows, test, tone } from "./support.ts";

test("the matching piano key goes down while a sound plays", async ({ page }) => {
  await page.route(/\/api\/v1\/samples\/[^/]+\/audio$/, (route) =>
    route.fulfill({ contentType: "audio/wav", body: tone(20) }),
  );
  await page.goto("/?c=kick");
  const button = rows(page).first().locator(".cell-play button");
  await button.click();
  await expect(chip(page, "kick")).toHaveAttribute("data-sounding", "true");
  await expect(page.locator("[data-sounding]")).toHaveCount(1);
  await button.click();
  await expect(page.locator("[data-sounding]")).toHaveCount(0);
});

test("hovering a waveform shows the time under the pointer", async ({ page }) => {
  await openLibrary(page);
  const wave = rows(page).first().locator(".wave-hit");
  await wave.hover();
  await expect(wave.locator(".wave-cursor")).toHaveText(/^\d+(\.\d+s|:\d\d)$/);
  await page.mouse.move(0, 0);
  await expect(wave.locator(".wave-cursor")).toHaveCount(0);
});

test("downloading confirms with a tick, then resets", async ({ page }) => {
  await openLibrary(page);
  const link = rows(page).first().locator("[data-download]");
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  await expect(link).toHaveAttribute("data-tip", "Download started");
  expect(await download.failure()).toBeNull();
  await expect(link).toHaveAttribute("data-tip", "Download");
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`find similar carries the name into the title, motion ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(() => {
      const flights: string[] = [];
      Object.assign(window, { flights });
      new MutationObserver((records) => {
        for (const node of records.flatMap((record) => [...record.addedNodes]))
          if (node instanceof HTMLElement && node.className === "title-flight")
            flights.push(node.textContent ?? "");
      }).observe(document, { childList: true, subtree: true });
    });
    await openLibrary(page);
    const name = await names(page).nth(2).innerText();
    await rows(page).nth(2).locator(".btn-similar").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Similar to ${name}`);
    await expect(page.locator(".title-flight")).toHaveCount(0);
    const flights = await page.evaluate(() => (window as unknown as { flights: string[] }).flights);
    expect(flights).toEqual(reducedMotion === "reduce" ? [] : [name]);
  });
}

test("the speaker icon follows the volume", async ({ page }) => {
  await openLibrary(page);
  const slider = page.getByRole("slider", { name: "Volume" });
  const waves = page.locator(".transport .icon-wave");
  const lit = page.locator(".transport .icon-wave[data-on]");
  const max = Number(await slider.getAttribute("max"));
  await slider.fill(String(max));
  await expect(lit).toHaveCount(2);
  await slider.fill(String(max / 2));
  await expect(lit).toHaveCount(1);
  await slider.fill(String(max / 5));
  await expect(lit).toHaveCount(0);
  await expect(waves).toHaveCount(2);
  await slider.fill("0");
  await expect(waves).toHaveCount(0);
});
