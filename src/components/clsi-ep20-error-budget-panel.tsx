// CLSI EP20 Error Budget Panel (Roadmap S2-346).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp20ErrorBudget,
  parseStrictFinite,
} from "../stats/column/clsi-ep20-error-budget";

export function ClsiEp20ErrorBudgetPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tea, setTea] = useState("10");
  const [cv, setCv] = useState("2");
  const [bias, setBias] = useState("1.5");
  const [pre, setPre] = useState("1");

  const result = useMemo(() => {
    const t = parseStrictFinite(tea), c = parseStrictFinite(cv), b = parseStrictFinite(bias), p = parseStrictFinite(pre);
    if (t === null || c === null || b === null || p === null) {
      return { ok: false as const, error: "All EP20 budget inputs must be finite numbers." };
    }
    return computeClsiEp20ErrorBudget({ teaPct: t, cvPct: c, biasPct: b, preAnalyticPct: p });
  }, [tea, cv, bias, pre]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>TEa (%)</span><input data-testid="ep20-tea" value={tea} onChange={(e) => setTea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>CV (%)</span><input value={cv} onChange={(e) => setCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Bias (%)</span><input value={bias} onChange={(e) => setBias(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Pre-Analytic (%)</span><input value={pre} onChange={(e) => setPre(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep20-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep20-output">
            TE={result.totalErrorPct.toFixed(2)}% · σ={result.sigmaMetric.toFixed(2)}
          </div>
          {onCreateTable && <Button data-testid="ep20-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
