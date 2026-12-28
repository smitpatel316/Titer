// Ridge Trace / VIF Collinearity Panel (Roadmap S2-134).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRidgeVif, parseMatrixText } from "../stats/multiple/ridge-trace-vif";

export function RidgeTraceVifPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("1, 1.1, 5\n2, 1.9, 3\n3, 3.2, 8\n4, 3.8, 2\n5, 5.1, 9\n6, 5.9, 4\n7, 7.2, 7\n8, 7.8, 1\n9, 9.1, 6\n10, 9.9, 10");
  const [yText, setYText] = useState("3.1, 4.0, 6.2, 6.9, 9.3, 10.1, 12.4, 13.0, 15.2, 16.1");
  const result = useMemo(() => {
    const parsed = parseMatrixText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    const yParts = yText.split(/[,\s;\t]+/).filter((s) => s.length > 0).map(Number);
    if (yParts.some((v) => !Number.isFinite(v))) return { ok: false as const, error: "Response y contains a non-finite number." };
    return computeRidgeVif(parsed.rows, yParts);
  }, [text, yText]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Ridge Trace / VIF Collinearity</h2>
        {result.ok && <span className="text-secondary">{`n=${result.n} · p=${result.p} predictors`}</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Predictor rows (one observation per row)</span>
        <textarea data-testid="ridge-rows-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Response y (comma separated)</span>
        <textarea data-testid="ridge-y-input" rows={2} value={yText} onChange={(e) => setYText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ridge-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Max VIF</div>
              <div data-testid="ridge-max-vif" className="text-regular-strong text-primary">{result.maxVif.toFixed(2)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Condition number</div>
              <div data-testid="ridge-cond" className="text-regular-strong text-primary">{result.conditionNumber.toFixed(2)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">VIFs</div>
              <div data-testid="ridge-vifs" className="text-regular-strong text-primary">{result.vif.map((v) => v.toFixed(2)).join(' / ')}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Standardized ridge trace across lambda in the inserted table</span>
            {onCreateTable && <Button variant="accent" data-testid="ridge-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
