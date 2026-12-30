// CLSI EP24 Diagnostic Cutoff Utility Panel (Roadmap S2-294).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp24CutoffUtility,
  parseStrictFinite,
} from "../stats/contingency/clsi-ep24-cutoff-utility";

export function ClsiEp24CutoffUtilityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tpStr, setTpStr] = useState("90");
  const [fpStr, setFpStr] = useState("10");
  const [fnStr, setFnStr] = useState("10");
  const [tnStr, setTnStr] = useState("90");

  const result = useMemo(() => {
    const tp = parseStrictFinite(tpStr);
    const fp = parseStrictFinite(fpStr);
    const fn = parseStrictFinite(fnStr);
    const tn = parseStrictFinite(tnStr);
    return tp === null || fp === null || fn === null || tn === null
      ? { ok: false as const, error: "Counts TP, FP, FN, TN must be finite integers." }
      : computeClsiEp24CutoffUtility({ tp, fp, fn, tn });
  }, [tpStr, fpStr, fnStr, tnStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>True Positives (TP)</span>
          <input data-testid="ep24-tp" value={tpStr} onChange={(e) => setTpStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>False Positives (FP)</span>
          <input value={fpStr} onChange={(e) => setFpStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>False Negatives (FN)</span>
          <input value={fnStr} onChange={(e) => setFnStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>True Negatives (TN)</span>
          <input value={tnStr} onChange={(e) => setTnStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep24-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep24-output">
            Sens={(result.sensitivity * 100).toFixed(1)}% · Spec={(result.specificity * 100).toFixed(1)}% · J={result.youdenJ.toFixed(3)}
          </div>
          {onCreateTable && (
            <Button data-testid="ep24-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
