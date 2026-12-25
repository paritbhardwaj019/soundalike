import { ACCEPTED_AUDIO_EXTENSIONS } from "@soundalike/contracts";

export type AudioExtension = (typeof ACCEPTED_AUDIO_EXTENSIONS)[number];

export const AUDIO_MIME_TYPES: Record<AudioExtension, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  ogg: "audio/ogg",
};

const MAX_NAME_LENGTH = 120;

function hasText(bytes: Uint8Array, text: string, offset = 0): boolean {
  return [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
}

function isMp3Frame(bytes: Uint8Array): boolean {
  const [sync = 0, header = 0, rates = 0] = bytes;
  return (
    sync === 0xff &&
    (header & 0xe0) === 0xe0 &&
    (header & 0x18) !== 0x08 &&
    (header & 0x06) === 0x02 &&
    (rates & 0xf0) !== 0xf0 &&
    (rates & 0x0c) !== 0x0c
  );
}

export function detectAudio(bytes: Uint8Array): AudioExtension | null {
  if (hasText(bytes, "RIFF") && hasText(bytes, "WAVE", 8)) return "wav";
  if (hasText(bytes, "fLaC")) return "flac";
  if (hasText(bytes, "OggS")) return "ogg";
  if (hasText(bytes, "ID3") || isMp3Frame(bytes)) return "mp3";
  return null;
}

export function extensionOf(fileName: string): AudioExtension | null {
  const suffix = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
  return ACCEPTED_AUDIO_EXTENSIONS.find((extension) => extension === suffix) ?? null;
}

export function displayName(fileName: string): string {
  const base = fileName.split(/[/\\]/).at(-1) ?? "";
  const cleaned = base
    .normalize("NFC")
    .replace(/\.[^.]*$/, "")
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return [...cleaned].slice(0, MAX_NAME_LENGTH).join("").trim() || "Untitled";
}
