// CLSI EP34 Extended Dilution Recovery Panel (Roadmap S2-290).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp34ExtendedDilution,
  parseEp34DilutionText,
} from "../stats/xy/clsi-ep34-extended-dilution";

const DEFAULT_EP34 = "98 100\n101 100\n99 100\n102 100";

export function ClsiEp34ExtendedDilutionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP34);
  const [dfStr, setDfStr] = useState("10");
  const [allowStr, setAllowStr] = useState("10");

  const result = useMemo(() => {
    const parsed = parseEp34DilutionText(raw);
    if (!parsed.ok) return parsed;
    const df = dfStr.trim() ? Number(dfStr.trim()) : NaN;
    const allow = allowStr.trim() ? Number(allowStr.trim()) : NaN;
    if (!Number.isFinite(df) || !Number.isFinite(allow)) {
      return { ok: false as const, error: "Dilution factor and allowable % must be finite." };
    }
    return computeClsiEp34ExtendedDilution({ points: parsed.points, dilutionFactor: df, allowablePct: allow });
  }, [raw, dfStr, allowStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Dilution Factor</span>
          <input data-testid="ep34-df" value={dfStr} onChange={(e) => setDfStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Allowable Bias (±%)</span>
          <input value={allowStr} onChange={(e) => setAllowStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Data (one per line: observed, expected)</span>
        <textarea data-testid="ep34-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep34-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep34-output">
            Recovery={result.meanRecoveryPct.toFixed(1)}% · Bias={result.meanBiasPct.toFixed(2)}% · {result.passed ? "PASS" : "FAIL"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep34-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
