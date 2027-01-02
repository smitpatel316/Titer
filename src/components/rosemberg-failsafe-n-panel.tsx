import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRosenbergFailsafeN, parseRosenbergStudiesText } from "../stats/column/rosemberg-failsafe-n";

const DEFAULT_STUDIES = [
  "0.45 0.04",
  "0.32 0.05",
  "0.58 0.06",
  "0.28 0.03",
  "0.41 0.05",
].join("\n");

export function RosembergFailsafeNPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_STUDIES);
  const [alpha, setAlpha] = useState<"0.05" | "0.01" | "0.001">("0.05");

  const result = useMemo(() => {
    const p = parseRosenbergStudiesText(raw);
    return p.ok ? computeRosenbergFailsafeN({ ...p, alpha }) : p;
  }, [raw, alpha]);

  return (
    <div data-testid="rosemberg-failsafe-n-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Studies (one per line): effect variance</span>
        <textarea rows={5} aria-label="Study effect sizes and variances" data-testid="rfn-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two-sided significance alpha</span>
        <select aria-label="Two-sided significance alpha" data-testid="rfn-alpha" value={alpha} onChange={(e) => setAlpha(e.target.value as "0.05" | "0.01" | "0.001")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="0.05">0.05</option>
          <option value="0.01">0.01</option>
          <option value="0.001">0.001</option>
        </select>
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="rfn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rfn-output">
            k={String(result.studyCount)} · Z={result.summaryZ.toFixed(3)} · N+={result.failsafeNPlusCeil === null ? "undefined (overflow)" : String(result.failsafeNPlusCeil)} (5k+10={String(result.benchmark5kPlus10)})
          </div>
          {onCreateTable && <Button data-testid="rfn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
