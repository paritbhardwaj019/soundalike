import type { Locator, Page } from "@playwright/test";
import {
  dropFile,
  expect,
  openLibrary,
  openUploads,
  rows,
  sideways,
  test,
  wavFile,
} from "./support.ts";

const PHONE = { width: 390, height: 844 };
const LONG = "an-unbroken-file-name-long-enough-to-push-any-layout-past-the-edge-of-a-phone";

const tooltip = (control: Locator) =>
  control.evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return { text: element.getAttribute("data-tip"), opacity: style.opacity };
  });

async function outsideViewport(page: Page) {
  return page
    .locator("main *:visible, header *:visible, dialog[open] *:visible")
    .evaluateAll((elements) =>
      elements
        .filter((element) => !element.closest(".filters, .examples, .trail, .sr-only, .waveform"))
        .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
        .map((element) => element.outerHTML.slice(0, 80)),
    );
}

const incompleteIconControls = (page: Page) =>
  page.locator("button:visible, a:visible").evaluateAll((elements) =>
    (elements as HTMLElement[])
      .filter((element) => !element.hasAttribute("aria-hidden"))
      .filter((element) => !/[a-z0-9]{2}/i.test(element.textContent ?? ""))
      .filter((element) => !element.ariaLabel || !element.dataset.tip)
      .map((element) => element.outerHTML.slice(0, 120)),
  );

const tooltipRightEdge = (control: Locator) =>
  control.evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    const width = [style.width, style.paddingLeft, style.paddingRight]
      .map(Number.parseFloat)
      .reduce((sum, part) => sum + part, 2);
    const shift = style.translate.startsWith("-50%") ? width / 2 : 0;
    return element.getBoundingClientRect().left + Number.parseFloat(style.left) - shift + width;
  });

test("icon controls have accessible names and tooltips", async ({ page }) => {
  await openLibrary(page);
  await page.getByRole("textbox").focus();
  await rows(page)
    .first()
    .getByRole("button", { name: /^Play / })
    .click();
  expect(await incompleteIconControls(page)).toEqual([]);
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  expect(await incompleteIconControls(page)).toEqual([]);
  await page.keyboard.press("Escape");
  const drawer = await openUploads(page);
  await drawer
    .locator("input[type=file]")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  expect(await incompleteIconControls(page)).toEqual([]);
});

test("tooltips appear on hover and on keyboard focus", async ({ page }) => {
  await openLibrary(page);
  const similar = rows(page)
    .first()
    .getByRole("button", { name: /^Find sounds similar/ });
  expect((await tooltip(similar)).opacity).toBe("0");
  await similar.hover();
  await expect.poll(() => tooltip(similar)).toEqual({ text: "Find similar", opacity: "1" });

  await rows(page).first().focus();
  await page.keyboard.press("ArrowRight");
  const play = rows(page)
    .first()
    .getByRole("button", { name: /^Play / });
  await expect(play).toBeFocused();
  await expect.poll(() => tooltip(play)).toEqual({ text: "Play", opacity: "1" });
});

test.describe("at 390px", () => {
  test.use({ viewport: PHONE });

  test("content, drawer and shortcut sheet stay inside the screen", async ({ page }) => {
    await openLibrary(page);
    expect(await outsideViewport(page)).toEqual([]);
    await rows(page)
      .first()
      .getByRole("button", { name: /^Find sounds similar/ })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Similar to");
    await expect(rows(page).first()).toBeFocused();
    expect(await outsideViewport(page)).toEqual([]);
    await dropFile(page, `${LONG}.txt`, Buffer.from("x"));
    await expect(page.getByText("Not a supported format.")).toBeVisible();
    const drawer = await openUploads(page);
    await drawer.locator("input[type=file]").setInputFiles(wavFile(`${LONG}.wav`, Buffer.alloc(0)));
    await expect(drawer.getByText("The file is empty.")).toBeVisible();
    expect(await outsideViewport(page)).toEqual([]);
    await drawer.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    expect(await outsideViewport(page)).toEqual([]);
  });

  test("the page cannot be scrolled sideways", async ({ page }) => {
    await openLibrary(page);
    expect(await sideways(page)).toBe(0);
  });

  test("the sound search button has a tooltip", async ({ page }) => {
    await openLibrary(page);
    const button = page.getByRole("button", { name: "Search by sound" });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute("data-tip", /\w/, { timeout: 2000 });
  });

  test("the notification close tooltip fits on the screen", async ({ page }) => {
    await openLibrary(page);
    await dropFile(page, "notes.txt", Buffer.from("x"));
    const close = page.getByRole("button", { name: "Dismiss notification" });
    await close.focus();
    expect(await tooltipRightEdge(close)).toBeLessThanOrEqual(PHONE.width);
  });
});
