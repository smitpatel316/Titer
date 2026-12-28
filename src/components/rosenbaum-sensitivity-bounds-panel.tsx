// Rosenbaum Sensitivity Bounds (Matched Pairs) Panel (Roadmap S2-218).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRosenbaumSensitivity, parseMatchedDifferencesText } from "../stats/column/rosenbaum-sensitivity-bounds";

const DEFAULT_INPUT = '2.1, 1.4, 0.8, 3.2, 1.1, -0.4, 2.6, 1.9, 0.6, 2.8, 1.3, 0.9';

export function RosenbaumSensitivityBoundsPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseMatchedDifferencesText(text);
    return parsed.ok ? computeRosenbaumSensitivity({ differences: parsed.differences, gamma: 1.5 }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Matched-pair differences (treated - control)</span><textarea data-testid="rosen-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="rosen-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rosen-output">
            Gamma=1.5 p-upper={result.pUpper.toExponential(2)} | critical Gamma={result.criticalGamma?.toFixed(2) ?? 'n/a'}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="rosen-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
