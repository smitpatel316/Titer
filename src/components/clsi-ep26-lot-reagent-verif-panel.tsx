// CLSI EP26-A Reagent Lot-to-Lot Verification Panel (Roadmap S2-302).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp26LotReagentVerif,
  parseEp26PairsText,
} from "../stats/xy/clsi-ep26-lot-reagent-verif";

const DEFAULT_EP26 = "100 100.8\n120 120.5\n140 141.1\n160 160.2\n180 180.9";

export function ClsiEp26LotReagentVerifPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP26);
  const [cdStr, setCdStr] = useState("5");
  const [srStr, setSrStr] = useState("1");

  const result = useMemo(() => {
    const parsed = parseEp26PairsText(raw);
    if (!parsed.ok) return parsed;
    const cd = cdStr.trim() ? Number(cdStr.trim()) : NaN;
    const sr = srStr.trim() ? Number(srStr.trim()) : NaN;
    if (!Number.isFinite(cd) || !Number.isFinite(sr)) {
      return { ok: false as const, error: "Critical difference and repeatability SD must be finite." };
    }
    return computeClsiEp26LotReagentVerif({ pairs: parsed.pairs, criticalDiff: cd, repeatabilitySd: sr });
  }, [raw, cdStr, srStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Critical Difference (CD)</span>
          <input data-testid="ep26-cd" value={cdStr} onChange={(e) => setCdStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Repeatability SD (sr)</span>
          <input value={srStr} onChange={(e) => setSrStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Lot Samples (≥ 5 rows: oldLot newLot)</span>
        <textarea data-testid="ep26-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep26-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep26-output">
            Bias={result.meanDiff.toFixed(2)} · {result.pass ? "PASS" : "FAIL"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep26-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
