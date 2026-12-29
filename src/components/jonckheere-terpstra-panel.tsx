// Jonckheere-Terpstra Trend Test Panel (Roadmap S2-247).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJonckheereTerpstraTrend, parseGroupsText } from "../stats/column/jonckheere-terpstra-trend";

const DEFAULT_INPUT = '1,2,3\n4,5,6\n7,8,9';

export function JonckheereTerpstraPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseGroupsText(text);
    return parsed.ok ? computeJonckheereTerpstraTrend({ groups: parsed.groups }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Groups in order (one group per line)</span><textarea data-testid="jttrend-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="jttrend-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jttrend-output">
            J={result.j} | z={result.z.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="jttrend-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
