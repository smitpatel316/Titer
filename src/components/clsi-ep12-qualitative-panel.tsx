// CLSI EP12 Qualitative Agreement Panel (Roadmap S2-212).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClsiEp12Qualitative, parseStrictFinite } from "../stats/contingency/clsi-ep12-qualitative";

export function ClsiEp12QualitativePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tp, setTp] = useState("48");
  const [fp, setFp] = useState("3");
  const [fn, setFn] = useState("2");
  const [tn, setTn] = useState("57");
  const result = useMemo(() => {
    const a = parseStrictFinite(tp); const b = parseStrictFinite(fp);
    const c = parseStrictFinite(fn); const d = parseStrictFinite(tn);
    return a === null || b === null || c === null || d === null
      ? { ok: false as const, error: "All 2x2 counts must be finite integers." }
      : computeClsiEp12Qualitative({ tp: a, fp: b, fn: c, tn: d });
  }, [tp, fp, fn, tn]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>TP / FP</span><div className="flex gap-1"><input data-testid="ep12-tp" value={tp} onChange={(e) => setTp(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={fp} onChange={(e) => setFp(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>FN / TN</span><div className="flex gap-1"><input value={fn} onChange={(e) => setFn(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={tn} onChange={(e) => setTn(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep12-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep12-output">
            PPA={result.ppaPct.toFixed(1)}% | NPA={result.npaPct.toFixed(1)}% | κ={result.kappa.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ep12-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}