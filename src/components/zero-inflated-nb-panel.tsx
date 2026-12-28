// Zero-Inflated Negative Binomial Panel (Roadmap S2-133).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeZeroInflatedNb, parseCountsText } from "../stats/multiple/zero-inflated-nb";

export function ZeroInflatedNbPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 3, 0, 5, 2, 8, 1, 4, 12, 3, 0, 2, 6, 1, 9, 2");
  const result = useMemo(() => {
    const parsed = parseCountsText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeZeroInflatedNb(parsed.values);
  }, [text]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Zero-Inflated Negative Binomial</h2>
        {result.ok && <span className="text-secondary">{`n=${result.n} · ${result.zeros} zeros`}</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Counts (comma separated)</span>
        <textarea data-testid="zinb-counts-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="zinb-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Structural-zero pi</div>
              <div data-testid="zinb-pi" className="text-regular-strong text-primary">{result.pi.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">NB mu / k</div>
              <div data-testid="zinb-mu-k" className="text-regular-strong text-primary">{`${result.mu.toFixed(2)} / ${result.sizeK.toFixed(2)}`}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">AIC ZINB / NB / Poisson</div>
              <div data-testid="zinb-aic" className="text-regular-strong text-primary">{`${result.aicZinb.toFixed(1)} / ${result.aicNb.toFixed(1)} / ${result.aicPoisson.toFixed(1)}`}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Mean {result.overallMean.toFixed(2)} · variance {result.variance.toFixed(2)}</span>
            {onCreateTable && <Button variant="accent" data-testid="zinb-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
