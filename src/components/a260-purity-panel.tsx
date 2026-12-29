// A260 Purity Ratios Panel (Roadmap S2-262).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeA260Purity, parsePurityText } from "../stats/column/a260-purity-ratios";

const DEFAULT_INPUT = '0.9,0.5,0.45';

export function A260PurityPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parsePurityText(text);
    return parsed.ok ? computeA260Purity(parsed) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows: A260, A280, A230</span><textarea data-testid="a260purity-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="a260purity-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="a260purity-output">
            A260/A280={result.meanRatio280.toPrecision(4)} | dsDNA={result.meanDnaNgUl.toPrecision(4)} ng/uL
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="a260purity-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
