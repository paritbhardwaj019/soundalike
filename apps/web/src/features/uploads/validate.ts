import {
  ACCEPTED_AUDIO_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
} from "@soundalike/contracts";

export const ACCEPT_ATTRIBUTE = ACCEPTED_AUDIO_EXTENSIONS.map((ext) => `.${ext}`).join(",");

const FORMATS = ACCEPTED_AUDIO_EXTENSIONS.join(", ").toUpperCase();
const MAX_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

export const UPLOAD_LIMITS = `${FORMATS} · up to ${MAX_MB} MB and 60 seconds each`;

type FileInfo = Pick<File, "name" | "size">;

export function fileProblem(file: FileInfo) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!ACCEPTED_AUDIO_EXTENSIONS.some((accepted) => accepted === extension))
    return `Not a supported format. Use ${FORMATS}.`;
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return `Larger than ${MAX_MB} MB.`;
  return null;
}

export function checkBatch<T extends FileInfo>(files: T[]) {
  let accepted = 0;
  return files.map((file) => {
    const problem =
      fileProblem(file) ??
      (accepted >= MAX_UPLOAD_FILES ? `Only ${MAX_UPLOAD_FILES} files at a time.` : null);
    if (!problem) accepted += 1;
    return { file, problem };
  });
}
