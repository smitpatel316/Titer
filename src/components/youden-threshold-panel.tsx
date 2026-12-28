// Youden Index / Threshold Sweep Panel (Roadmap S2-132).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeYoudenThreshold, parseScoresText } from "../stats/multiple/youden-threshold-sweep";

export function YoudenThresholdPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [pos, setPos] = useState("8.1, 7.4, 9.2, 6.8, 8.8, 7.9, 9.5, 6.5, 8.3, 7.1");
  const [neg, setNeg] = useState("4.2, 5.1, 3.8, 5.6, 4.9, 6.1, 3.5, 5.3, 4.6, 5.9");
  const result = useMemo(() => {
    const a = parseScoresText(pos); const b = parseScoresText(neg);
    if (!a.ok) return { ok: false as const, error: a.error };
    if (!b.ok) return { ok: false as const, error: b.error };
    return computeYoudenThreshold(a.values, b.values);
  }, [pos, neg]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Youden Index / Threshold Sweep</h2>
        {result.ok && <span className="text-secondary">{`${result.nPositive} positive · ${result.nNegative} negative`}</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Positive-case scores</span>
        <textarea data-testid="yd-pos-input" rows={2} value={pos} onChange={(e) => setPos(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Negative-case scores</span>
        <textarea data-testid="yd-neg-input" rows={2} value={neg} onChange={(e) => setNeg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="yd-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Best threshold</div>
              <div data-testid="yd-threshold" className="text-regular-strong text-primary">{result.bestThreshold.toFixed(2)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Sensitivity / Specificity</div>
              <div data-testid="yd-sens-spec" className="text-regular-strong text-primary">{`${result.sensitivity.toFixed(3)} / ${result.specificity.toFixed(3)}`}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Youden J / AUC</div>
              <div data-testid="yd-j" className="text-regular-strong text-primary">{`${result.youdenJ.toFixed(3)} / ${result.auc.toFixed(3)}`}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Positive = score at or above threshold</span>
            {onCreateTable && <Button variant="accent" data-testid="yd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
