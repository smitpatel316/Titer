// CLSI EP32 Metrological Uncertainty Propagation Panel (Roadmap S2-314).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp32MetrologicalTrace,
  parseStrictFinite,
} from "../stats/column/clsi-ep32-metrological-trace";

export function ClsiEp32MetrologicalTracePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [calStr, setCalStr] = useState("1.0");
  const [biasStr, setBiasStr] = useState("0.5");
  const [rwStr, setRwStr] = useState("1.2");

  const result = useMemo(() => {
    const uCalPct = parseStrictFinite(calStr);
    const uBiasPct = parseStrictFinite(biasStr);
    const uRwPct = parseStrictFinite(rwStr);
    if (uCalPct === null || uBiasPct === null || uRwPct === null) {
      return { ok: false as const, error: "Uncertainty components must be finite." };
    }
    return computeClsiEp32MetrologicalTrace({ uCalPct, uBiasPct, uRwPct });
  }, [calStr, biasStr, rwStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>u_cal (%)</span>
          <input data-testid="ep32-cal" value={calStr} onChange={(e) => setCalStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>u_bias (%)</span>
          <input value={biasStr} onChange={(e) => setBiasStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>u_rw (%)</span>
          <input value={rwStr} onChange={(e) => setRwStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep32-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep32-output">
            U={result.uExpandedPct.toFixed(2)}% · {result.pass ? "PASS" : "EXCEEDS"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep32-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
