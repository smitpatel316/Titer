// CUSUM & EWMA SPC Panel (Roadmap S2-128).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCusumEwma, parseSeriesText, parseStrictFinite } from "../stats/multiple/cusum-ewma-spc";

const DEFAULT_SERIES = "10.1, 9.9, 10.2, 10.0, 9.8, 10.1, 10.3, 10.6, 10.8, 11.0, 11.2, 11.1, 11.3, 11.5";

export function CusumEwmaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_SERIES);
  const [targetText, setTargetText] = useState("10");
  const [sigmaText, setSigmaText] = useState("0.3");
  const result = useMemo(() => {
    const target = parseStrictFinite(targetText);
    const sigma = parseStrictFinite(sigmaText);
    if (target === null || sigma === null)
      return { ok: false as const, error: "Target and sigma must be finite numbers." };
    const parsed = parseSeriesText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeCusumEwma(parsed.values, { target, sigma });
  }, [text, targetText, sigmaText]);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">CUSUM &amp; EWMA Process Control</h2>
        {result.ok && <span className="text-secondary">{result.n} observations</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Series (comma separated)</span>
        <textarea data-testid="spc-series-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Target mean</span>
          <input data-testid="spc-target" value={targetText} onChange={(e) => setTargetText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Sigma</span>
          <input data-testid="spc-sigma" value={sigmaText} onChange={(e) => setSigmaText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="spc-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">CUSUM signal at</div>
              <div data-testid="spc-cusum-signal" className="text-regular-strong text-primary">{result.cusumSignalIndex ?? 'none'}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">EWMA signal at</div>
              <div data-testid="spc-ewma-signal" className="text-regular-strong text-primary">{result.ewmaSignalIndex ?? 'none'}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Final EWMA</div>
              <div data-testid="spc-ewma-final" className="text-regular-strong text-primary">{result.ewma[result.ewma.length - 1].toFixed(3)}</div></div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>k=0.5, h=5σ · λ=0.2, L=3</span>
            {onCreateTable && <Button variant="accent" data-testid="spc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
          </div>
        </>
      )}
    </section>
  );
}
