import { rename } from "node:fs/promises";
import { join } from "node:path";

const RECORD = "https://zenodo.org/api/records/3665275/files";
const LICENSES = {
  remote: "licenses.txt",
  local: "licenses.json",
  md5: "25f95a0e38d3ac4ae868f56c378fbccb",
};
const SOUNDS = {
  remote: "one_shot_percussive_sounds.zip",
  local: "one_shot_percussive_sounds.zip",
  md5: "278994c2a7b92a24a4daad99f40c13db",
};

async function fetchOnce(directory: string, { remote, local, md5 }: typeof SOUNDS) {
  const path = join(directory, local);
  if (await Bun.file(path).exists()) return path;

  console.log(`Downloading ${remote}`);
  const response = await fetch(`${RECORD}/${remote}/content`);
  if (!response.ok) throw new Error(`Could not download ${remote}: ${response.status}`);
  const bytes = await response.arrayBuffer();
  if (new Bun.CryptoHasher("md5").update(bytes).digest("hex") !== md5)
    throw new Error(`${remote} does not match its published checksum. Run the command again.`);

  await Bun.write(`${path}.partial`, bytes);
  await rename(`${path}.partial`, path);
  return path;
}

export async function ensureArchive(directory: string) {
  return {
    licenses: await fetchOnce(directory, LICENSES),
    zip: await fetchOnce(directory, SOUNDS),
  };
}
