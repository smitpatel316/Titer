// Jarque-Bera Normality Test Panel (Roadmap S2-234).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJarqueBera, parseValueListText } from "../stats/column/jarque-bera-normality";

const DEFAULT_INPUT = '1,1,1,1,1,1,1,1,2,3,5,10';

export function JarqueBeraPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseValueListText(text);
    return parsed.ok ? computeJarqueBera({ values: parsed.values }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Values (comma/space separated, at least 8)</span><textarea data-testid="jarquebera-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="jarquebera-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jarquebera-output">
            JB={result.jb.toFixed(2)} (p={result.p.toFixed(3)})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="jarquebera-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
