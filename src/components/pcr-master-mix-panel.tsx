// PCR Master Mix Volumes Panel (Roadmap S2-264).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePcrMasterMixVolumes, parseMasterMixText } from "../stats/column/pcr-master-mix";

const DEFAULT_INPUT = '24,10\n12.5\n1\n1\n9.5';

export function PcrMasterMixPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseMasterMixText(text);
    return parsed.ok ? computePcrMasterMixVolumes(parsed) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>First row reactions, overage %; then component uL per row</span><textarea data-testid="mastermix-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="mastermix-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mastermix-output">
            total={result.totalUl.toPrecision(5)} uL | per reaction={result.perReactionUl.toPrecision(4)} uL
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mastermix-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
