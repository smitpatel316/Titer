// CLSI EP37 Difference-in-Bias Commutability Panel (Roadmap S2-310).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp37CommutableRm,
  parseEp37PairsText,
} from "../stats/xy/clsi-ep37-commutable-rm";

const DEFAULT_EP37 = "10 10.2\n20 19.8\n30 30.3\n40 39.7\n50 50.1\n60 60.2\n70 69.8\n80 80.1\n90 89.9\n100 100.2";

export function ClsiEp37CommutableRmPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP37);
  const [xRmStr, setXRmStr] = useState("50");
  const [yRmStr, setYRmStr] = useState("50.3");
  const [cStr, setCStr] = useState("2");

  const result = useMemo(() => {
    const parsed = parseEp37PairsText(raw);
    if (!parsed.ok) return parsed;
    const xRm = xRmStr.trim() ? Number(xRmStr.trim()) : NaN;
    const yRm = yRmStr.trim() ? Number(yRmStr.trim()) : NaN;
    const maxAllowableC = cStr.trim() ? Number(cStr.trim()) : NaN;
    if (![xRm, yRm, maxAllowableC].every(Number.isFinite)) {
      return { ok: false as const, error: "RM values and allowable bias C must be finite." };
    }
    return computeClsiEp37CommutableRm({ pairs: parsed.pairs, xRm, yRm, maxAllowableC });
  }, [raw, xRmStr, yRmStr, cStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>xRM</span>
          <input value={xRmStr} onChange={(e) => setXRmStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>yRM</span>
          <input data-testid="ep37-yrm" value={yRmStr} onChange={(e) => setYRmStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Allowable C</span>
          <input data-testid="ep37-c" value={cStr} onChange={(e) => setCStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Clinical Pairs (≥ 10 rows: methodX methodY)</span>
        <textarea data-testid="ep37-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep37-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep37-output">
            D={result.diffInBias.toFixed(2)} · {result.verdict}
          </div>
          {onCreateTable && (
            <Button data-testid="ep37-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
