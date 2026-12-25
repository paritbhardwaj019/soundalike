const CACHE_NAME = "soundalike.searched-files";
const KEPT_FILES = 5;
const NAME_HEADER = "x-file-name";

const loaded = new Map<string, File>();

const cacheKey = (token: string) => `/searched-files/${token}`;

async function keep(token: string, file: File) {
  if (!("caches" in window)) return;
  const cache = await caches.open(CACHE_NAME);
  const headers = { "content-type": file.type, [NAME_HEADER]: encodeURIComponent(file.name) };
  await cache.put(cacheKey(token), new Response(file, { headers }));
  const outdated = (await cache.keys()).slice(0, -KEPT_FILES);
  await Promise.all(outdated.map((request) => cache.delete(request)));
}

export function rememberFile(file: File) {
  const token = crypto.randomUUID().slice(0, 8);
  loaded.set(token, file);
  keep(token, file).catch((error) => console.warn("The searched file was not kept", error));
  return token;
}

export async function loadFile(token: string) {
  const known = loaded.get(token);
  if (known || !("caches" in window)) return known ?? null;
  const stored = await (await caches.open(CACHE_NAME)).match(cacheKey(token));
  if (!stored) return null;
  const blob = await stored.blob();
  const name = decodeURIComponent(stored.headers.get(NAME_HEADER) ?? "your file");
  const file = new File([blob], name, { type: blob.type });
  loaded.set(token, file);
  return file;
}
