import { describe, expect, it } from "vitest";
import { displacement, RING_SECONDS } from "./string-motion";

describe("string motion", () => {
  it("is fixed at both ends and peaks where it was plucked", () => {
    expect(displacement(0, 0.25, 0)).toBeCloseTo(0);
    expect(displacement(1, 0.25, 0)).toBeCloseTo(0);
    expect(displacement(0.25, 0.25, 0)).toBeGreaterThan(displacement(0.6, 0.25, 0));
  });

  it("settles after ringing unless it is sustained", () => {
    expect(Math.abs(displacement(0.5, 0.5, RING_SECONDS))).toBeLessThan(0.02);
    expect(Math.abs(displacement(0.5, 0.5, 2, 0.3))).toBeGreaterThan(0.1);
  });
});
