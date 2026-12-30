// CLSI EP07 Paired Interference Bias Panel (Roadmap S2-281).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp07InterferenceBias,
  parseEp07PairsText,
} from "../stats/xy/clsi-ep07-interference-bias";

const DEFAULT_PAIRS = "10.2 10.0\n10.3 10.1\n9.9 10.0\n10.1 10.0\n10.0 9.9";

export function ClsiEp07InterferenceBiasPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_PAIRS);
  const [dMaxStr, setDMaxStr] = useState("0.5");

  const result = useMemo(() => {
    const parsed = parseEp07PairsText(raw);
    if (!parsed.ok) return parsed;
    const dMax = dMaxStr.trim() ? Number(dMaxStr.trim()) : NaN;
    if (!Number.isFinite(dMax)) {
      return { ok: false as const, error: "Allowable bias d_max must be a finite number." };
    }
    return computeClsiEp07InterferenceBias({ pairs: parsed.pairs, dMax });
  }, [raw, dMaxStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Allowable Interference Bias (±d_max)</span>
        <input
          data-testid="ep07-dmax"
          value={dMaxStr}
          onChange={(e) => setDMaxStr(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 text-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Data (one per line: test, control)</span>
        <textarea
          data-testid="ep07-input"
          rows={5}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep07-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep07-output">
            Bias={result.meanDiff.toFixed(3)} [{result.ciLow.toFixed(3)}, {result.ciHigh.toFixed(3)}] · {result.ciPass ? "PASS" : "EXCEEDS"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep07-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
