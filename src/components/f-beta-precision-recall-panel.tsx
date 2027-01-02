import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFBetaScore, parseStrictFinite } from "../stats/column/f-beta-precision-recall";

export function FBetaPrecisionRecallPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tp, setTp] = useState("84");
  const [fp, setFp] = useState("12");
  const [fn, setFn] = useState("16");
  const [tn, setTn] = useState("188");
  const [beta, setBeta] = useState("2");

  const res = useMemo(() => {
    const a = parseStrictFinite(tp);
    const b = parseStrictFinite(fp);
    const c = parseStrictFinite(fn);
    const d = parseStrictFinite(tn);
    const bt = parseStrictFinite(beta);
    if (a === null || b === null || c === null || d === null || bt === null) {
      return { ok: false as const, error: "All confusion counts and beta must be finite numbers." };
    }
    return computeFBetaScore({ tp: a, fp: b, fn: c, tn: d, beta: bt });
  }, [tp, fp, fn, tn, beta]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>True Positives (TP)</span><input aria-label="True Positives (TP)" value={tp} onChange={(e) => setTp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>False Positives (FP)</span><input aria-label="False Positives (FP)" value={fp} onChange={(e) => setFp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>False Negatives (FN)</span><input aria-label="False Negatives (FN)" value={fn} onChange={(e) => setFn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>True Negatives (TN)</span><input aria-label="True Negatives (TN)" value={tn} onChange={(e) => setTn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Beta weight (0.5=prec, 1=F1, 2=rec)</span><input aria-label="Beta weight" value={beta} onChange={(e) => setBeta(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      </div>
      {!res.ok ? (
        <div role="alert" data-testid="fb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fb-output">
            F_{res.beta.toFixed(1)}={res.fBeta.toFixed(4)} · F1={res.f1.toFixed(4)} · PPV={res.precision === null ? "undefined" : res.precision.toFixed(4)} · TPR={res.recall === null ? "undefined" : res.recall.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="fb-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
