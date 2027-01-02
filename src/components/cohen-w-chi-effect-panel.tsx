import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCohenWChiEffect, parseCohenWPairedText } from "../stats/column/cohen-w-chi-effect";

const DEFAULT_PAIRS = [
  "0.25 0.40",
  "0.25 0.25",
  "0.25 0.20",
  "0.25 0.15",
].join("\n");

export function CohenWChiEffectPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_PAIRS);
  const [nText, setNText] = useState("120");

  const result = useMemo(() => {
    const p = parseCohenWPairedText(raw);
    if (!p.ok) return p;
    const t = nText.trim();
    const n = Number(t);
    if (!t || !Number.isFinite(n)) return { ok: false as const, error: "Sample size N must be a finite integer >= 1." };
    return computeCohenWChiEffect({ ...p, sampleSizeN: n });
  }, [raw, nText]);

  return (
    <div data-testid="cohen-w-chi-effect-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Category rows: p0 p1 (null and alternative proportions summing to 1)</span>
        <textarea rows={4} aria-label="Null and alternative category proportions" data-testid="cw-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Sample size (N)</span>
        <input aria-label="Sample size N" data-testid="cw-n" value={nText} onChange={(e) => setNText(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cw-output">
            df={String(result.df)} · w={result.cohenW.toFixed(4)} · lambda={result.noncentralityLambda === null ? "undefined (overflow)" : result.noncentralityLambda.toFixed(2)} · {result.magnitudeBand}
          </div>
          {onCreateTable && <Button data-testid="cw-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
