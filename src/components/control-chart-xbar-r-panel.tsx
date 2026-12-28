// Shewhart Xbar-R Subgroup Control Chart Panel (Roadmap S2-194).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeControlChartXbarR, parseXbarRSubgroupsText } from "../stats/column/control-chart-xbar-r";

const DEFAULT_XR = "10.1,10.0,10.2,9.9\n10.0,10.1,9.8,10.1\n10.2,10.3,10.0,10.1\n9.9,10.0,9.8,10.0\n10.1,10.2,10.0,10.1";

export function ControlChartXbarRPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_XR);
  const result = useMemo(() => {
    const p = parseXbarRSubgroupsText(text);
    return p.ok ? computeControlChartXbarR({ subgroups: p.subgroups }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Subgroups (rows = timepoints, 2–10 cols)</span>
        <textarea data-testid="xr-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="xr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="xr-output">
            X̿={result.xDoubleBar.toFixed(2)} [{result.xLcl.toFixed(2)}, {result.xUcl.toFixed(2)}] | OOC={result.outOfControlSubgroups.length}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="xr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
