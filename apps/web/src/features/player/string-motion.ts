const HARMONICS = [1, 2, 3, 4, 5, 6];
const POINTS = 64;
const CYCLES_PER_SECOND = 7;
const DECAY = 3.2;

export const STRING_WIDTH = 1000;
export const STRING_HEIGHT = 32;
export const RING_SECONDS = 1.5;
export const RESTING_STRING = `M0 ${STRING_HEIGHT / 2}H${STRING_WIDTH}`;

export function displacement(x: number, pluckedAt: number, seconds: number, sustain = 0) {
  return HARMONICS.reduce((sum, n) => {
    const strength =
      (2 * Math.sin(n * Math.PI * pluckedAt)) / (n * Math.PI) ** 2 / (pluckedAt * (1 - pluckedAt));
    const envelope = Math.max(Math.exp(-DECAY * Math.sqrt(n) * seconds), sustain / n);
    const swing = Math.cos(2 * Math.PI * CYCLES_PER_SECOND * n * seconds);
    return sum + strength * envelope * swing * Math.sin(n * Math.PI * x);
  }, 0);
}

export function stringPath(
  pluckedAt: number,
  seconds: number,
  amplitude: number,
  sustain?: number,
) {
  const points = Array.from({ length: POINTS + 1 }, (_, index) => {
    const x = index / POINTS;
    const y = STRING_HEIGHT / 2 + amplitude * displacement(x, pluckedAt, seconds, sustain);
    return `${(x * STRING_WIDTH).toFixed(1)} ${y.toFixed(2)}`;
  });
  return `M${points.join("L")}`;
}
