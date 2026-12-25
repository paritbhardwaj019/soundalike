import type { Candidate } from "./catalog";

export type Outcome = "stored" | "rejected" | "failed";

export async function fillCategory(
  pool: Candidate[],
  limits: { target: number; perCreator: number; concurrency: number },
  store: (candidate: Candidate) => Promise<Outcome>,
) {
  const creators = new Map<string, number>();
  const totals = { stored: 0, rejected: 0, failed: 0 };
  const remaining = [...pool];
  const open = () => limits.target - totals.stored - totals.failed;

  while (open() > 0 && remaining.length > 0) {
    const batch: Candidate[] = [];
    while (batch.length < Math.min(limits.concurrency, open())) {
      const index = remaining.findIndex(
        (candidate) => (creators.get(candidate.creator) ?? 0) < limits.perCreator,
      );
      const [next] = index < 0 ? [] : remaining.splice(index, 1);
      if (!next) break;
      creators.set(next.creator, (creators.get(next.creator) ?? 0) + 1);
      batch.push(next);
    }
    if (batch.length === 0) break;
    await Promise.all(
      batch.map(async (candidate) => {
        const outcome = await store(candidate);
        totals[outcome] += 1;
        if (outcome === "rejected") {
          creators.set(candidate.creator, (creators.get(candidate.creator) ?? 1) - 1);
        }
      }),
    );
  }
  return totals;
}
