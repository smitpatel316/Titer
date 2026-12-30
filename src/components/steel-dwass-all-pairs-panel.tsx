// Steel-Dwass All-Pairs Nonparametric Multiple Comparisons Panel (Roadmap S2-292).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSteelDwassAllPairs,
  parseSteelDwassGroupsText,
} from "../stats/grouped/steel-dwass-all-pairs";

const DEFAULT_GROUPS = "1 2 3 4 5\n6 7 8 9 10\n20 21 22 23 24";

export function SteelDwassAllPairsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_GROUPS);
  const result = useMemo(() => {
    const parsed = parseSteelDwassGroupsText(raw);
    return parsed.ok ? computeSteelDwassAllPairs(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (≥ 3 lines, ≥ 3 finite numbers per group)</span>
        <textarea data-testid="sdw-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="sdw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sdw-output">
            Pairs={result.nComparisons} · min p_adj={Math.min(...result.pairs.map((p) => p.pAdj)).toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="sdw-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
