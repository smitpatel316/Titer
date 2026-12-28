// Hurdle Poisson Panel (Roadmap S2-129).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHurdlePoisson, parseCountsText } from "../stats/multiple/hurdle-poisson";

const DEFAULT_COUNTS = "0, 0, 0, 0, 0, 0, 1, 2, 1, 3, 2, 4, 1, 2, 5, 3, 2, 1, 6, 3";

export function HurdlePoissonPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_COUNTS);
  const result = useMemo(() => {
    const parsed = parseCountsText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeHurdlePoisson(parsed.values);
  }, [text]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Hurdle Poisson Count Model</h2>
        {result.ok && <span className="text-secondary">n={result.n} · {result.zeros} zeros</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Counts (comma separated)</span>
        <textarea data-testid="hurdle-counts-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hurdle-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Zero fraction π₀</div>
              <div data-testid="hurdle-pi0" className="text-regular-strong text-primary">{result.pi0.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Truncated λ</div>
              <div data-testid="hurdle-lambda" className="text-regular-strong text-primary">{result.lambdaTruncated.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">AIC hurdle / Poisson</div>
              <div data-testid="hurdle-aic" className="text-regular-strong text-primary">{`${result.aicHurdle.toFixed(1)}} / ${result.aicPoisson.toFixed(1)}`}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Mean {result.overallMean.toFixed(2)} · variance {result.variance.toFixed(2)}</span>
            {onCreateTable && <Button variant="accent" data-testid="hurdle-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
