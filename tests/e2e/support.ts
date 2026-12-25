import {
  type APIRequestContext,
  test as base,
  expect,
  type Page,
  type Response,
} from "@playwright/test";
import {
  browseResponseSchema,
  type Category,
  type Sample,
  searchResponseSchema,
  uploadListResponseSchema,
} from "../../packages/contracts/src/index.ts";

export { expect };

export const test = base.extend<{ removeOwnUploads: undefined }>({
  removeOwnUploads: [
    async ({ context, baseURL }, use) => {
      await use(undefined);
      const response = await context.request.get("/api/v1/uploads");
      const { samples } = uploadListResponseSchema.parse(await response.json());
      for (const { id } of samples) {
        const removed = await context.request.delete(`/api/v1/uploads/${id}`, {
          headers: { origin: baseURL ?? "" },
        });
        expect(removed.status()).toBe(204);
      }
    },
    { auto: true },
  ],
});

export const rows = (page: Page) => page.locator("tr[data-row]");
export const names = (page: Page) => rows(page).locator(".name");
export const chip = (page: Page, name: Category | "all") =>
  page.getByRole("group", { name: "Categories" }).getByRole("button", { name, exact: true });

export async function openLibrary(page: Page) {
  await page.goto("/");
  await expect(rows(page).first()).toBeVisible();
}

export async function results(page: Page, path: RegExp, action: () => Promise<unknown>) {
  const [response] = await Promise.all([
    page.waitForResponse((candidate: Response) => path.test(candidate.url())),
    action(),
  ]);
  expect(response.status()).toBe(200);
  const body: unknown = await response.json();
  const browse = browseResponseSchema.safeParse(body);
  const samples: Sample[] = browse.success
    ? browse.data.samples
    : searchResponseSchema.parse(body).results;
  await expect(names(page)).toHaveText(samples.map((sample) => sample.name));
  return samples;
}

export function expectOnly(samples: Sample[], allowed: Category[]) {
  expect(samples.length).toBeGreaterThan(0);
  expect(samples.filter((sample) => !allowed.includes(sample.category))).toEqual([]);
}

export async function librarySample(request: APIRequestContext, category: Category) {
  const response = await request.get(`/api/v1/samples?categories=${category}&limit=50`);
  const { samples } = browseResponseSchema.parse(await response.json());
  const sample = samples.find(
    (candidate) => candidate.origin === "library" && (candidate.durationMs ?? 0) > 300,
  );
  if (!sample) throw new Error(`The library has no usable ${category}. Seed it first.`);
  const audio = await request.get(sample.audioUrl);
  return { sample, bytes: await audio.body() };
}

export function wavFile(name: string, buffer: Buffer) {
  return { name, mimeType: "audio/wav", buffer };
}

export function tone(seconds: number) {
  const rate = 8000;
  const data = Buffer.alloc(Math.round(rate * seconds) * 2);
  for (let index = 0; index < data.length / 2; index += 1) {
    data.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 220 * index) / rate)), index * 2);
  }
  return Buffer.concat([wavHeader(data.length, 1, rate, 16, 1), data]);
}

export function floatWavOfSize(bytes: number) {
  const data = Buffer.alloc(bytes - 44);
  for (let index = 0; index + 4 <= data.length; index += 4) {
    data.writeFloatLE(0.3 * Math.sin(index / 700), index);
  }
  return Buffer.concat([wavHeader(data.length, 2, 48_000, 32, 3), data]);
}

function wavHeader(size: number, channels: number, rate: number, bits: number, format: number) {
  const header = Buffer.alloc(44);
  const frame = (channels * bits) / 8;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + size, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(format, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * frame, 28);
  header.writeUInt16LE(frame, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(size, 40);
  return header;
}

export async function dropFile(page: Page, name: string, bytes: Buffer) {
  const transfer = await page.evaluateHandle(
    ([fileName, encoded]) => {
      const data = new DataTransfer();
      const content = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      data.items.add(new File([content], fileName, { type: "audio/wav" }));
      return data;
    },
    [name, bytes.toString("base64")] as const,
  );
  for (const type of ["dragenter", "dragover", "drop"]) {
    await page.dispatchEvent("main", type, { dataTransfer: transfer });
  }
}

export async function openUploads(page: Page) {
  await page.getByRole("button", { name: /^Add sounds/ }).click();
  return page.getByRole("dialog", { name: "Your sounds" });
}

export const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
