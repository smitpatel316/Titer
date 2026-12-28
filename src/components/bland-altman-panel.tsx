// Bland-Altman Limits of Agreement Panel (Roadmap S2-131).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBlandAltman, parsePairsText } from "../stats/multiple/bland-altman-proportional";

export function BlandAltmanPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("10, 10.4\n12, 12.9\n8, 8.2\n15, 16.1\n20, 21.8\n6, 6.1\n18, 19.4\n11, 11.6\n14, 15.0\n9, 9.3");
  const result = useMemo(() => {
    const parsed = parsePairsText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeBlandAltman(parsed.xs, parsed.ys);
  }, [text]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Bland-Altman Limits of Agreement</h2>
        {result.ok && <span className="text-secondary">{`n=${result.n} pairs · ${result.pctWithinLoa.toFixed(0)}% within LoA`}</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Method A, method B (one pair per row)</span>
        <textarea data-testid="ba-pairs-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ba-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Bias</div>
              <div data-testid="ba-bias" className="text-regular-strong text-primary">{result.bias.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">95% LoA</div>
              <div data-testid="ba-loa" className="text-regular-strong text-primary">{`${result.loaLower.toFixed(2)} to ${result.loaUpper.toFixed(2)}`}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Proportional slope</div>
              <div data-testid="ba-slope" className="text-regular-strong text-primary">{result.proportionalSlope.toFixed(3)}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Slope t = {result.slopeT.toFixed(2)} · r(diff, mean) = {result.correlationDiffMean.toFixed(3)}</span>
            {onCreateTable && <Button variant="accent" data-testid="ba-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
