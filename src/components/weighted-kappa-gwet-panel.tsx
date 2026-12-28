// Weighted Kappa & Gwet AC1 Panel (Roadmap S2-127).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWeightedKappaGwet, parseTableText } from "../stats/multiple/weighted-kappa-gwet";

const DEFAULT_TABLE = ["45, 5, 0", "6, 30, 4", "0, 5, 25"].join("\n");

export function WeightedKappaGwetPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_TABLE);
  const result = useMemo(() => {
    const parsed = parseTableText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeWeightedKappaGwet(parsed.table);
  }, [text]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Weighted Kappa &amp; Gwet&apos;s AC1</h2>
        {result.ok && <span className="text-secondary">{result.k} categories · n={result.n}</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Rater × rater counts (one row per line)</span>
        <textarea data-testid="wkg-table-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="wkg-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Cohen kappa</div>
              <div data-testid="wkg-kappa" className="text-regular-strong text-primary">{result.kappa.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Weighted kappa (quad)</div>
              <div data-testid="wkg-weighted" className="text-regular-strong text-primary">{result.weightedKappaQuadratic.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Gwet AC1</div>
              <div data-testid="wkg-ac1" className="text-regular-strong text-primary">{result.gwetAc1.toFixed(3)}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Observed agreement {(result.observedAgreement * 100).toFixed(1)}%</span>
            {onCreateTable && <Button variant="accent" data-testid="wkg-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
