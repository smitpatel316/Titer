// Bland-Altman Replicate Measurements Panel (Roadmap S2-177).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBlandAltmanReplicates, parseReplicatePairsText } from "../stats/column/bland-altman-replicates";

export function BlandAltmanReplicatesPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("subject,methodA,methodB\nS1,10.2,10.0\nS1,10.4,10.1\nS2,15.1,14.8\nS2,15.3,15.0\nS3,20.0,19.7\nS3,20.2,19.8\nS4,25.4,25.0\nS4,25.1,24.9");
  const result = useMemo(() => {
    const p = parseReplicatePairsText(text);
    return p.ok ? computeBlandAltmanReplicates({ rows: p.rows }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Replicate rows (subject, methodA, methodB)</span>
        <textarea data-testid="bar-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bar-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bar-output">
            Bias: {result.bias.toFixed(3)} | LoA: [{result.loaLo.toFixed(3)}, {result.loaHi.toFixed(3)}] | RC_w: {result.rcWithin.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="bar-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
