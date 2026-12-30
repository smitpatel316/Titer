// Noether Wilcoxon Sample Size Panel (Roadmap S2-301).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePowerWilcoxonNoether,
  parseStrictFinite,
} from "../stats/column/power-wilcoxon-noether";

export function PowerWilcoxonNoetherPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [pStr, setPStr] = useState("0.70");
  const [ratioStr, setRatioStr] = useState("1");

  const result = useMemo(() => {
    const p = parseStrictFinite(pStr);
    const ratio = parseStrictFinite(ratioStr);
    if (p === null || ratio === null) {
      return { ok: false as const, error: "P(X>Y) and allocation ratio must be finite." };
    }
    return computePowerWilcoxonNoether({ pSuperiority: p, ratio });
  }, [pStr, ratioStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Target P(X &gt; Y)</span>
          <input data-testid="nw-p" value={pStr} onChange={(e) => setPStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Allocation Ratio (n₂ / n₁)</span>
          <input data-testid="nw-ratio" value={ratioStr} onChange={(e) => setRatioStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="nw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nw-output">
            n1={result.n1} · n2={result.n2} · N={result.nTotal}
          </div>
          {onCreateTable && (
            <Button data-testid="nw-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
