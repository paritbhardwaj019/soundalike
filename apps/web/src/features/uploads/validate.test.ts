import { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from "@soundalike/contracts";
import { describe, expect, it } from "vitest";
import { checkBatch, fileProblem } from "./validate";

describe("upload validation", () => {
  it("accepts supported files up to the size limit, whatever the case", () => {
    expect(fileProblem({ name: "Kick.WAV", size: MAX_UPLOAD_BYTES })).toBeNull();
  });

  it("rejects wrong formats, empty files and oversize files", () => {
    expect(fileProblem({ name: "kick.aiff", size: 1 })).toContain("Not a supported format");
    expect(fileProblem({ name: "wav", size: 0 })).toContain("empty");
    expect(fileProblem({ name: "kick.wav", size: MAX_UPLOAD_BYTES + 1 })).toContain("Larger");
  });

  it("counts only valid files against the batch limit", () => {
    const files = [{ name: "bad.txt", size: 1 }].concat(
      Array.from({ length: MAX_UPLOAD_FILES + 1 }, (_, n) => ({ name: `${n}.wav`, size: 1 })),
    );
    const result = checkBatch(files);
    expect(result.filter((entry) => !entry.problem)).toHaveLength(MAX_UPLOAD_FILES);
    expect(result.at(-1)?.problem).toContain("at a time");
  });
});
