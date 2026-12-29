// Ljung-Box & ARCH-LM Residual Diagnostics Panel (Roadmap S2-237).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLjungBoxArch, parseResidualText } from "../stats/column/ljung-box-arch";

const DEFAULT_INPUT = '0.42 -0.18 0.31 -0.55 0.12 0.68 -0.24 0.05 -0.37 0.49 -0.61 0.22 0.14 -0.08 0.53 -0.44 0.29 -0.16 0.71 -0.33 0.09 -0.27 0.46 -0.52';

export function LjungBoxArchPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseResidualText(text);
    return parsed.ok ? computeLjungBoxArch({ values: parsed.values }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Residuals (space/comma separated, at least 20)</span><textarea data-testid="ljungbox-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="ljungbox-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ljungbox-output">
            Q={result.q.toFixed(2)} (p={result.qP.toFixed(3)}) | ARCH-LM={result.archLm.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ljungbox-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
