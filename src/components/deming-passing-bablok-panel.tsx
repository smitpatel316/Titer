// Deming / Passing-Bablok Sensitivity Panel (Roadmap S2-130).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDemingPassingBablok, parsePairsText } from "../stats/multiple/deming-passing-bablok";

const DEFAULT_PAIRS = ["1, 1.2", "2, 2.1", "3, 3.4", "4, 4.2", "5, 5.6", "6, 6.4", "7, 7.7", "8, 8.5", "9, 9.8", "10, 10.6"].join("\n");

export function DemingPassingBablokPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_PAIRS);
  const result = useMemo(() => {
    const parsed = parsePairsText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeDemingPassingBablok(parsed.xs, parsed.ys);
  }, [text]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Deming / Passing–Bablok Sensitivity</h2>
        {result.ok && <span className="text-secondary">{result.n} pairs</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired measurements (x, y per line)</span>
        <textarea data-testid="dpb-pairs-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="dpb-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Deming slope (λ=1)</div>
              <div data-testid="dpb-deming1" className="text-regular-strong text-primary">{result.deming[2].slope.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Passing–Bablok slope</div>
              <div data-testid="dpb-pb" className="text-regular-strong text-primary">{result.passingBablokSlope.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Deming slope range λ∈[0.25,4]</div>
              <div data-testid="dpb-range" className="text-regular-strong text-primary">{`${result.slopeRange[0].toFixed(3)}}–${result.slopeRange[1].toFixed(3)}`}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>OLS slope {result.olsSlope.toFixed(3)} (attenuated by x error)</span>
            {onCreateTable && <Button variant="accent" data-testid="dpb-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
