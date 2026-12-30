// CLSI EP19 Analytical Performance & Total Error Panel (Roadmap S2-330).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp19MethodEval,
  parseStrictFinite,
} from "../stats/column/clsi-ep19-method-eval";

export function ClsiEp19MethodEvalPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [meas, setMeas] = useState("102");
  const [ref, setRef] = useState("100");
  const [sd, setSd] = useState("2.0");
  const [tea, setTea] = useState("10.0");

  const result = useMemo(() => {
    const m = parseStrictFinite(meas);
    const r = parseStrictFinite(ref);
    const s = parseStrictFinite(sd);
    const t = parseStrictFinite(tea);
    if (m === null || r === null || s === null || t === null) {
      return { ok: false as const, error: "All EP19 inputs must be finite." };
    }
    return computeClsiEp19MethodEval({ measuredMean: m, referenceMean: r, sd: s, teaPct: t });
  }, [meas, ref, sd, tea]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Measured Mean</span>
          <input value={meas} onChange={(e) => setMeas(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Reference Mean</span>
          <input value={ref} onChange={(e) => setRef(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>SD</span>
          <input value={sd} onChange={(e) => setSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>TEa (%)</span>
          <input data-testid="ep19-tea" value={tea} onChange={(e) => setTea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep19-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep19-output">
            TE={result.totalErrPct.toFixed(2)}% · {result.pass ? "PASS" : "REVIEW"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep19-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
