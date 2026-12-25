export const MATCH_STEPS = 5;

const LABELS = ["weakest", "weak", "fair", "good", "closest"] as const;

export function matchLevels(similarities: number[]) {
  const min = Math.min(...similarities);
  const range = Math.max(...similarities) - min;
  return similarities.map((value) =>
    range === 0 ? MATCH_STEPS : 1 + Math.round(((value - min) / range) * (MATCH_STEPS - 1)),
  );
}

export function matchLabel(level: number) {
  return `Match ${level} of ${MATCH_STEPS}, ${LABELS[level - 1] ?? "fair"} among these results`;
}
