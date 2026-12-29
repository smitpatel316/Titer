// Boschloo Unconditional Exact 2x2 Test Panel (Roadmap S2-225).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBoschloo, parseTwoByTwoText } from "../stats/contingency/boschloo-exact-test";

const DEFAULT_INPUT = '8,2\n3,7';

export function BoschlooExactTestPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseTwoByTwoText(text);
    return parsed.ok ? computeBoschloo({ a: parsed.a, b: parsed.b, c: parsed.c, d: parsed.d }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows (successes, failures per group)</span><textarea data-testid="boschloo-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="boschloo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="boschloo-output">
            Boschloo p={result.boschlooP.toExponential(2)} | Fisher p={result.fisherP.toExponential(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="boschloo-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
