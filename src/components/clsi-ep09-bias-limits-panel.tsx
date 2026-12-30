// CLSI EP09 Bias Limits & Sigma Panel (Roadmap S2-272).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClsiEp09BiasLimits, parseEp09PairsText } from "../stats/xy/clsi-ep09-bias-limits";

const DEFAULT_EP09 = "ref,test\n50,51\n80,82\n100,103\n125,127\n160,165\n200,204";

export function ClsiEp09BiasLimitsPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_EP09);
  const result = useMemo(() => {
    const p = parseEp09PairsText(text);
    return p.ok ? computeClsiEp09BiasLimits({ ref: p.ref, test: p.test, mdl: 125, cvPct: 3, teaPct: 15 }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Paired values (ref, test)</span><textarea data-testid="ep09-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="ep09-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep09-output">
            Bias={result.biasPct.toFixed(2)}% | TE={result.totalErrorPct.toFixed(2)}% | σ={result.sigma.toFixed(2)} ({result.pass ? "PASS" : "FAIL"})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ep09-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
