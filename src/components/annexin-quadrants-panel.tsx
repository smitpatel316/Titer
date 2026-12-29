// Annexin V Apoptosis Quadrants Panel (Roadmap S2-260).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAnnexinQuadrants, parseQuadrantText } from "../stats/column/annexin-v-apoptosis-quadrants";

const DEFAULT_INPUT = '700\n150\n100\n50';

export function AnnexinQuadrantsPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseQuadrantText(text);
    return parsed.ok ? computeAnnexinQuadrants({ counts: parsed.counts }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Counts (live, early, late, necrotic)</span><textarea data-testid="annexin-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="annexin-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="annexin-output">
            live={result.livePct.toPrecision(4)}% | apoptosis={result.totalApoptosisPct.toPrecision(4)}%
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="annexin-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
