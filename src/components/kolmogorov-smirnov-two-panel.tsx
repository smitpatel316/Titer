// Two-Sample Kolmogorov-Smirnov EDF Panel (Roadmap S2-329).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeKolmogorovSmirnovTwo,
  parseKsTwoSampleText,
} from "../stats/column/kolmogorov-smirnov-two";

const DEFAULT_KS2 = "1 2 3 4 5 6\n10 11 12 13 14 15";

export function KolmogorovSmirnovTwoPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_KS2);
  const result = useMemo(() => {
    const parsed = parseKsTwoSampleText(raw);
    return parsed.ok ? computeKolmogorovSmirnovTwo(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>2 lines: Sample X / Sample Y (≥4 each)</span>
        <textarea data-testid="ks2-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ks2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ks2-output">
            D={result.dStat.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="ks2-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
