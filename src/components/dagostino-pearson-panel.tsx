// D'Agostino-Pearson Omnibus Test Panel (Roadmap S2-249).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDagostinoPearson, parseValuesText } from "../stats/column/dagostino-pearson-omnibus";

const DEFAULT_INPUT = '-2 -1.5 -1 -0.5 -0.25 0 0.25 0.5 1 1.5 2 -1.8 -0.8 0.8 1.8 -0.3 0.3 -1.2 1.2 0.1';

export function DagostinoPearsonPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseValuesText(text);
    return parsed.ok ? computeDagostinoPearson({ values: parsed.values }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Values (at least 20)</span><textarea data-testid="dagostino-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="dagostino-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dagostino-output">
            K2={result.k2.toPrecision(4)} | p={result.p.toPrecision(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="dagostino-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
