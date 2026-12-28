// Skillings-Mack Incomplete Block Test Panel (Roadmap S2-215).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSkillingsMack, parseIncompleteBlocksText } from "../stats/grouped/skillings-mack-blocks";

const DEFAULT_INPUT = '5.1,6.2,7.4,NA\n4.8,6.0,NA,8.1\n5.5,NA,7.1,8.4\n5.0,6.4,7.0,8.0\n5.3,6.1,7.6,NA\n4.9,NA,7.2,8.2';

export function SkillingsMackBlocksPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseIncompleteBlocksText(text);
    return parsed.ok ? computeSkillingsMack({ blocks: parsed.blocks }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Blocks (one row per block, NA = missing)</span><textarea data-testid="smack-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="smack-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="smack-output">
            SM={result.statistic.toFixed(2)} | df={result.df} | p={result.pValue.toExponential(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="smack-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
