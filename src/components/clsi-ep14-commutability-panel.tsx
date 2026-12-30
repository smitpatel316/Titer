// CLSI EP14-A3 Commutability Panel (Roadmap S2-300).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp14Commutability,
  parseEp14PairsText,
} from "../stats/xy/clsi-ep14-commutability";

const DEFAULT_EP14 = "10 10.2\n20 19.8\n30 30.5\n40 39.6\n50 50.1\n60 60.4\n70 69.5\n80 80.3\n90 89.7\n100 100.2";

export function ClsiEp14CommutabilityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP14);
  const [xRmStr, setXRmStr] = useState("55");
  const [yRmStr, setYRmStr] = useState("55.2");

  const result = useMemo(() => {
    const parsed = parseEp14PairsText(raw);
    if (!parsed.ok) return parsed;
    const xRm = xRmStr.trim() ? Number(xRmStr.trim()) : NaN;
    const yRm = yRmStr.trim() ? Number(yRmStr.trim()) : NaN;
    if (!Number.isFinite(xRm) || !Number.isFinite(yRm)) {
      return { ok: false as const, error: "Reference material values must be finite." };
    }
    return computeClsiEp14Commutability({ pairs: parsed.pairs, xRm, yRm });
  }, [raw, xRmStr, yRmStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Ref Material xRM</span>
          <input data-testid="ep14-xrm" value={xRmStr} onChange={(e) => setXRmStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Ref Material yRM</span>
          <input data-testid="ep14-yrm" value={yRmStr} onChange={(e) => setYRmStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Clinical Pairs (≥ 10 rows: methodX methodY)</span>
        <textarea data-testid="ep14-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep14-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep14-output">
            Pred={result.yPredicted.toFixed(2)} · {result.commutable ? "COMMUTABLE" : "NON-COMMUTABLE"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep14-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
