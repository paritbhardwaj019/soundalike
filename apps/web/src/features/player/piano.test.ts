import { expect, it } from "vitest";
import { noteFrequency } from "./piano";

it("tunes the white keys from middle C and carries on into the next octave", () => {
  expect(noteFrequency(0)).toBeCloseTo(261.63, 1);
  expect(noteFrequency(5)).toBeCloseTo(440, 0);
  expect(noteFrequency(7)).toBeCloseTo(523.25, 1);
  expect(noteFrequency(8)).toBeCloseTo(587.33, 1);
});
