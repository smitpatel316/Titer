// Point-Biserial Correlation Panel (Roadmap S2-261).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePointBiserial, parseGroupValueText } from "../stats/grouped/point-biserial-correlation";

const DEFAULT_INPUT = '0,1\n0,2\n1,3\n1,4';

export function PointBiserialPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseGroupValueText(text);
    return parsed.ok ? computePointBiserial(parsed) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows: group (0/1), value</span><textarea data-testid="pointbiserial-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="pointbiserial-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pointbiserial-output">
            r_pb={result.rPb.toPrecision(4)} | means {result.mean0.toPrecision(3)} vs {result.mean1.toPrecision(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="pointbiserial-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
