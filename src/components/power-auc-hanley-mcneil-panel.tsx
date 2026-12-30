// Hanley-McNeil AUC Sample Size Panel (Roadmap S2-297).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePowerAucHanleyMcneil,
  parseStrictFinite,
} from "../stats/column/power-auc-hanley-mcneil";

export function PowerAucHanleyMcneilPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [auc0Str, setAuc0Str] = useState("0.5");
  const [auc1Str, setAuc1Str] = useState("0.75");
  const [ratioStr, setRatioStr] = useState("1");

  const result = useMemo(() => {
    const auc0 = parseStrictFinite(auc0Str);
    const auc1 = parseStrictFinite(auc1Str);
    const ratio = parseStrictFinite(ratioStr);
    if (auc0 === null || auc1 === null || ratio === null) {
      return { ok: false as const, error: "AUC₀, AUC₁, and allocation ratio must be finite." };
    }
    return computePowerAucHanleyMcneil({ auc0, auc1, ratio });
  }, [auc0Str, auc1Str, ratioStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Null AUC₀</span>
          <input data-testid="hm-auc0" value={auc0Str} onChange={(e) => setAuc0Str(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Expected AUC₁</span>
          <input data-testid="hm-auc1" value={auc1Str} onChange={(e) => setAuc1Str(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>nNeg / nPos Ratio</span>
          <input data-testid="hm-ratio" value={ratioStr} onChange={(e) => setRatioStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="hm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hm-output">
            nPos={result.nPos} · nNeg={result.nNeg} · N={result.nTotal}
          </div>
          {onCreateTable && (
            <Button data-testid="hm-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
