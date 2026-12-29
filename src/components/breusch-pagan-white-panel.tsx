// Breusch-Pagan & White Heteroscedasticity Tests Panel (Roadmap S2-233).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBreuschPaganWhite, parseXyPairText } from "../stats/xy/breusch-pagan-white";

const DEFAULT_INPUT = '1,1.1\n2,1.8\n3,3.3\n4,3.6\n5,5.5\n6,5.4\n7,7.7\n8,7.2\n9,9.9\n10,9';

export function BreuschPaganWhitePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseXyPairText(text);
    return parsed.ok ? computeBreuschPaganWhite({ x: parsed.x, y: parsed.y }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Regression points (x, y)</span><textarea data-testid="bpwhite-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="bpwhite-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bpwhite-output">
            BP LM={result.bpLm.toFixed(2)} (p={result.bpP.toFixed(3)})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="bpwhite-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
