import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEnergyDistanceTwoSample, parseEnergyDistanceText } from "../stats/column/energy-distance-two-sample";

export function EnergyDistanceTwoSamplePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 2 3 4 5\n5 6 7 8 9");
  const result = useMemo(() => { const p = parseEnergyDistanceText(raw); return p.ok ? computeEnergyDistanceTwoSample(p) : p; }, [raw]);
  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Two Samples (line 1: A, line 2: B)</span><textarea data-testid="ed-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      {!result.ok ? <div role="alert" data-testid="ed-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (
        <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ed-output">E={result.energyDistance.toFixed(2)} · T={result.eStatistic.toFixed(2)}</div>{onCreateTable && <Button data-testid="ed-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>
      )}
    </div>
  );
}
