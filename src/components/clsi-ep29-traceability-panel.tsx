// CLSI EP29-A Measurement Uncertainty Budget Panel (Roadmap S2-320).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp29Traceability,
  parseStrictFinite,
} from "../stats/column/clsi-ep29-traceability";

export function ClsiEp29TraceabilityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [uRw, setURw] = useState("1.5");
  const [uCal, setUCal] = useState("0.8");
  const [uBias, setUBias] = useState("0.6");
  const [tea, setTea] = useState("5.0");

  const result = useMemo(() => {
    const r = parseStrictFinite(uRw);
    const c = parseStrictFinite(uCal);
    const b = parseStrictFinite(uBias);
    const t = parseStrictFinite(tea);
    if (r === null || c === null || b === null || t === null) {
      return { ok: false as const, error: "All uncertainty inputs must be finite." };
    }
    return computeClsiEp29Traceability({ uRw: r, uCal: c, uBias: b, tea: t });
  }, [uRw, uCal, uBias, tea]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>u_Rw (repro SD)</span>
          <input value={uRw} onChange={(e) => setURw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>u_cal (calibrator)</span>
          <input value={uCal} onChange={(e) => setUCal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>u_bias (residual)</span>
          <input value={uBias} onChange={(e) => setUBias(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>TEa limit</span>
          <input data-testid="ep29-tea" value={tea} onChange={(e) => setTea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep29-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep29-output">
            U={result.expandedU.toFixed(2)} · {result.pass ? "PASS" : "EXCEEDS TEa"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep29-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
