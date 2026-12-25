import { Suspense } from "react";
import { ResultsSkeleton } from "@/features/search/results-list";
import { Workbench } from "@/features/search/workbench";

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="shell">
          <ResultsSkeleton />
        </div>
      }
    >
      <Workbench />
    </Suspense>
  );
}
