// DNA Fragment Size Profile Panel (Roadmap S2-248).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFragmentProfile, parseFragmentText } from "../stats/column/dna-fragment-size-profile";

const DEFAULT_INPUT = '200,10\n500,30\n1500,60';

export function FragmentProfilePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseFragmentText(text);
    return parsed.ok ? computeFragmentProfile({ bins: parsed.bins }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Bins (size bp, mass)</span><textarea data-testid="fragsize-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="fragsize-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fragsize-output">
            mean={result.weightedMeanBp.toPrecision(5)} bp
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="fragsize-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
