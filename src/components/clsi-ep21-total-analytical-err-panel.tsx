// CLSI EP21 Total Analytical Error Panel (Roadmap S2-288).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp21TotalAnalyticalErr,
  parseEp21DiffsText,
} from "../stats/xy/clsi-ep21-total-analytical-err";

const DEFAULT_EP21 = Array.from({ length: 12 }, (_, i) => `${100 + (i % 3) - 1} 100`).join("\n");

export function ClsiEp21TotalAnalyticalErrPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP21);
  const [teaStr, setTeaStr] = useState("2");
  const [mode, setMode] = useState<"absolute" | "percent">("absolute");

  const result = useMemo(() => {
    const parsed = parseEp21DiffsText(raw);
    if (!parsed.ok) return parsed;
    const tea = teaStr.trim() ? Number(teaStr.trim()) : NaN;
    if (!Number.isFinite(tea)) {
      return { ok: false as const, error: "Allowable total error TE_a must be finite." };
    }
    return computeClsiEp21TotalAnalyticalErr({ pairs: parsed.pairs, teaLimit: tea, mode });
  }, [raw, teaStr, mode]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Allowable Error (±TE_a)</span>
          <input data-testid="ep21-tea" value={teaStr} onChange={(e) => setTeaStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Error Mode</span>
          <select value={mode} onChange={(e) => setMode(e.target.value as "absolute" | "percent")} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="absolute">Absolute</option>
            <option value="percent">Percent (%)</option>
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Data (≥ 10 rows: candidate, comparative)</span>
        <textarea data-testid="ep21-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep21-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep21-output">
            TAE=[{result.taeLow.toFixed(2)}, {result.taeHigh.toFixed(2)}] · {result.passed ? "PASS" : "FAIL"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep21-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
